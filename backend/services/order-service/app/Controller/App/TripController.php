<?php

declare(strict_types=1);

namespace App\Controller\App;

use App\Constants\BookingConst;
use App\Controller\AbstractController;

use App\Service\Booking\BookingEventService;
use App\Service\Booking\BookingLifecycleService;
use App\Service\OrderPayService;
use App\Service\PayAtHotelPricingService;
use App\Service\OrderStockService;
use App\Service\Payment\MmqrCheckoutService;
use App\Service\PaymentResultHandler;
use App\Service\PricingService;
use App\Service\SettlementService;
use App\Service\CheckoutSessionService;
use App\Service\WalletHoldService;
use App\Service\WalletService;
use Hyperf\Contract\ConfigInterface;
use Hyperf\DbConnection\Db;
use Hyperf\Di\Annotation\Inject;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Context\UserContext;
use Mtrip\Shared\Exception\BusinessException;
use Mtrip\Shared\Merchant\MerchantAccessGuard;
use Mtrip\Shared\Support\CryptoHelper;
use Mtrip\Shared\Support\OrderNoGenerator;
use Mtrip\Shared\Support\Result;
use Mtrip\Shared\Wallet\WalletConfig;
use Mtrip\Shared\Support\UserNotify;

/**
 * C端多酒店 Trip(PRD 模块 1.1):一次结账多家酒店 → 单笔支付 → 支付后各预订独立。
 * 券按各预订净额占比分摊(alloc_coupon_discount);各预订后续走既有独立生命周期(取消/退款/结算)。
 * 本期仅支持酒店(order_type=1);预订失败补偿为结构化占位(mock 支付下不触发)。
 */
class TripController extends AbstractController
{
    #[Inject]
    protected OrderStockService $stockService;

    #[Inject]
    protected PricingService $pricingService;

    #[Inject]
    protected SettlementService $settlementService;

    #[Inject]
    protected BookingLifecycleService $bookingLifecycle;

    #[Inject]
    protected BookingEventService $bookingEvents;

    /** 余额支付(payMethod=3)扣款用,与 OrderController 同一个服务 */
    #[Inject]
    protected WalletService $walletService;

    #[Inject]
    protected WalletHoldService $walletHold;

    #[Inject]
    protected PaymentResultHandler $payHandler;

    #[Inject]
    protected ConfigInterface $config;

    /** 支付成功统一落账(与 KBZ 业务通知共用) */
    #[Inject]
    protected OrderPayService $orderPay;

    #[Inject]
    protected PayAtHotelPricingService $hotelPricing;

    /** KBZPay MMQR 出码 */
    #[Inject]
    protected MmqrCheckoutService $mmqr;

    #[Inject]
    protected CheckoutSessionService $checkout;

    /** Recover the existing Trip/expiry first; fresh payment windows require a valid quote. */
    public function startCheckout(): array
    {
        $enteredAt = time();
        $items = $this->input('items');
        if (! is_array($items) || count($items) < 1 || count($items) > 10) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Trip 须包含 1-10 个酒店预订');
        }
        $session = $this->checkout->open($this->requireSiteId(), UserContext::userId(), $this->strInput('checkoutKey'),
            $items, $this->intInput('review') === 1, $enteredAt, fn () => $this->quote()['data']);
        return Result::success($session);
    }

    /** 创建 Trip:items 多个酒店预订 + 可选整单券,券按净额占比分摊 */
    public function create(): array
    {
        $siteId = $this->requireSiteId();
        $userId = UserContext::userId();
        $items = $this->input('items');
        if (! is_array($items) || count($items) < 1 || count($items) > 10) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Trip 须包含 1-10 个酒店预订');
        }
        $couponId = $this->intInput('couponId', 0);
        $payAtHotel = $this->intInput('payAtHotel', 0) === 1;

        $tripNo = OrderNoGenerator::orderNo($siteId);
        $result = Db::transaction(function () use ($siteId, $userId, $couponId, $tripNo, $payAtHotel, $items) {
            $key = $this->strInput('checkoutKey');
            $stays = array_unique(array_map(static fn ($p) => (int) ($p['propertyId'] ?? 0) . ':' . ($p['useDate'] ?? '') . ':' . ($p['endDate'] ?? ''), $items));
            $checkout = $key !== '' || count($stays) > 1
                ? $this->checkout->lock($siteId, $userId, $key, $this->intInput('checkoutRevision'), $items) : null;
            if ($checkout && (int) $checkout['trip_id'] > 0) {
                \App\Service\BookingConsumerGuard::lockActive($siteId, $userId);
                return $this->existingCheckoutTrip((int) $checkout['trip_id'], $siteId, $userId);
            }
            $prepared = [];
            foreach ($items as $idx => $item) {
                $prepared[] = $this->prepareItem($siteId, (array) $item, $idx);
            }
            $properties = array_column($prepared, 'property');
            MerchantAccessGuard::lockBookable($properties, $siteId);
            MerchantAccessGuard::lockProperties($properties, $siteId);
            // 物业行已按ID排序锁定；同物业的库存请求串行，不改变用户预订顺序及券分摊顺序。
            foreach ($prepared as &$item) {
                $item['room'] = (array) Db::table('hotel_room_type')->where('id', $item['roomTypeId'])
                    ->where('property_id', $item['propertyId'])->where('status', 1)->where('publish_status', 2)
                    ->whereNull('deleted_at')->lockForUpdate()->first();
                if ($item['room'] === []) {
                    throw new BusinessException(ErrorCode::DATA_CONFLICT, '房型已停售');
                }
            }
            unset($item);
            // 1)+2) 逐项锁库存计价 + 整单券校验与占比分摊(与 trip/quote 同一实现)
            ['legs' => $legs, 'tripTotal' => $tripTotal, 'addonTotal' => $addonTotal, 'couponRefId' => $couponRefId, 'couponDiscount' => $couponDiscount,
                'couponSnapshot' => $couponSnapshot, 'allocs' => $allocs] = $this->priceTrip($siteId, $userId, $prepared, $couponId, false);
            $tripPay = round(max(0.0, round($tripTotal - $couponDiscount, 2)) + $addonTotal, 2);
            $hotelBalance = 0.0;
            if ($payAtHotel) {
                $tripPay = 0.0;
                foreach ($legs as $i => &$leg) {
                    $option = $this->hotelPricing->requireAvailable($this->hotelPricing->option(
                        $siteId, (int) $leg['property']['merchant_id'], $leg['propertyId'],
                        max(0.0, round($leg['net'] - $allocs[$i], 2)), $leg['addonAmount']
                    ));
                    $leg['hotelOption'] = $option;
                    $tripPay = round($tripPay + $option['prepayAmount'], 2);
                    $hotelBalance = round($hotelBalance + $option['hotelBalance'], 2);
                }
                unset($leg);
            }
            // 金额确认:与用户看到的应付(trip/quote 给的 payAmount)不一致就不建单,抛错回滚已锁库存
            $this->pricingService->assertExpectedPay($this->input('expectedPayAmount'), [
                'original' => round(array_sum(array_column($legs, 'original')), 2),
                'longstayDiscount' => round(array_sum(array_column($legs, 'longstay')), 2),
                'couponDiscount' => $couponDiscount,
                'addonAmount' => $addonTotal,
                'payAmount' => $tripPay,
            ]);

            // 3) 建 Trip 主单
            $tripId = (int) Db::table('order_trip')->insertGetId([
                'trip_no' => $tripNo,
                'site_id' => $siteId,
                'user_id' => $userId,
                'total_amount' => round($tripTotal + $addonTotal, 2),
                'coupon_id' => $couponRefId,
                'coupon_discount' => $couponDiscount,
                'pay_amount' => $tripPay,
                'pay_at_hotel' => (int) $payAtHotel,
                'hotel_balance' => $hotelBalance,
                'booking_count' => count($legs),
                'pay_status' => 0,
            ]);

            // 4) 建各预订(order_main,trip_id 关联,券分摊落 alloc_coupon_discount)
            $bookings = [];
            foreach ($legs as $i => $leg) {
                $alloc = $allocs[$i];
                $payAmount = round(max(0.0, round($leg['net'] - $alloc, 2)) + $leg['addonAmount'], 2);
                if ($payAtHotel) {
                    $payAmount = $leg['hotelOption']['prepayAmount'];
                }
                $orderNo = OrderNoGenerator::orderNo($siteId);
                $unitPrice = round($leg['original'] / max(1, count($leg['dates'])) / $leg['quantity'], 2);
                // M4:预订字段(10分钟支付截止/政策快照),Trip 均为酒店单
                $orderId = (int) Db::table('order_main')->insertGetId([
                    'order_no' => $orderNo,
                    'site_id' => $siteId,
                    'user_id' => $userId,
                    'trip_id' => $tripId,
                    'order_type' => 1,
                    'is_citizen' => $leg['isCitizen'] ? 1 : 0,
                    'merchant_id' => (int) $leg['property']['merchant_id'],
                    'supplier_id' => 0,
                    'property_id' => $leg['propertyId'],
                    'goods_id' => 0,
                    'goods_name' => (string) $leg['property']['store_name'],
                    'goods_image' => $leg['propertyImage'],
                    'sku_id' => 0,
                    'room_type_id' => $leg['roomTypeId'],
                    'sku_name' => (string) ($leg['room']['room_name'] ?? ''),
                    'quantity' => $leg['quantity'],
                    'unit_price' => $unitPrice,
                    'original_price' => (float) $leg['room']['base_price'],
                    'total_amount' => $leg['original'],
                    'discount_amount' => round($leg['longstay'] + $alloc, 2),
                    'longstay_discount' => $leg['longstay'],
                    'longstay_funding_snapshot' => $leg['fundingSnapshot'],
                    'coupon_id' => $couponRefId,
                    'coupon_discount' => $alloc,
                    'alloc_coupon_discount' => $alloc,
                    // 整单券规则快照,各预订同一份;结算按它算出资方分摊
                    'coupon_snapshot' => $couponSnapshot,
                    'pay_amount' => $payAmount,
                    'addon_amount' => $leg['addonAmount'],
                    'addon_snapshot' => $leg['addonSnapshot'],
                    'order_status' => 0,
                    'use_date' => $leg['useDate'],
                    'end_date' => $leg['endDate'],
                    'contact_name' => mb_substr($leg['contactName'], 0, 50),
                    'contact_phone' => CryptoHelper::encrypt($leg['contactPhone'], $this->aesKey()),
                    'guests' => $leg['guests'] !== [] ? CryptoHelper::encrypt(json_encode($leg['guests'], JSON_UNESCAPED_UNICODE), $this->aesKey()) : null,
                    'remark' => $leg['remark'],
                    'meal_plan_snapshot' => mb_substr((string) ($leg['room']['meal_plan'] ?? ''), 0, 255),
                ] + ($payAtHotel ? $this->hotelPricing->bookingFields($leg['hotelOption']) : [])
                    + array_replace($this->bookingLifecycle->buildCreateFields(1, $leg['propertyId'], $leg['roomTypeId'], (string) $leg['remark'], $siteId),
                        $checkout ? ['payment_expires_at' => $checkout['expires_at']] : []));
                $this->stockService->logChanges($orderId, $leg['changes']);
                $this->bookingEvents->log([
                    'id' => $orderId, 'order_no' => $orderNo, 'site_id' => $siteId,
                    'merchant_id' => (int) $leg['property']['merchant_id'], 'property_id' => $leg['propertyId'],
                ], 'created', \App\Constants\BookingConst::OPERATOR_GUEST, $userId, '', 1, [
                    'trip' => true,
                    'payAmount' => $payAmount,
                ]);
                $bookings[] = ['orderId' => $orderId, 'orderNo' => $orderNo, 'propertyName' => $leg['property']['store_name'],
                    'payAmount' => $payAmount, 'hotelBalance' => $leg['hotelOption']['hotelBalance'] ?? 0];
            }

            if ($checkout) {
                CheckoutSessionService::assertOpen($checkout);
                Db::table('order_checkout_session')->where('id', $checkout['id'])->update(['trip_id' => $tripId]);
            }
            \App\Service\BookingConsumerGuard::lockActive($siteId, $userId);
            return [
                'tripId' => $tripId,
                'tripNo' => $tripNo,
                'totalAmount' => round($tripTotal + $addonTotal, 2),
                'couponDiscount' => $couponDiscount,
                'addonAmount' => $addonTotal,
                'payAmount' => $tripPay,
                'payAtHotel' => $payAtHotel,
                'hotelBalance' => $hotelBalance,
                'bookings' => $bookings,
            ];
        });

        return Result::success($result, 'Trip 已创建,请在支付截止时间前完成支付');
    }

    private function existingCheckoutTrip(int $id, int $site, int $user): array
    {
        $trip = Db::table('order_trip')->where('id', $id)->where('site_id', $site)->where('user_id', $user)->first();
        if (! $trip) throw new BusinessException(ErrorCode::NOT_FOUND);
        $bookings = Db::table('order_main')->where('trip_id', $id)->orderBy('id')->get()
            ->map(static fn ($b) => ['orderId' => (int) $b->id, 'orderNo' => $b->order_no,
                'propertyName' => $b->goods_name, 'payAmount' => (float) $b->pay_amount, 'hotelBalance' => (float) $b->hotel_balance])->all();
        return ['tripId' => $id, 'tripNo' => $trip->trip_no, 'totalAmount' => (float) $trip->total_amount,
            'couponDiscount' => (float) $trip->coupon_discount, 'payAmount' => (float) $trip->pay_amount,
            'payAtHotel' => (bool) $trip->pay_at_hotel, 'hotelBalance' => (float) $trip->hotel_balance, 'bookings' => $bookings];
    }

    /**
     * 支付整个 Trip(单笔支付):确认其下所有预订,券消耗一次。
     * useWallet=1 钱包部分抵扣,口径同 OrderController::pay(Trip 只含酒店,按各预订单笔封顶后的应付金额分摊)。
     */
    public function pay(): array
    {
        $tripId = $this->requireId('tripId');
        // 1 Stripe / 2 PayPal(均为 mock)/ 3 余额(真扣 user_info.balance,与 order/pay 同口径)/ 5 KBZPay MMQR(只出码)
        $payMethod = $this->intInput('payMethod', 1);
        $useWallet = $this->intInput('useWallet', 0) === 1;
        if (! in_array($payMethod, [1, 2, 3, BookingConst::PAY_METHOD_KBZ_MMQR], true)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, '支付方式不正确');
        }

        $siteId = $this->requireSiteId();
        $tripSnapshot = Db::table('order_trip')->where('id', $tripId)->where('site_id', $siteId)
            ->where('user_id', UserContext::userId())->whereNull('deleted_at')->first();
        if (! $tripSnapshot) {
            throw new BusinessException(ErrorCode::NOT_FOUND, 'Trip不存在');
        }
        $snapshots = Db::table('order_main')->where('trip_id', $tripId)->where('site_id', $siteId)
            ->where('user_id', UserContext::userId())->whereNull('deleted_at')->orderBy('id')->get()
            ->map(static fn ($row) => (array) $row)->all();
        $payable = round((float) $tripSnapshot->pay_amount, 2);
        if ($payable <= 0) {
            $payMethod = 3;
            $useWallet = false;
        }
        $cap = ($payable > 0 && ($payMethod === 3 || $useWallet)) ? WalletHoldService::tripCap($snapshots, WalletConfig::maxUse('hotel')) : 0;
        if ($payMethod === 3 && $payable - $cap > 0.005) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, '超出钱包单笔可用限额,请用其他支付方式补足');
        }
        if ($useWallet && $payMethod !== 3 && (int) $tripSnapshot->wallet_hold_status !== WalletHoldService::HELD) {
            $balance = \Mtrip\Shared\Wallet\WalletLedger::spendable(UserContext::userId());
            if (WalletHoldService::portion($balance, $cap, $payable) + 0.005 >= $payable) {
                $payMethod = 3; // 钱包够付全额就直接钱包支付
            }
        }
        if ($payMethod === BookingConst::PAY_METHOD_KBZ_MMQR) {
            return Result::success($this->mmqr->createForTrip((array) $tripSnapshot, $snapshots, $useWallet), '请使用 KBZPay 或 MMQR 银行 App 扫码支付');
        }
        $snap = Db::transaction(function () use ($tripId, $payMethod, $siteId, $snapshots, $useWallet) {
            MerchantAccessGuard::lockBookable($snapshots, $siteId);
            MerchantAccessGuard::lockProperties($snapshots, $siteId);
            $trip = Db::table('order_trip')->where('id', $tripId)->where('site_id', $siteId)
                ->where('user_id', UserContext::userId())->whereNull('deleted_at')
                ->lockForUpdate()->first();
            if (! $trip) {
                throw new BusinessException(ErrorCode::NOT_FOUND, 'Trip 不存在');
            }
            $trip = (array) $trip;
            if ((int) $trip['pay_status'] !== 0) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Trip 不是待支付状态');
            }
            $bookings = Db::table('order_main')->where('trip_id', $tripId)->whereNull('deleted_at')->orderBy('id')->lockForUpdate()->get();
            if ($bookings->count() === 0 || $bookings->count() !== count($snapshots) || $bookings->count() !== (int) $trip['booking_count']) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Trip预订已变更');
            }
            foreach ($bookings as $index => $booking) {
                foreach (['id', 'merchant_id', 'site_id', 'user_id', 'order_type', 'supplier_id', 'property_id', 'room_type_id'] as $field) {
                    if ((int) $booking->{$field} !== (int) $snapshots[$index][$field]) {
                        throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Trip预订归属已变更');
                    }
                }
                if ((int) $booking->order_status !== 0) {
                    throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Trip包含非待支付预订');
                }
            }
            /**
             * 余额支付:Trip 是**整单一次收款**,所以在这里按 Trip 实付总额扣一次,
             * 不是逐个预订各扣一次(那样会把同一笔钱拆成多条流水,且中途余额不足只成功一半)。
             * 余额不足由 `WalletService::debit` 抛错,整个事务回滚。
             */
            // 先锁整单券再扣款:券已被别的订单用掉就在这里拒绝,不产生任何扣款
            $couponRec = $this->pricingService->lockCouponForPay((int) $trip['coupon_id']);
            $tripPayAmount = round((float) $trip['pay_amount'], 2);
            $orders = array_map(static fn ($x) => (array) $x, $bookings->all());
            // 切换支付方式前退回原冻结，全额扣款失败则一起回滚。
            if ((int) $trip['wallet_hold_status'] === WalletHoldService::HELD && ($payMethod === 3 || ! $useWallet)) {
                $this->walletHold->releaseTrip($trip, '切换支付方式', false);
            }
            if ($payMethod === 3 && $tripPayAmount > 0) {
                $this->walletService->debit(
                    $siteId,
                    (int) $trip['user_id'],
                    $tripPayAmount,
                    2,
                    $tripId,
                    "行程 {$trip['trip_no']} 钱包支付",
                );
                $this->walletHold->recordFullTrip($trip, $orders);
            } elseif ($useWallet) {
                // mock 渠道 + 钱包部分抵扣:先扣抵扣额(按预订分摊),其余当场由 mock 付清
                $this->walletHold->holdTrip($trip, $orders, true);
            }
            // 置 Trip 已付 + 各预订已支付 / 库存 / 结算 + 整单券核销一次:与 KBZ 业务通知落账同一实现
            // 推荐返利不在支付时发放:Trip 下各酒店订单各自入住核销时由 BookingLifecycleService::checkIn 发放(PRD 模块14)
            $codes = $this->orderPay->settleTrip(
                $trip,
                $orders,
                $payMethod,
                ($payMethod === 3 ? 'WALLET' : 'MOCK') . OrderNoGenerator::flowNo(),
                $couponRec,
            );
            return ['codes' => $codes, 'orders' => $orders];
        });

        // 预订确认站内通知:PRD 1.1「支付确认一次、预订确认逐个发」,每个预订各一条;商户逐预订通知(后置容错)
        $this->orderPay->notifyConfirmed($snap['orders']);

        return Result::success(['codes' => $snap['codes']], '支付成功,行程内各预订已确认');
    }

    /**
     * 只读试算(复核页 / 购物车页的价格明细,PRD 302-309:Original / Long Stay Discount / Coupon / Final):
     * 与 trip/create 同一套取价、长住、券与分摊代码(priceTrip dryRun),不加锁、不占库存、不建单。
     * 入参同 trip/create,但不要求联系人;券不可用时不报错,couponDiscount=0 并给出 couponError。
     * 售罄/库存不足/房型停售等仍直接报错(下单也会失败,应尽早告诉用户)。
     */
    public function quote(): array
    {
        $siteId = $this->requireSiteId();
        $userId = UserContext::userId();
        $items = $this->input('items');
        if (! is_array($items) || count($items) < 1 || count($items) > 10) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Trip 须包含 1-10 个酒店预订');
        }
        $prepared = [];
        foreach ($items as $idx => $item) {
            $prepared[] = $this->prepareItem($siteId, (array) $item, $idx, true);
        }
        $priced = $this->priceTrip($siteId, $userId, $prepared, $this->intInput('couponId', 0), true);
        $payAtHotel = $this->intInput('payAtHotel', 0) === 1;

        $lines = [];
        $original = 0.0;
        $longstay = 0.0;
        $hotelBalance = 0.0;
        $payAmount = 0.0;
        $hotelAvailable = true;
        foreach ($priced['legs'] as $i => $leg) {
            $alloc = $priced['allocs'][$i];
            $original = round($original + $leg['original'], 2);
            $longstay = round($longstay + $leg['longstay'], 2);
            $option = $this->hotelPricing->option($siteId, (int) $leg['property']['merchant_id'], $leg['propertyId'],
                max(0.0, round($leg['net'] - $alloc, 2)), $leg['addonAmount']);
            $hotelAvailable = $hotelAvailable && $option['available'];
            if ($payAtHotel) {
                $this->hotelPricing->requireAvailable($option);
            }
            // Internal approval reasons/operators belong only in the stored booking snapshot.
            unset($option['commercialTerms']);
            $linePay = $payAtHotel ? $option['prepayAmount'] : round(max(0.0, round($leg['net'] - $alloc, 2)) + $leg['addonAmount'], 2);
            $payAmount = round($payAmount + $linePay, 2);
            $hotelBalance = round($hotelBalance + ($payAtHotel ? $option['hotelBalance'] : 0), 2);
            $lines[] = [
                'propertyId' => $leg['propertyId'],
                'roomTypeId' => $leg['roomTypeId'],
                'quantity' => $leg['quantity'],
                'nights' => count($leg['dates']),
                'original' => $leg['original'],
                'longstayDiscount' => $leg['longstay'],
                'couponDiscount' => $alloc,
                'addonAmount' => $leg['addonAmount'],
                'payAmount' => $linePay,
                'hotelOption' => $option,
            ];
        }
        if (! $payAtHotel) {
            $payAmount = round(max(0.0, round($priced['tripTotal'] - $priced['couponDiscount'], 2)) + $priced['addonTotal'], 2);
        }
        return Result::success([
            'original' => $original,
            'longstayDiscount' => $longstay,
            'couponId' => $priced['couponRefId'],
            'couponDiscount' => $priced['couponDiscount'],
            'couponError' => $priced['couponError'],
            'addonAmount' => $priced['addonTotal'],
            'payAmount' => $payAmount,
            'payAtHotel' => $payAtHotel,
            'payAtHotelAvailable' => $hotelAvailable,
            'hotelBalance' => $hotelBalance,
            'items' => $lines,
        ]);
    }

    /**
     * Trip 计价(create 与 quote 共用,保证试算金额 = 实际下单金额):
     * 逐项取日历价(dryRun 不加锁不占库存)+ 长住优惠 → 整单净额 → 整单券校验 → 按净额占比分摊。
     * dryRun 时券不可用不抛错,记入 couponError;实际下单时照常抛错。
     */
    private function priceTrip(int $siteId, int $userId, array $prepared, int $couponId, bool $dryRun): array
    {
        $legs = [];
        $tripTotal = 0.0;
        $tiers = \Mtrip\Shared\Support\LongStayOffer::activeTiers($siteId, array_unique(array_column($prepared, 'propertyId')));
        foreach ($prepared as $p) {
            [$original, $changes] = $this->stockService->lock(
                $siteId, $p['propertyId'], 0, 1, $p['roomTypeId'], $p['room'], $p['dates'], $p['quantity'], $p['isCitizen'], $dryRun
            );
            $tier = \Mtrip\Shared\Support\LongStayOffer::tier($tiers, $p['propertyId'], count($p['dates']), $p['roomTypeId']);
            $longstay = \Mtrip\Shared\Support\LongStayOffer::discount($tier, $original);
            $net = round($original - $longstay, 2);
            $tripTotal = round($tripTotal + $net, 2);
            $legs[] = $p + ['original' => $original, 'longstay' => $longstay, 'fundingSnapshot' => \Mtrip\Shared\Support\LongStayOffer::fundingSnapshot($tier, $longstay), 'net' => $net, 'changes' => $changes];
        }

        /**
         * 附加服务:按「住宿」收一次 —— 同一物业、同一入离日期的多个房型行合成一段住宿,
         * 客户端只在该段的第一行带 addons/guestCount;「按间」取这段住宿的总间数。金额记在带 addons 的那一行上,
         * 不进券与长住折扣的基数(couponLegs 仍按房费净额)。
         */
        $addonTotal = 0.0;
        foreach ($legs as $i => $leg) {
            $rooms = 0;
            foreach ($legs as $other) {
                if ($other['propertyId'] === $leg['propertyId'] && $other['useDate'] === $leg['useDate'] && $other['endDate'] === $leg['endDate']) {
                    $rooms += $other['quantity'];
                }
            }
            [$amount, $snapshot] = $this->pricingService->addonCharge(
                $leg['propertyId'], $leg['addons'], $leg['guestCount'], count($leg['dates']), $rooms
            );
            $legs[$i]['addonAmount'] = $amount;
            $legs[$i]['addonSnapshot'] = $snapshot;
            $addonTotal = round($addonTotal + $amount, 2);
        }

        $couponRefId = 0;
        $couponDiscount = 0.0;
        $couponSnapshot = null;
        $couponError = null;
        $allocs = array_fill(0, count($legs), 0.0);
        if ($couponId > 0) {
            /**
             * 资格与分摊逐行判定(PRD §17.5/§17.6,shared CouponEligibility):
             * 指定酒店/房型、长住晚数、提前预订、入住日期段不满足的行拿不到抵扣;
             * 最少间数/酒店数、门槛(按合格金额)不满足则整张券不可用。分摊只在合格行之间按净额占比。
             */
            $couponLegs = array_map(static fn (array $leg) => [
                'propertyId' => $leg['propertyId'],
                'roomTypeId' => $leg['roomTypeId'],
                'quantity' => $leg['quantity'],
                'nights' => count($leg['dates']),
                'checkIn' => $leg['useDate'],
                'checkOut' => $leg['endDate'],
                'amount' => $leg['net'],
            ], $legs);
            try {
                [$couponRefId, $couponDiscount, $couponSnapshot, $allocs] = $this->pricingService->resolveCouponForLegs(
                    $siteId,
                    $userId,
                    $couponId,
                    1,
                    $couponLegs,
                    ! $dryRun
                );
            } catch (BusinessException $e) {
                if (! $dryRun) {
                    throw $e;
                }
                $couponError = $e->getMessage();
            }
        }
        return [
            'legs' => $legs,
            'tripTotal' => $tripTotal,
            'addonTotal' => $addonTotal,
            'couponRefId' => $couponRefId,
            'couponDiscount' => $couponDiscount,
            'couponSnapshot' => $couponSnapshot,
            'couponError' => $couponError,
            'allocs' => $allocs,
        ];
    }

    /** Trip 详情:主单 + 各预订(按入住日排序,展示各自状态) */
    public function detail(): array
    {
        $tripId = $this->requireId('tripId');
        $trip = Db::table('order_trip')->where('id', $tripId)
            ->where('user_id', UserContext::userId())->whereNull('deleted_at')->first();
        if (! $trip) {
            throw new BusinessException(ErrorCode::NOT_FOUND, 'Trip 不存在');
        }
        $trip = (array) $trip;
        unset($trip['deleted_at']);
        $bookings = Db::table('order_main')->where('trip_id', $tripId)->whereNull('deleted_at')
            ->orderBy('use_date')->orderBy('id')
            /* property_id / room_type_id:C 端订单详情页(Figma 2659:16092)要按房型去 `/hotels/detail`
               取封面与房型属性(人数/床型/含早)与图库,没有这两个 id 就只能显示房型名 */
            /* payment_expires_at:C 端支付失败页要显示「剩余可支付时间」。
               过期时间只在 order_main 上(order_trip 没有这一列),整车取各预订里最早的那个。 */
            ->get(['id', 'order_no', 'property_id', 'room_type_id', 'goods_name', 'goods_image', 'sku_name', 'quantity',
                'pay_amount', 'pay_at_hotel', 'hotel_balance', 'longstay_discount', 'alloc_coupon_discount', 'order_status', 'refund_status', 'use_date', 'end_date',
                'payment_expires_at'])
            ->map(static fn ($row) => (array) $row)->all();
        $trip['bookings'] = $bookings;
        return Result::success($trip);
    }

    /** 我的 Trip 分页 */
    public function list(): array
    {
        [$page, $pageSize] = $this->pageParams();
        $query = Db::table('order_trip')->where('user_id', UserContext::userId())->whereNull('deleted_at');
        $total = (clone $query)->count();
        $list = $query->orderByDesc('id')->forPage($page, $pageSize)
            ->get(['id', 'trip_no', 'total_amount', 'coupon_discount', 'pay_amount', 'booking_count', 'pay_status', 'created_at'])
            ->map(static fn ($row) => (array) $row)->all();
        return Result::page($list, $total, $page, $pageSize);
    }

    /** 校验并取数单个行程项(无副作用);$forQuote=true 为试算,不要求联系人 */
    private function prepareItem(int $siteId, array $item, int $idx, bool $forQuote = false): array
    {
        $propertyId = (int) ($item['propertyId'] ?? 0);
        $roomTypeId = (int) ($item['roomTypeId'] ?? 0);
        $quantity = (int) ($item['quantity'] ?? 1);
        if ($propertyId <= 0 || $roomTypeId <= 0) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, "第" . ($idx + 1) . "项缺少 propertyId/roomTypeId");
        }
        if ($quantity < 1 || $quantity > 10) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, "第" . ($idx + 1) . "项数量须为1-10");
        }
        $useDate = trim((string) ($item['useDate'] ?? ''));
        $endDate = trim((string) ($item['endDate'] ?? ''));
        $contactName = trim((string) ($item['contactName'] ?? ''));
        $contactPhone = trim((string) ($item['contactPhone'] ?? ''));
        if ($useDate === '' || $endDate === '' || (! $forQuote && ($contactName === '' || $contactPhone === ''))) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, "第" . ($idx + 1) . "项缺少入离店日期或联系人");
        }

        $property = Db::table('merchant_store')->where('id', $propertyId)->where('site_id', $siteId)
            ->where('business_type', 'hotel')->where('status', 1)->where('kyc_status', 1)
            ->where('content_status', 2)->where('publish_status', 1)->where('operating_status', 1)
            ->whereNull('deleted_at')->first();
        if (! $property) {
            throw new BusinessException(ErrorCode::NOT_FOUND, "第" . ($idx + 1) . "项酒店物业不存在或暂不可预订");
        }
        $room = Db::table('hotel_room_type')->where('id', $roomTypeId)->where('property_id', $propertyId)
            ->where('status', 1)->where('publish_status', 2)->whereNull('deleted_at')->first();
        if (! $room) {
            throw new BusinessException(ErrorCode::NOT_FOUND, "第" . ($idx + 1) . "项房型不存在或已停售");
        }
        $room = (array) $room;
        $dates = $this->stockService->datesOf(1, $useDate, $endDate, $siteId, $propertyId, $roomTypeId);
        if (strtotime($dates[0]) < strtotime(date('Y-m-d'))) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, "第" . ($idx + 1) . "项入住日期不能早于今天");
        }

        return [
            'propertyId' => $propertyId, 'roomTypeId' => $roomTypeId, 'quantity' => $quantity,
            'useDate' => $useDate, 'endDate' => $endDate, 'dates' => $dates,
            'isCitizen' => (int) ($item['isCitizen'] ?? 0) === 1,
            'contactName' => $contactName, 'contactPhone' => $contactPhone,
            'guests' => $this->pricingService->normalizeGuests($item['travelers'] ?? null, $quantity),
            'remark' => mb_substr(trim((string) ($item['remark'] ?? '')), 0, 500),
            'addons' => is_array($item['addons'] ?? null) ? $item['addons'] : [],
            'guestCount' => max(1, (int) ($item['guestCount'] ?? $quantity)),
            'property' => (array) $property, 'room' => $room,
            'propertyImage' => $this->propertyImage($property->images ?? null),
        ];
    }

    private function propertyImage(mixed $value): string
    {
        $images = is_string($value) ? (json_decode($value, true) ?: []) : (array) $value;
        return is_string($images[0] ?? null) ? $images[0] : '';
    }

    private function aesKey(): string
    {
        return (string) $this->config->get('mtrip.aes_key', '');
    }
}

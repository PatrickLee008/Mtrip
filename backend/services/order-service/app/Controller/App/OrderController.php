<?php

declare(strict_types=1);

namespace App\Controller\App;

use App\Constants\BookingConst;
use App\Controller\AbstractController;

use App\Service\Booking\BookingEventService;
use App\Service\Booking\BookingLifecycleService;
use App\Service\Booking\BookingNotificationService;
use App\Service\Booking\BookingRefundService;
use App\Service\FraudService;
use App\Service\OrderPayService;
use App\Service\PayAtHotelPricingService;
use App\Service\OrderStockService;
use App\Service\Payment\MmqrCheckoutService;
use App\Service\PaymentResultHandler;
use App\Service\PricingService;
use App\Service\SettlementService;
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
use Mtrip\Shared\Support\MaskHelper;
use Mtrip\Shared\Support\OrderNoGenerator;
use Mtrip\Shared\Support\Result;
use Mtrip\Shared\Support\UserNotify;
use Mtrip\Shared\Wallet\WalletConfig;

/**
 * C端订单接口:下单/支付(本期mock)/列表/详情/取消/退款申请/核销码
 * 正式 Stripe/PayPal 收单归 payment-service(模块06)
 */
class OrderController extends AbstractController
{
    #[Inject]
    protected OrderStockService $stockService;

    #[Inject]
    protected WalletService $walletService;

    #[Inject]
    protected WalletHoldService $walletHold;

    #[Inject]
    protected FraudService $fraudService;

    #[Inject]
    protected SettlementService $settlementService;

    #[Inject]
    protected PricingService $pricingService;

    #[Inject]
    protected BookingLifecycleService $bookingLifecycle;

    #[Inject]
    protected BookingEventService $bookingEvents;

    #[Inject]
    protected BookingNotificationService $bookingNotifications;

    #[Inject]
    protected BookingRefundService $bookingRefunds;

    #[Inject]
    protected PaymentResultHandler $payHandler;

    #[Inject]
    protected ConfigInterface $config;

    /** 支付成功统一落账(与 KBZ 业务通知共用) */
    #[Inject]
    protected OrderPayService $orderPay;

    #[Inject]
    protected PayAtHotelPricingService $hotelPricing;

    /** KBZPay MMQR 出码 / 状态 / 可用支付方式 */
    #[Inject]
    protected MmqrCheckoutService $mmqr;

    /** 创建订单:锁定价格日历库存,10分钟未支付由定时任务过期(实现方案 M4 §2.3) */
    public function create(): array
    {
        $siteId = $this->requireSiteId();
        $userId = UserContext::userId();
        $target = $this->resolveCreateTarget($siteId);
        $orderType = $target['orderType'];
        $propertyId = $target['propertyId'];
        $roomTypeId = $target['roomTypeId'];
        $goodsId = $target['goodsId'];
        $skuId = $target['skuId'];
        $quantity = $this->intInput('quantity', 1);
        if ($quantity < 1 || $quantity > 10) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, '购买数量须为1-10');
        }
        $useDate = $this->requireStr('useDate');
        $contactName = $this->requireStr('contactName');
        $contactPhone = $this->requireStr('contactPhone');

        $endDate = $orderType === 1 ? $this->requireStr('endDate') : null;
        $sku = $target['sku'];
        if ($orderType === 2 && (int) $sku['book_limit'] > 0 && $quantity > (int) $sku['book_limit']) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, "该票种单人限购{$sku['book_limit']}张");
        }

        $dates = $this->stockService->datesOf($orderType, $useDate, $endDate, $siteId, $propertyId, $roomTypeId);
        if (strtotime($dates[0]) < strtotime(date('Y-m-d'))) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, '使用日期不能早于今天');
        }

        $isCitizen = $this->intInput('isCitizen', 0) === 1;
        $couponId = $this->intInput('couponId', 0);
        $payAtHotel = $this->intInput('payAtHotel', 0) === 1;
        if ($payAtHotel && $orderType !== 1) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, '仅酒店预订支持到店支付');
        }
        $guests = $this->pricingService->normalizeGuests($this->input('travelers'), $quantity);
        $remark = mb_substr($this->strInput('remark'), 0, 500);
        /* 附加服务(仅酒店):所选服务键 + 入住人数(「按人」计价用,缺省按间数) */
        $addonKeys = $orderType === 1 ? $this->input('addons') : null;
        $guestCount = max(1, $this->intInput('guestCount', $quantity));

        $orderNo = OrderNoGenerator::orderNo($siteId);
        // M4:预订字段(状态/10分钟支付截止/特殊请求/政策快照),非酒店订单仅双写基础状态字段
        $priced = Db::transaction(function () use (
            $siteId, $userId, $target, $sku, $orderType, $propertyId, $roomTypeId, $goodsId, $skuId,
            $quantity, $dates, $useDate, $endDate, $orderNo, $contactName, $contactPhone,
            $isCitizen, $couponId, $guests, $remark, $addonKeys, $guestCount, $payAtHotel
        ) {
            MerchantAccessGuard::lockBookable([$target['owner']], $siteId);
            if ($orderType === 1) {
                MerchantAccessGuard::lockProperties([$target['owner']], $siteId);
                $sku = (array) Db::table('hotel_room_type')->where('id', $roomTypeId)
                    ->where('property_id', $propertyId)->where('status', 1)->where('publish_status', 2)
                    ->whereNull('deleted_at')->lockForUpdate()->first();
            } else {
                MerchantAccessGuard::lockGoods([$target['owner']], $siteId);
                $sku = (array) Db::table('ticket_type')->where('id', $skuId)
                    ->where('goods_id', $goodsId)->where('status', 1)->whereNull('deleted_at')->lockForUpdate()->first();
            }
            if ($sku === []) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, '房型/票种已停售');
            }
            [$totalAmount, $changes] = $this->stockService->lock(
                $siteId, $propertyId, $goodsId, $orderType, $orderType === 1 ? $roomTypeId : $skuId,
                $sku, $dates, $quantity, $isCitizen
            );
            // 长住优惠:仅酒店,按住宿夜数命中最高梯度,对原总价打折
            $tier = $orderType === 1 ? \Mtrip\Shared\Support\LongStayOffer::tier(
                \Mtrip\Shared\Support\LongStayOffer::activeTiers($siteId, [$propertyId]), $propertyId, count($dates), $roomTypeId
            ) : null;
            $longstay = \Mtrip\Shared\Support\LongStayOffer::discount($tier, $totalAmount);
            // 优惠券(可选):校验归属/状态/有效期/适用范围/门槛,计算抵扣(不在此消耗,支付时消耗)
            [$couponRefId, $couponDiscount, $couponSnapshot] = $couponId > 0
                ? $this->pricingService->resolveCoupon($siteId, $userId, $couponId, $orderType,
                    $propertyId, $roomTypeId, $goodsId, $skuId, round($totalAmount - $longstay, 2),
                    true, $quantity, $useDate, $orderType === 1 ? $endDate : null)
                : [0, 0.0, null];
            // 附加服务:不进券/长住基数,按原价加在实付上
            [$addonAmount, $addonSnapshot] = $this->pricingService->addonCharge($propertyId, $addonKeys, $guestCount, count($dates), $quantity);
            $payAmount = max(0.0, round($totalAmount - $longstay - $couponDiscount, 2)) + $addonAmount;
            $hotelOption = null;
            if ($payAtHotel) {
                $hotelOption = $this->hotelPricing->requireAvailable($this->hotelPricing->option(
                    $siteId, (int) $target['merchantId'], $propertyId,
                    max(0.0, round($totalAmount - $longstay - $couponDiscount, 2)), $addonAmount
                ));
                $payAmount = $hotelOption['prepayAmount'];
            }
            // 金额确认:与用户看到的应付不一致就不建单(抛错回滚已锁库存),返回最新明细
            $this->pricingService->assertExpectedPay($this->input('expectedPayAmount'), [
                'original' => round($totalAmount, 2),
                'longstayDiscount' => round($longstay, 2),
                'couponDiscount' => round($couponDiscount, 2),
                'addonAmount' => $addonAmount,
                'payAmount' => $payAmount,
            ]);
            $unitPrice = round($totalAmount / max(1, count($dates)) / $quantity, 2);
            $bookingFields = $this->bookingLifecycle->buildCreateFields($orderType, $propertyId, $roomTypeId, $remark, $siteId);
            $orderId = (int) Db::table('order_main')->insertGetId([
                'order_no' => $orderNo,
                'site_id' => $siteId,
                'user_id' => $userId,
                'order_type' => $orderType,
                'is_citizen' => $isCitizen ? 1 : 0,
                'merchant_id' => $target['merchantId'],
                'supplier_id' => $target['supplierId'],
                'property_id' => $propertyId,
                'goods_id' => $goodsId,
                'goods_name' => $target['name'],
                'goods_image' => $target['image'],
                'sku_id' => $skuId,
                'room_type_id' => $roomTypeId,
                'sku_name' => (string) ($sku['room_name'] ?? $sku['ticket_name'] ?? ''),
                'quantity' => $quantity,
                'unit_price' => $unitPrice,
                'original_price' => (float) $sku['base_price'],
                'total_amount' => $totalAmount,
                'discount_amount' => round($longstay + $couponDiscount, 2),
                'longstay_discount' => $longstay,
                'longstay_funding_snapshot' => \Mtrip\Shared\Support\LongStayOffer::fundingSnapshot($tier, $longstay),
                'coupon_id' => $couponRefId,
                'coupon_discount' => $couponDiscount,
                'coupon_snapshot' => $couponSnapshot,
                'alloc_coupon_discount' => $couponDiscount,
                'pay_amount' => $payAmount,
                'addon_amount' => $addonAmount,
                'addon_snapshot' => $addonSnapshot,
                'order_status' => 0,
                'use_date' => $useDate,
                'end_date' => $endDate,
                'contact_name' => mb_substr($contactName, 0, 50),
                'contact_phone' => CryptoHelper::encrypt($contactPhone, $this->aesKey()),
                'guests' => $guests !== [] ? CryptoHelper::encrypt(json_encode($guests, JSON_UNESCAPED_UNICODE), $this->aesKey()) : null,
                'remark' => $remark,
                'meal_plan_snapshot' => $orderType === 1 ? mb_substr((string) ($sku['meal_plan'] ?? ''), 0, 255) : '',
            ] + ($hotelOption ? $this->hotelPricing->bookingFields($hotelOption) : []) + $bookingFields);
            $this->stockService->logChanges($orderId, $changes);
            $newBooking = [
                'id' => $orderId,
                'order_no' => $orderNo,
                'site_id' => $siteId,
                'merchant_id' => $target['merchantId'],
                'property_id' => $propertyId,
                'goods_name' => $target['name'],
                'sku_name' => (string) ($sku['room_name'] ?? $sku['ticket_name'] ?? ''),
                'quantity' => $quantity,
                'use_date' => $useDate,
                'contact_name' => mb_substr($contactName, 0, 50),
            ];
            $this->bookingEvents->log($newBooking, 'created', \App\Constants\BookingConst::OPERATOR_GUEST, $userId, '', 1, [
                'payAmount' => $payAmount,
                'paymentExpiresAt' => $bookingFields['payment_expires_at'],
            ]);
            \App\Service\BookingConsumerGuard::lockActive($siteId, $userId);
            return [
                'orderId' => $orderId,
                'original' => $totalAmount,
                'longstay' => $longstay,
                'coupon' => $couponDiscount,
                'addon' => $addonAmount,
                'payAmount' => $payAmount,
                'hotelOption' => $hotelOption,
                'newBooking' => $newBooking,
            ];
        });

        // 新预订通知商户(事件后置容错,不影响下单主流程)
        $this->payHandler->notifyMerchantNewBooking($priced['newBooking']);

        return Result::success([
            'orderId' => $priced['orderId'],
            'orderNo' => $orderNo,
            'priceDetail' => [
                'original' => $priced['original'],
                'longstayDiscount' => $priced['longstay'],
                'couponDiscount' => $priced['coupon'],
                'addonAmount' => $priced['addon'],
                'payAmount' => $priced['payAmount'],
                'payAtHotel' => $priced['hotelOption'] !== null,
                'hotelBalance' => $priced['hotelOption']['hotelBalance'] ?? 0,
                'hotelOption' => $priced['hotelOption'] !== null
                    ? array_diff_key($priced['hotelOption'], ['commercialTerms' => true])
                    : null,
            ],
        ], '下单成功,请在支付截止时间前完成支付');
    }

    /**
     * 支付:payMethod 1Stripe 2PayPal(均为 mock,直接置为已支付)3余额(真实扣 mTrip 钱包)5KBZPay MMQR。
     * 余额支付在同一事务内:行锁扣 user_info.balance → 写 user_balance_log(消费,负数)
     * → 置已支付生成核销码 → 写 finance_flow(1收入/1订单支付)。任一步失败整单回滚。
     * KBZ MMQR 只出码(不改为已支付),到账由支付中心业务通知 → PaymentSettleService::onPaid 落账。
     *
     * useWallet=1(Super Admin PRD 模块 25 钱包部分抵扣):钱包先抵扣 min(可用余额, 酒店单笔限额, 应付),
     * 剩余用 payMethod 付清(KBZ 出差额码 / mock 当场付);钱包够付全额时自动改为钱包支付(payMethod 3)。
     * 不传 useWallet 按 0 处理(旧客户端行为不变)。payMethod 3 受单笔限额约束,超限需改用部分抵扣。
     */
    public function pay(): array
    {
        $orderId = $this->requireId('orderId');
        $payMethod = $this->intInput('payMethod', 1);
        $useWallet = $this->intInput('useWallet', 0) === 1;
        if (! in_array($payMethod, [1, 2, 3, BookingConst::PAY_METHOD_KBZ_MMQR], true)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, '支付方式不正确');
        }

        $snapshot = Db::table('order_main')->where('id', $orderId)->where('site_id', $this->requireSiteId())
            ->where('user_id', UserContext::userId())->whereNull('deleted_at')->first();
        if (! $snapshot) {
            throw new BusinessException(ErrorCode::NOT_FOUND, '订单不存在');
        }
        $snapshot = (array) $snapshot;
        /**
         * Trip 内的预订只能经 `trip/pay` 整单支付:单付一笔会按已分摊券额的价格付款、把整单券核销掉,
         * 且 Trip 其余预订从此无法整单支付。trip_id 下单后不变,快照判断即可。
         */
        if ((int) ($snapshot['trip_id'] ?? 0) > 0) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, '该预订属于多预订行程,请整单支付');
        }
        $payable = round((float) $snapshot['pay_amount'], 2);
        if ($payable <= 0) {
            $payMethod = 3;
            $useWallet = false;
        }
        $cap = ($payable > 0 && ($payMethod === 3 || $useWallet)) ? WalletConfig::maxUse(WalletHoldService::limitType((int) $snapshot['order_type'])) : 0;
        if ($payMethod === 3 && $payable - $cap > 0.005) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, '超出钱包单笔可用限额,请用其他支付方式补足');
        }
        // 钱包够付全额(余额与限额都够)就直接钱包支付,不出差额为 0 的码
        if ($useWallet && $payMethod !== 3 && (int) $snapshot['wallet_hold_status'] !== WalletHoldService::HELD
            && WalletHoldService::portion($this->walletBalance(), $cap, $payable) + 0.005 >= $payable) {
            $payMethod = 3;
        }
        if ($payMethod === BookingConst::PAY_METHOD_KBZ_MMQR) {
            return Result::success($this->mmqr->createForOrder($snapshot, $useWallet), '请使用 KBZPay 或 MMQR 银行 App 扫码支付');
        }
        $result = Db::transaction(function () use ($orderId, $payMethod, $snapshot, $useWallet) {
            MerchantAccessGuard::lockBookable([$snapshot], (int) $snapshot['site_id']);
            if ((int) $snapshot['order_type'] === 1) {
                MerchantAccessGuard::lockProperties([$snapshot], (int) $snapshot['site_id']);
            }
            $order = $this->lockOwnOrder($orderId);
            $identityFields = ['merchant_id', 'site_id', 'order_type', 'supplier_id'];
            $identityFields = array_merge(
                $identityFields,
                (int) $order['order_type'] === 1
                    ? ['property_id', 'room_type_id']
                    : ['goods_id', 'sku_id'],
            );
            foreach ($identityFields as $field) {
                if ((int) $order[$field] !== (int) $snapshot[$field]) {
                    throw new BusinessException(ErrorCode::DATA_CONFLICT, '订单归属已变更');
                }
            }
            if ((int) $order['order_status'] !== 0) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, '订单不是待支付状态');
            }
            // 先锁券再扣款:券已被别的订单用掉就在这里拒绝,不产生任何扣款
            $couponRec = $this->pricingService->lockCouponForPay((int) $order['coupon_id']);
            $payAmount = round((float) $order['pay_amount'], 2);
            $tradeNo = ($payMethod === 3 ? 'WALLET' : 'MOCK') . OrderNoGenerator::flowNo();
            // 余额支付:先真实扣款(余额不足在此抛错回滚),再走统一的支付结果入口
            // 切换支付方式前退回原冻结，全额扣款失败则一起回滚。
            if ((int) $order['wallet_hold_status'] === WalletHoldService::HELD && ($payMethod === 3 || ! $useWallet)) {
                $this->walletHold->releaseOrder($order, '切换支付方式', false);
            }
            if ($payMethod === 3 && $payAmount > 0) {
                $this->walletService->debit(
                    (int) $order['site_id'],
                    (int) $order['user_id'],
                    $payAmount,
                    2,
                    $orderId,
                    "订单 {$order['order_no']} 钱包支付",
                );
                $this->walletHold->recordFullOrder($orderId, $payAmount);
            } elseif ($useWallet) {
                // mock 渠道 + 钱包部分抵扣:先扣抵扣额,其余当场由 mock 付清
                $this->walletHold->holdOrder($order, true);
            }
            // 置已支付 / 资金流水 / 库存 / 销量 / 核销券 / 结算:与 KBZ 业务通知落账同一实现
            $verifyCode = $this->orderPay->settleOrder($order, $payMethod, $tradeNo, $couponRec);
            return ['verifyCode' => $verifyCode, 'order' => $order];
        });

        // 预订确认站内通知 + 商户通知(事件后置,失败不影响支付结果)
        $this->orderPay->notifyConfirmed([$result['order']]);

        return Result::success(['verifyCode' => $result['verifyCode']], '支付成功');
    }

    /**
     * 支付状态轮询(KBZPay MMQR):GET pay/status?payNo=&refresh=0|1
     * refresh=1 让支付中心实时查 KBZ;支付中心已 paid 而本服务未落账时同步落账一次(幂等)。只能查本人的单。
     */
    public function payStatus(): array
    {
        return Result::success($this->mmqr->status(
            $this->requireStr('payNo'),
            $this->intInput('refresh', 0) === 1,
            UserContext::userId(),
        ));
    }

    /**
     * 可用支付方式:GET pay/methods?orderId=&currency=
     * 传 orderId(本人订单)时按订单计价币种判定(与出码同口径 MmqrCheckoutService::orderCurrency);
     * 否则用 currency,缺省按当前站点币种。
     */
    public function payMethods(): array
    {
        $currency = $this->strInput('currency');
        if (($orderId = $this->intInput('orderId')) > 0) {
            $currency = $this->mmqr->orderCurrency($this->ownOrder($orderId));
        }
        return Result::success($this->mmqr->methods($this->requireSiteId(), $currency));
    }

    /** 我的订单分页:status 可选过滤 */
    public function list(): array
    {
        [$page, $pageSize] = $this->pageParams();
        $query = Db::table('order_main')
            ->where('user_id', UserContext::userId())
            ->whereNull('deleted_at')
            ->orderByDesc('id');
        $status = $this->input('status');
        if ($status !== null && $status !== '') {
            $query->where('order_status', (int) $status);
        }
        $total = (clone $query)->count();
        $list = $query->forPage($page, $pageSize)
            /* trip_id:同一 Trip 下的多个预订要在 C 端「我的预订」归并成一张卡(Figma 289:1112),
               客户端按它分组;0 = 独立单。列早已存在(M0 预留),这里只是补进 select */
            ->get(['id', 'order_no', 'order_type', 'trip_id', 'property_id', 'goods_id', 'goods_name', 'goods_image',
                'room_type_id', 'sku_id', 'sku_name', 'quantity', 'pay_amount', 'pay_at_hotel', 'hotel_balance', 'order_status', 'refund_status',
                'use_date', 'end_date', 'created_at'])
            ->map(static fn ($row) => (array) $row)->all();
        // 与酒店评价提交接口一致，已提交的订单不可重复评价。按页批量查询。
        $hotelOrders = array_filter($list, static fn (array $item): bool =>
            (int) $item['order_type'] === 1 && (int) $item['property_id'] > 0
            && in_array((int) $item['order_status'], [2, 3], true));
        if ($hotelOrders) {
            $reviewed = Db::table('goods_review')->where('site_id', UserContext::siteId())
                ->where('user_id', UserContext::userId())
                ->whereIn('order_id', array_column($hotelOrders, 'id'))->pluck('order_id')->all();
            $reviewed = array_fill_keys($reviewed, true);
            foreach ($hotelOrders as $index => $item) {
                $list[$index]['reviewed'] = isset($reviewed[$item['id']]);
            }
        }
        return Result::page($list, $total, $page, $pageSize);
    }

    /** 订单详情:联系人手机号脱敏,已支付订单含核销码 */
    public function detail(): array
    {
        $order = $this->ownOrder($this->requireId('orderId'));
        $order['contact_phone'] = MaskHelper::mobile($this->decryptPhone((string) $order['contact_phone']));
        $order['guests'] = $this->decryptGuests((string) ($order['guests'] ?? ''));
        if (! in_array((int) $order['order_status'], [1, 2], true)) {
            $order['verify_code'] = '';
        }
        unset($order['longstay_funding_snapshot'], $order['merchant_commercial_snapshot'], $order['platform_commission'], $order['merchant_receivable'], $order['supplier_cost'], $order['coupon_snapshot'], $order['hotel_terms_snapshot'], $order['deleted_at']);
        /**
         * 已取消/退款中/已退款的单,补一段 `cancelInfo` 给 C 端取消详情页
         * (Figma `1685:3429`「Booking Cancelled by Merchant」要区分是谁取消的):
         *   - 谁取消的只记在 `order_booking_event.operator_type`(0系统 1住客 2商户 3平台),
         *     `order_main` 上没有这个字段 —— 这里取最后一条 `cancelled` 事件,不加列、不动表。
         *   - 退款单号/金额在 `order_refund`,订单行上只有 `refund_status`。
         * 未取消的单不带这一段,省一次查询。
         */
        if (in_array((int) $order['order_status'], [4, 5, 6], true)) {
            $event = Db::table('order_booking_event')
                ->where('order_id', (int) $order['id'])->where('event_type', 'cancelled')
                ->orderByDesc('id')->first(['operator_type']);
            $refund = Db::table('order_refund')
                ->where('order_id', (int) $order['id'])->whereNull('deleted_at')
                ->orderByDesc('id')->first(['refund_no', 'refund_amount', 'refund_channel', 'status']);
            $order['cancelInfo'] = [
                'needsDestination' => $refund && (int) $refund->refund_channel === 0 && (int) $refund->status === 2,
                'refundChannel' => $refund ? (int) $refund->refund_channel : null,
                'refundStatus' => $refund ? (int) $refund->status : null,
                'operatorType' => $event ? (int) $event->operator_type : 0,
                'refundNo' => $refund ? (string) $refund->refund_no : '',
                'refundAmount' => $refund ? (float) $refund->refund_amount : 0.0,
            ];
        }
        return Result::success($order);
    }

    /** 取消待支付订单:释放锁定库存 */
    public function cancel(): array
    {
        $orderId = $this->requireId('orderId');
        $order = $this->ownOrder($orderId);
        if ((int) $order['order_status'] !== 0) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, '仅待支付订单可直接取消');
        }
        $reason = $this->strInput('reason', '用户主动取消');
        if ((int) $order['order_type'] === 1) {
            $this->bookingLifecycle->cancel(
                $orderId,
                (int) $order['user_id'],
                '',
                $reason,
                \App\Constants\BookingConst::OPERATOR_GUEST,
            );
            // 待支付的 Trip 预订取消会连带关闭整单(BookingLifecycleService::closePendingTrip)
            return Result::success(null, (int) ($order['trip_id'] ?? 0) > 0 ? '行程已取消,同行程的待支付预订已一并取消' : '订单已取消');
        }
        Db::transaction(function () use ($orderId) {
            $order = $this->lockOwnOrder($orderId);
            if ((int) $order['order_status'] !== 0) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, '仅待支付订单可直接取消');
            }
            Db::table('order_main')->where('id', $orderId)->update([
                'order_status' => 4,
                'booking_status' => \App\Constants\BookingConst::STATUS_CANCELLED,
                'cancel_reason' => mb_substr($this->strInput('reason', '用户主动取消'), 0, 500),
                'cancel_time' => date('Y-m-d H:i:s'),
                'version' => Db::raw('version + 1'),
            ]);
            $this->stockService->release($order);
            $this->walletHold->releaseOrder($order, '用户取消');
            $this->bookingEvents->log($order, 'cancelled', \App\Constants\BookingConst::OPERATOR_GUEST, (int) $order['user_id'], '', 1, [
                'reason' => '用户主动取消',
            ]);
        });
        return Result::success(null, '订单已取消');
    }

    /**
     * 退款预览(取消页透明展示):按退改规则算可退,再扣平台便民费(仅用户主动取消收)。
     * PRD 模块 11:结账不收平台费,取消时才从可退额扣;取消页展示 取消费/退款额。
     */
    public function refundQuote(): array
    {
        $order = $this->ownOrder($this->requireId('orderId'));
        $pending = $this->awaitingDestination($order);
        if ($pending) {
            return Result::success(['payAmount' => (float) $order['pay_amount'], 'refundable' => (float) $pending->refund_amount,
                'refundAmount' => (float) $pending->refund_amount, 'addonRefund' => (float) $pending->refund_addon,
                'platformFee' => 0, 'hotelBalance' => 0, 'cancellationFee' => 0, 'refundChannel' => 1,
                'refundChannelText' => 'mTrip Wallet', 'availableRefundChannels' => $this->refundChannels($order), 'awaitingDestination' => true,
                'refund_hotel_commission' => (float) $pending->refund_hotel_commission, 'refund_hotel_deposit' => (float) $pending->refund_hotel_deposit,
                'refund_transaction_fee' => (float) $pending->refund_transaction_fee, 'refund_addon' => (float) $pending->refund_addon]);
        }
        if ((int) $order['order_status'] !== 1) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, '仅已支付且未使用的订单可预览退款');
        }
        $q = $this->computeRefund($order);
        return Result::success([
            'payAmount' => $q['payAmount'],
            'refundable' => $q['refundable'],
            'cancellationFee' => round($q['payAmount'] - $q['refundable'], 2),
            // 附加服务退款额(全额退,不受取消政策影响,已含在 refundable / refundAmount 里)
            'addonRefund' => $q['addonRefund'],
            'platformFee' => $q['platformFee'],
            'refundAmount' => $q['refundAmount'],
            'hotelBalance' => (int) ($order['pay_at_hotel'] ?? 0) === 1 ? (float) $order['hotel_balance'] : 0.0,
            'refundChannel' => 1, 'refundChannelText' => 'mTrip Wallet',
            'availableRefundChannels' => $this->refundChannels($order),
        ] + $this->bookingRefunds->breakdownFor($order, $q['refundAmount']));
    }

    /** 申请退款:已支付未使用订单,按退改规则+平台费核算净退款额,进入商户审核流 */
    public function applyRefund(): array
    {
        $orderId = $this->requireId('orderId');
        $reason = $this->requireStr('reason');
        $refundNo = 'R' . date('YmdHis') . str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);

        $snap = Db::transaction(function () use ($orderId, $reason, $refundNo) {
            $order = $this->lockOwnOrder($orderId);
            $refundChannel = $this->intInput('refundChannel', 1);
            $recipient = $this->refundRecipient($order, $refundChannel);
            $pending = $this->awaitingDestination($order);
            if ($pending) {
                $this->saveDestination((int) $pending->id, $order, $recipient, (int) $order['booking_status'] === BookingConst::STATUS_CANCELLED);
                Db::table('order_refund')->where('id', $pending->id)->update(['refund_channel' => $refundChannel] + ($refundChannel === 2 ? \App\Service\Payment\RefundSettleService::queueFields($order) : []));
                return ['selected' => true, 'refundNo' => $pending->refund_no];
            }
            if ((int) $order['order_status'] !== 1) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, '仅已支付且未使用的订单可申请退款');
            }
            $q = $this->computeRefund($order);
            if ($q['refundAmount'] <= 0) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, '按退改规则该订单不可退款');
            }
            $images = $this->input('images');
            $refundId = Db::table('order_refund')->insertGetId([
                'refund_no' => $refundNo,
                'site_id' => (int) $order['site_id'],
                'order_id' => (int) $order['id'],
                'order_no' => (string) $order['order_no'],
                'user_id' => (int) $order['user_id'],
                'merchant_id' => (int) $order['merchant_id'],
                'property_id' => (int) $order['property_id'],
                'room_type_id' => (int) $order['room_type_id'],
                'refund_type' => $q['refundAmount'] >= (float) $order['pay_amount'] ? 1 : 2,
                'apply_amount' => $q['refundAmount'],
                'refund_channel' => $refundChannel,
                // KBZ 原路退款记原支付单号(平台审核通过后排队 / 合并提交支付中心)
                'pay_no' => $refundChannel === 2 ? (string) $order['pay_trade_no'] : '',
                'reason' => mb_substr($reason, 0, 500),
                'images' => is_array($images) ? json_encode($images, JSON_UNESCAPED_UNICODE) : null,
                'status' => 0,
            ] + $this->bookingRefunds->breakdownFor($order, $q['refundAmount']));
            $this->saveDestination((int) $refundId, $order, $recipient);
            // 记录本单平台便民费及住客选定的退款渠道,供审核和对账使用。
            Db::table('order_main')->where('id', $orderId)->update([
                'order_status' => 5,
                'refund_status' => 1,
                'platform_fee' => $q['platformFee'],
                'version' => Db::raw('version + 1'),
            ]);
            $this->bookingEvents->log($order, 'refund_applied', \App\Constants\BookingConst::OPERATOR_GUEST, (int) $order['user_id'], '', 1, [
                'refundNo' => $refundNo,
                'refundAmount' => $q['refundAmount'],
                'refundChannel' => $refundChannel,
            ], 'refund');
            return [
                'order' => $order,
                'orderType' => (int) $order['order_type'],
                'siteId' => (int) $order['site_id'],
                'userId' => (int) $order['user_id'],
                'goodsName' => (string) $order['goods_name'],
                'orderNo' => (string) $order['order_no'],
                'refundAmount' => $q['refundAmount'],
                'refundChannel' => $refundChannel,
            ];
        });

        if (! empty($snap['selected'])) return Result::success(['refundNo' => $snap['refundNo']]);

        // 住客取消(申请退款)站内通知(事件后置,失败不影响退款申请);KBZ 订单原路退回用 refund_requested_original
        try {
            UserNotify::order($snap['order'], match ($snap['refundChannel']) {
                2 => 'refund_requested_original', 3 => 'refund_requested_external', default => 'refund_requested',
            },
                ['amount' => $snap['refundAmount']]);
        } catch (\Throwable) {
        }
        if ($snap['orderType'] === 1) {
            try {
                $this->bookingNotifications->push(
                    $snap['order'],
                    '住客提交退款申请',
                    "预订「{$snap['goodsName']}」(订单 {$snap['orderNo']})的住客已提交退款申请,申请金额 {$snap['refundAmount']}。",
                );
            } catch (\Throwable) {
            }
        }
        // 风控:取消/退款行为评估(阈值化,后置容错,不影响退款申请)
        try {
            $this->fraudService->evaluateCancellation($snap['siteId'], $snap['userId']);
        } catch (\Throwable) {
        }

        return Result::success(['refundNo' => $refundNo], '退款申请已提交,等待商户审核');
    }

    /**
     * 退款核算:refundable=按退改规则可退额;platformFee=可退额×站点便民费率(仅用户主动取消);
     * refundAmount=refundable−platformFee。
     * @return array{payAmount:float,refundable:float,platformFee:float,refundAmount:float}
     */
    private function computeRefund(array $order): array
    {
        if ((int) ($order['pay_at_hotel'] ?? 0) === 1) {
            $quote = $this->bookingRefunds->quote($order);
            $addon = (float) ($quote['refund_addon'] ?? 0);
            $fee = 0.0; // The transaction fee is already excluded from the refundable components.
            return [
                'payAmount' => $quote['payAmount'], 'addonRefund' => $addon,
                'refundable' => $quote['refundable'], 'platformFee' => $fee,
                'refundAmount' => max(0.0, round($quote['refundable'] - $fee, 2)),
            ];
        }
        /* 附加服务全额退,不受取消政策影响,也不收平台便民费;下面的规则只作用于房费部分 */
        $total = (float) $order['pay_amount'];
        $addon = min($total, max(0.0, (float) ($order['addon_amount'] ?? 0)));
        $pay = round($total - $addon, 2);
        $orderType = (int) $order['order_type'];
        $rule = Db::table('goods_refund_rule')->whereNull('deleted_at')
            ->when($orderType === 1, static fn ($query) => $query->where('property_id', (int) $order['property_id']))
            ->when($orderType !== 1, static fn ($query) => $query->where('goods_id', (int) $order['goods_id']))
            ->where(static function ($q) use ($order, $orderType) {
                $q->where(static function ($q2) use ($order, $orderType) {
                    $skuId = $orderType === 1 ? (int) $order['room_type_id'] : (int) $order['sku_id'];
                    $q2->where('sku_type', $orderType)->where('sku_id', $skuId);
                })->orWhere('sku_type', 0);
            })
            ->orderByDesc('sku_type') // SKU 级(1/2)优先于商品级(0)
            ->first();

        $refundable = $pay; // 无规则视为免费取消(全额可退)
        if ($rule) {
            $rule = (array) $rule;
            $type = (int) $rule['rule_type'];
            if ($type === 3) {
                $refundable = 0.0;              // 不可退
            } elseif ($type === 2) {
                $refundable = $this->stepRefundable($pay, $rule, $order); // 阶梯
            }
            // type=1 免费取消 → 全额
        }
        $rate = $this->platformFeeRate((int) $order['site_id']);
        $platformFee = round($refundable * $rate, 2);
        $refundAmount = max(0.0, round($refundable - $platformFee + $addon, 2));
        $refundable = round($refundable + $addon, 2);
        return [
            'payAmount' => round($total, 2),
            'addonRefund' => round($addon, 2),
            'refundable' => round($refundable, 2),
            'platformFee' => $platformFee,
            'refundAmount' => $refundAmount,
        ];
    }

    private function awaitingDestination(array $order): ?object
    {
        if ((int) ($order['pay_at_hotel'] ?? 0) !== 1) return null;
        return Db::table('order_refund')->where('order_id', $order['id'])->where('site_id', $order['site_id'])
            ->where('refund_channel', 0)->where('status', 2)->whereNull('deleted_at')->first();
    }

    private function refundChannels(array $order): array
    {
        if ((int) ($order['pay_at_hotel'] ?? 0) !== 1) return [1];
        return \App\Service\Payment\RefundSettleService::isKbzOrder($order) ? [1, 2, 3] : [1, 3];
    }

    private function refundRecipient(array $order, int $channel): ?string
    {
        if ($channel === 1) return null;
        if ($channel === 2 && in_array(2, $this->refundChannels($order), true)) {
            return CryptoHelper::encrypt(json_encode(['KBZPay', 'Original payer', (string) $order['pay_trade_no']], JSON_THROW_ON_ERROR), $this->aesKey());
        }
        if ($channel !== 3 || (int) ($order['pay_at_hotel'] ?? 0) !== 1) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Refund method unavailable for this booking');
        }
        $provider = $this->requireStr('provider');
        $holder = $this->requireStr('holder');
        $number = $this->requireStr('accountNumber');
        if (mb_strlen($provider) > 100 || mb_strlen($holder) > 100 || ! preg_match('/^[+a-zA-Z0-9 -]{4,60}$/D', $number)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Check the bank or e-wallet account details');
        }
        return CryptoHelper::encrypt(json_encode([$provider, $holder, $number], JSON_THROW_ON_ERROR), $this->aesKey());
    }

    private function saveDestination(int $refundId, array $order, ?string $recipient, bool $closeBooking = true): void
    {
        Db::table('order_refund_destination')->insert(['refund_id' => $refundId,
            'site_id' => $order['site_id'], 'close_booking' => (int) $closeBooking, 'recipient_cipher' => $recipient]);
    }

    /** 当前用户可用钱包余额(无锁预判;扣款时 WalletLedger 会先作废到期额度再复核) */
    private function walletBalance(): float
    {
        return \Mtrip\Shared\Wallet\WalletLedger::spendable(UserContext::userId());
    }

    /** 阶梯退款:rules=[{hours_before,refund_rate}],按距入住剩余小时命中可满足的最优档 */
    private function stepRefundable(float $pay, array $rule, array $order): float
    {
        $rules = is_string($rule['rules']) ? (json_decode((string) $rule['rules'], true) ?: []) : (array) ($rule['rules'] ?? []);
        if ($rules === []) {
            return $pay;
        }
        $checkin = strtotime((string) $order['use_date'] . ' 14:00:00');
        $hoursUntil = $checkin !== false ? ($checkin - time()) / 3600 : 0;
        usort($rules, static fn ($a, $b) => (float) ($b['hours_before'] ?? 0) <=> (float) ($a['hours_before'] ?? 0));
        foreach ($rules as $tier) {
            if ($hoursUntil >= (float) ($tier['hours_before'] ?? 0)) {
                return round($pay * (float) ($tier['refund_rate'] ?? 0) / 100, 2);
            }
        }
        return 0.0; // 离入住太近,无满足档
    }

    /** 站点平台便民费率:sys_site_config.platform_fee_rate(百分比,如 5=5%),未配=0 */
    private function platformFeeRate(int $siteId): float
    {
        $value = Db::connection('system')->table('sys_site_config')
            ->where('site_id', $siteId)
            ->where('config_key', 'platform_fee_rate')
            ->whereNull('deleted_at')
            ->value('config_value');
        $rate = $value !== null ? (float) $value : 0.0;
        return $rate > 0 ? $rate / 100 : 0.0;
    }

    /**
     * 推荐返利发放(须在事务内调用):被推荐人首个已支付酒店订单达成时,
     * 按站点配置的奖励额给推荐人+新人钱包入账,并把绑定记录置已发放(reward_status=0→1 保证仅首单发放)。
     */
    /** 核销码(二维码展示):仅已支付/已核销订单 */
    public function verifyCode(): array
    {
        $order = $this->ownOrder($this->requireId('orderId'));
        if (! in_array((int) $order['order_status'], [1, 2], true)) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, '订单当前状态无核销码');
        }
        return Result::success([
            'orderNo' => $order['order_no'],
            'verifyCode' => $order['verify_code'],
            'orderStatus' => (int) $order['order_status'],
            'goodsName' => $order['goods_name'],
            'skuName' => $order['sku_name'],
            'quantity' => (int) $order['quantity'],
            'useDate' => $order['use_date'],
        ]);
    }

    /** 酒店强制使用物业/房型主键，门票使用商品/票种主键。 */
    private function resolveCreateTarget(int $siteId): array
    {
        $propertyId = $this->intInput('propertyId');
        $roomTypeId = $this->intInput('roomTypeId');
        if (($propertyId > 0) !== ($roomTypeId > 0)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, '酒店预订必须同时提供 propertyId 和 roomTypeId');
        }
        if ($propertyId > 0) {
            return $this->hotelTarget($siteId, $propertyId, $roomTypeId);
        }

        $goodsId = $this->requireId('goodsId');
        $skuId = $this->requireId('skuId');
        $goods = Db::table('goods_info')->where('id', $goodsId)->where('site_id', $siteId)
            ->where('status', 3)->whereNull('deleted_at')->first();
        if (! $goods) {
            throw new BusinessException(ErrorCode::NOT_FOUND, '商品不存在或已下架');
        }
        $goods = (array) $goods;
        if ((int) $goods['goods_type'] !== 2) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, '该商品类型不支持下单');
        }
        $sku = Db::table('ticket_type')->where('id', $skuId)->where('goods_id', $goodsId)
            ->where('status', 1)->whereNull('deleted_at')->first();
        if (! $sku) {
            throw new BusinessException(ErrorCode::NOT_FOUND, '票种不存在或已停售');
        }
        return [
            'orderType' => 2, 'propertyId' => 0, 'roomTypeId' => 0,
            'goodsId' => $goodsId, 'skuId' => $skuId, 'sku' => (array) $sku,
            'merchantId' => (int) $goods['merchant_id'], 'supplierId' => (int) $goods['supplier_id'],
            'name' => (string) $goods['goods_name'], 'image' => (string) $goods['cover_image'], 'owner' => $goods,
        ];
    }

    private function hotelTarget(int $siteId, int $propertyId, int $roomTypeId): array
    {
        $property = Db::table('merchant_store')->where('id', $propertyId)->where('site_id', $siteId)
            ->where('business_type', 'hotel')->where('status', 1)->where('kyc_status', 1)
            ->where('content_status', 2)->where('publish_status', 1)->where('operating_status', 1)
            ->whereNull('deleted_at')->first();
        if (! $property) {
            throw new BusinessException(ErrorCode::NOT_FOUND, '酒店物业不存在或暂不可预订');
        }
        $room = Db::table('hotel_room_type')->where('id', $roomTypeId)->where('property_id', $propertyId)
            ->where('status', 1)->where('publish_status', 2)->whereNull('deleted_at')->first();
        if (! $room) {
            throw new BusinessException(ErrorCode::NOT_FOUND, '房型不存在或已停售');
        }
        $images = is_string($property->images ?? null)
            ? (json_decode((string) $property->images, true) ?: [])
            : (array) ($property->images ?? []);
        return [
            'orderType' => 1, 'propertyId' => $propertyId, 'roomTypeId' => $roomTypeId,
            'goodsId' => 0, 'skuId' => 0, 'sku' => (array) $room,
            'merchantId' => (int) $property->merchant_id, 'supplierId' => 0,
            'name' => (string) $property->store_name,
            'image' => is_string($images[0] ?? null) ? $images[0] : '', 'owner' => (array) $property,
        ];
    }

    /** 取本人订单,不存在抛404 */
    private function ownOrder(int $orderId): array
    {
        $order = Db::table('order_main')
            ->where('id', $orderId)
            ->where('user_id', UserContext::userId())
            ->whereNull('deleted_at')
            ->first();
        if (! $order) {
            throw new BusinessException(ErrorCode::NOT_FOUND, '订单不存在');
        }
        return (array) $order;
    }

    /** 事务内行锁取本人订单 */
    private function lockOwnOrder(int $orderId): array
    {
        $order = Db::table('order_main')
            ->where('id', $orderId)
            ->where('user_id', UserContext::userId())
            ->whereNull('deleted_at')
            ->lockForUpdate()
            ->first();
        if (! $order) {
            throw new BusinessException(ErrorCode::NOT_FOUND, '订单不存在');
        }
        return (array) $order;
    }

    private function aesKey(): string
    {
        return (string) $this->config->get('mtrip.aes_key', '');
    }

    private function decryptPhone(string $ciphertext): string
    {
        if ($ciphertext === '') {
            return '';
        }
        try {
            return CryptoHelper::decrypt($ciphertext, $this->aesKey());
        } catch (\Throwable) {
            return '';
        }
    }

    /** 解密住客名单并对手机号/邮箱脱敏(整块 AES 存储) */
    private function decryptGuests(string $ciphertext): array
    {
        if ($ciphertext === '') {
            return [];
        }
        try {
            $json = CryptoHelper::decrypt($ciphertext, $this->aesKey());
        } catch (\Throwable) {
            return [];
        }
        $arr = json_decode($json, true);
        if (! is_array($arr)) {
            return [];
        }
        return array_map(static function ($g) {
            $g = (array) $g;
            return [
                'firstName' => (string) ($g['firstName'] ?? ''),
                'lastName' => (string) ($g['lastName'] ?? ''),
                'phone' => MaskHelper::mobile((string) ($g['phone'] ?? '')),
                'email' => MaskHelper::email((string) ($g['email'] ?? '')),
            ];
        }, $arr);
    }
}

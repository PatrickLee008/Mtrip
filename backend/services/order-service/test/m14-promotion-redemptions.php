<?php

declare(strict_types=1);

require __DIR__ . '/M12Bootstrap.php';

use App\Service\PricingService;
use Hyperf\DbConnection\Db;

$pricing = $container->get(PricingService::class);
$voucher = Db::table('marketing_voucher')->where('name', 'Limited voucher')->first();
$receipt = Db::table('marketing_coupon_receive')->where('voucher_id', $voucher->id)->first();
$grant = Db::table('marketing_welcome_reward_grant')->first();

foreach ([
    [$receipt->id, 'marketing_voucher', $voucher->id, 'redeemed'],
    [$grant->receive_id, 'marketing_welcome_reward', $grant->reward_id, 'usage_count'],
] as [$receiveId, $table, $id, $counter]) {
    $order = ['id' => 3900 + (int) $receiveId, 'coupon_id' => (int) $receiveId];
    Db::transaction(function () use ($pricing, $order) {
        $pricing->consumeCoupon($pricing->lockCouponForPay($order['coupon_id']), $order['id']);
    });
    check((int) Db::table($table)->where('id', $id)->value($counter) === 1, "$table tracks actual order redemption");
    rejects(40901, fn () => Db::transaction(fn () => $pricing->lockCouponForPay($order['coupon_id'])), "$table cannot redeem the same receipt twice");
    check(Db::transaction(fn () => $pricing->releaseCoupon($order)), "$table returns the receipt through the order refund path");
    check((int) Db::table($table)->where('id', $id)->value($counter) === 0, "$table reverses the redemption exactly once");
}

$campaignReceipt = Db::table('marketing_coupon_receive')->where('user_id', 1903)
    ->where('coupon_id', Db::table('marketing_coupon')->where('coupon_name', 'Priority 30')->value('id'))->first();
$ticket = (int) Db::table('goods_info')->where('goods_name', 'Participating ticket')->value('id');
$price = fn (bool $lock) => $pricing->resolveCoupon(991, 1903, (int) $campaignReceipt->id, 2, 0, 0, $ticket, 0, 1000, $lock);
$quote = $price(false);
$orderPrice = Db::transaction(fn () => $price(true));
check($quote === $orderPrice && $quote[1] === 200.0
    && json_decode($quote[2], true)['campaignPriority'] === 30,
    'quote and order pricing preserve the recommended receipt discount and priority after campaign edits');

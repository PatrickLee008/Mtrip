<?php

declare(strict_types=1);

require __DIR__ . '/M12Bootstrap.php';

use App\Controller\Admin\AccountEntryController;
use Hyperf\DbConnection\Db;
use Mtrip\Shared\Context\AdminContext;

AdminContext::set(['admin_id' => 1, 'site_id' => 991]);
$reports = $container->get(AccountEntryController::class);
$fixtures = [
    'completed' => [1, 4, 0, 18000.0, -5920.0],
    'not-completed' => [1, 3, 0, 8000.0, 4080.0],
    'no-show' => [1, 6, 0, 8000.0, 4080.0],
    'refunded' => [1, 4, 1000, 7000.0, 4080.0],
    'prepaid' => [0, 4, 0, 8000.0, 4080.0],
];
foreach ($fixtures as $name => [$payAtHotel, $status, $refund, $merchant, $platform]) {
    $order = (int) Db::table('order_main')->insertGetId([
        'site_id' => 991, 'order_no' => 'M14-' . $name, 'goods_name' => 'Hotel', 'sku_name' => 'Room',
        'contact_name' => '', 'contact_phone' => '', 'pay_at_hotel' => $payAtHotel, 'booking_status' => $status,
    ]);
    Db::table('finance_account_entry')->insert([
        'site_id' => 991, 'order_id' => $order, 'order_no' => 'M14-' . $name,
        'merchant_settlement' => 8000, 'platform_revenue' => 4080, 'mtrip_pays' => 9000, 'partner_pays' => 1000,
    ]);
    if ($refund > 0) {
        Db::table('order_refund')->insert([
            'site_id' => 991, 'order_id' => $order, 'order_no' => 'M14-' . $name,
            'refund_no' => 'M14-REFUND', 'status' => 3, 'refund_amount' => $refund, 'refund_hotel_deposit' => $refund,
        ]);
    }
}
setRequest([]);
$lines = array_column($reports->index()['data']['list'], null, 'order_no');
foreach ($fixtures as $name => [, , , $merchant, $platform]) {
    $line = $lines['M14-' . $name];
    check((float) $line['net_merchant_settlement'] === $merchant && (float) $line['net_platform_revenue'] === $platform,
        "$name report nets match reconciliation");
}
$summary = $reports->summary()['data'];
check((float) $summary['net_merchant_settlement'] === array_sum(array_column($fixtures, 3))
    && (float) $summary['net_platform_revenue'] === array_sum(array_column($fixtures, 4)), 'summary equals detail totals');

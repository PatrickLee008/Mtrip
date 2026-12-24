<?php

declare(strict_types=1);

require __DIR__ . '/../app/Service/Booking/PayAtHotelRefundBreakdown.php';

use App\Service\Booking\PayAtHotelRefundBreakdown;

$order = [
    'pay_at_hotel' => 1,
    'addon_amount' => 5000,
    'hotel_commission' => 20000,
    'hotel_deposit' => 40000,
    'hotel_transaction_fee' => 1000,
    'no_show_fee' => 20000,
];
$refunded = [];
foreach ([3000, 10000, 15000, 38000] as $amount) {
    $parts = PayAtHotelRefundBreakdown::of($order, $amount, $refunded);
    assert((int) round(array_sum($parts) * 100) === $amount * 100);
    foreach ($parts as $key => $value) {
        $refunded[$key] = round(($refunded[$key] ?? 0) + $value, 2);
    }
}
assert($refunded['refund_addon'] === 5000.0);
assert($refunded['refund_hotel_commission'] === 20000.0);
assert($refunded['refund_hotel_deposit'] === 40000.0);
assert($refunded['refund_transaction_fee'] === 1000.0);

$parts = PayAtHotelRefundBreakdown::nonRefundable();
assert(array_keys($parts) === ['refund_addon', 'refund_hotel_deposit', 'refund_hotel_commission', 'refund_transaction_fee']);
assert(array_sum($parts) === 0.0);

echo "Pay at hotel refund breakdown: OK\n";

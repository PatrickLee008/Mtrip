<?php

declare(strict_types=1);

use Mtrip\Shared\Support\LongStayOffer;

MiniTest::add('Long Stay promotion uses site-qualified hotels and published rooms only', static function (): void {
    $rooms = [11 => [101], 12 => [201, 202]];
    $base = ['property_id' => 11, 'min_nights' => 7, 'max_nights' => 13, 'discount_rate' => '4.50'];
    $tiers = [
        ['property_id' => 13, 'discount_rate' => 99] + $base,
        ['room_type_ids' => '[999]', 'discount_rate' => 90] + $base,
        ['min_nights' => 60, 'max_nights' => 59] + $base,
        ['min_nights' => 1, 'max_nights' => 6] + $base,
        ['discount_rate' => 0] + $base,
    ];
    MiniTest::assertSame([], LongStayOffer::promotion($tiers, $rooms, 7));
    $tiers[] = $base;
    $tiers[] = ['property_id' => 12, 'room_type_ids' => '[202]', 'discount_rate' => '8.25', 'max_nights' => 10] + $base;
    MiniTest::assertSame([['minNights' => 7, 'rate' => 8.25, 'active' => false]], LongStayOffer::promotion($tiers, $rooms, 6));
    MiniTest::assertSame([['minNights' => 7, 'rate' => 8.25, 'active' => true]], LongStayOffer::promotion($tiers, $rooms, 7));
    MiniTest::assertSame([['minNights' => 7, 'rate' => 4.5, 'active' => true]], LongStayOffer::promotion($tiers, $rooms, 11));
    MiniTest::assertSame(4.5, LongStayOffer::discount(LongStayOffer::tier([$base], 11, 7, 101), 100.0));
});

MiniTest::add('Long Stay promotion highlights only the highest matching threshold, including custom ranges', static function (): void {
    $rooms = [11 => [101], 12 => [201]];
    $tiers = [
        ['property_id' => 11, 'min_nights' => 60, 'max_nights' => 90, 'discount_rate' => 30],
        ['property_id' => 12, 'min_nights' => 14, 'max_nights' => 30, 'discount_rate' => 15],
        ['property_id' => 11, 'min_nights' => 2, 'max_nights' => 28, 'discount_rate' => 5],
        ['property_id' => 12, 'min_nights' => 10, 'max_nights' => 13, 'discount_rate' => 8],
    ];
    foreach ([6 => [], 7 => [7], 10 => [10], 14 => [14], 30 => [14], 31 => [], 60 => [60], 90 => [60], 91 => []] as $nights => $expected) {
        $rows = LongStayOffer::promotion($tiers, $rooms, $nights);
        MiniTest::assertSame([7, 10, 14, 60], array_column($rows, 'minNights'));
        MiniTest::assertSame($expected, array_column(array_filter($rows, static fn ($row) => $row['active']), 'minNights'));
    }
    MiniTest::assertSame(5.0, LongStayOffer::discount(LongStayOffer::tier($tiers, 11, 2, 101), 100.0));
});

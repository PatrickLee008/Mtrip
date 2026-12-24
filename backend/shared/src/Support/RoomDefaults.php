<?php

declare(strict_types=1);

namespace Mtrip\Shared\Support;

/** Explicit daily prices take precedence over calculated room defaults. */
final class RoomDefaults
{
    public const DEFAULT_SOURCE = 'room_default';

    /** 入住日计价，退房日不计。每间未折扣金额，合计不从已四舍五入的均价反推。 */
    public static function stayPrices(array $room, array $dailyStock, string $checkIn, int $nights, bool $citizen, bool $breakdown): array
    {
        if ($nights < 1) return [];
        $day = new \DateTimeImmutable($checkIn);
        $total = 0.0;
        $rates = [];
        for ($i = 0; $i < $nights; ++$i) {
            $date = $day->format('Y-m-d');
            $price = self::nightlyPrice($room, $date, $citizen, $dailyStock[$date] ?? null);
            $total += $price;
            if ($breakdown) $rates[] = ['date' => $date, 'price' => $price];
            $day = $day->modify('+1 day');
        }
        $result = ['stay_nightly_price' => round($total / $nights, 2)];
        if ($breakdown) {
            $result['stay_total_price'] = round($total, 2);
            $result['stay_rates'] = $rates;
        }
        return $result;
    }

    /** 保留整笔最低报价，同价时沿用查询按房型 ID 排序后的第一条。 */
    public static function lowerRate(?array $current, float $price, string $currency): array
    {
        if ($current !== null && $current['price'] <= $price) return $current;
        return ['price' => $price, 'currency' => $currency];
    }

    public static function nightlyPrice(array $room, string $date, bool $citizen, ?array $stock = null): float
    {
        if (($stock['source'] ?? '') === self::DEFAULT_SOURCE) $stock = null;
        $citizenPrice = (float) ($stock === null ? ($room['base_price_citizen'] ?? 0) : ($stock['price_citizen'] ?? 0));
        if ($citizen && $citizenPrice > 0) return $citizenPrice;
        return $stock === null ? self::price($room, $date) : (float) $stock['price'];
    }

    public static function price(array $room, string $date): float
    {
        $weekend = in_array((int) date('N', strtotime($date)), $room['weekend_days'] ?? [], true);
        return $weekend && (float) ($room['weekend_price'] ?? 0) > 0
            ? (float) $room['weekend_price'] : (float) $room['base_price'];
    }

    /**
     * 无日库存记录时的默认可售配额(文档 13/20:launch_stock 优先,未设置则回退物理房量 base_stock)
     *
     * 必须用 `> 0` 判断而不是 `??`:merchant-web 新建房型时 launch_stock 初值就是 0,
     * 而 `0 ?? base_stock` 得到的是 0(null 合并只在键为 null/缺失时回退),
     * 会让"填了客房总数、没填默认可售配额"的房型所有日期都判定库存不足(409)。
     * 0 / null / 键缺失一律视为"未设置";真要不卖请用停售(status=2)或单日 is_closed。
     */
    public static function stock(array $room): int
    {
        $launch = (int) ($room['launch_stock'] ?? 0);
        return max(0, $launch > 0 ? $launch : (int) ($room['base_stock'] ?? 0));
    }
}

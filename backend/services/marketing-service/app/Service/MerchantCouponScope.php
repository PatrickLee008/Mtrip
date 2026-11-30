<?php

declare(strict_types=1);

namespace App\Service;

use Hyperf\DbConnection\Db;

final class MerchantCouponScope
{
    public static function restrict(array $coupon, array $merchants, int $site): ?array
    {
        $scope = (int) ($coupon['goods_scope'] ?? 0);
        $properties = $scope === 2 ? [] : Db::table('merchant_store')->where('site_id', $site)
            ->whereIn('merchant_id', $merchants)->where('business_type', 'hotel')->whereNull('deleted_at')->pluck('id')->all();
        $goods = $scope === 1 ? [] : Db::table('goods_info')->where('site_id', $site)
            ->whereIn('merchant_id', $merchants)->where('goods_type', 2)->whereNull('deleted_at')->pluck('id')->all();
        if ($scope === 3) {
            $properties = array_values(array_intersect($properties, self::ids($coupon['property_ids'] ?? null)));
            $goods = array_values(array_intersect($goods, self::ids($coupon['goods_ids'] ?? null)));
        }
        if ($properties === [] && $goods === []) {
            return null;
        }
        $coupon['goods_scope'] = 3;
        $coupon['property_ids'] = json_encode(array_map('intval', $properties));
        $coupon['goods_ids'] = json_encode(array_map('intval', $goods));
        return $coupon;
    }

    private static function ids(array|string|null $value): array
    {
        return is_array($value) ? $value : (json_decode($value ?? '[]', true) ?: []);
    }
}

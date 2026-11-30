<?php

declare(strict_types=1);

namespace App\Service;

use Hyperf\DbConnection\Db;

final class VoucherEligibility
{
    public static function apply(array $coupon, int $userId, bool $lock = false): ?array
    {
        $query = Db::table('marketing_voucher')->where('coupon_id', $coupon['id']);
        $voucher = ($lock ? $query->lockForUpdate() : $query)->first();
        if (! $voucher) {
            return $coupon;
        }
        $day = gmdate('Y-m-d');
        if ($voucher->deleted_at !== null || ! in_array((int) $voucher->status, [1, 4], true)
            || ((int) $voucher->status === 4 && ! $voucher->start_date)
            || ($voucher->start_date && $voucher->start_date > $day) || ($voucher->end_date && $voucher->end_date < $day)
            || ((int) $voucher->quantity > 0 && $voucher->claimed >= $voucher->quantity)
            || ((int) $voucher->total_redemption_limit > 0 && $voucher->redeemed >= $voucher->total_redemption_limit)) {
            return null;
        }
        if ($voucher->member_level_ids !== null) {
            $level = (int) Db::table('user_info')->where('id', $userId)->where('site_id', $voucher->site_id)
                ->whereNull('deleted_at')->value('member_level_id');
            if (! in_array($level, self::ids($voucher->member_level_ids), true)) {
                return null;
            }
        }
        if ((int) $voucher->per_user_limit > 0 && Db::table('marketing_coupon_receive')
            ->where('voucher_id', $voucher->id)->where('user_id', $userId)->whereNull('deleted_at')->count() >= $voucher->per_user_limit) {
            return null;
        }
        if ($voucher->merchant_scope === 'selected') {
            $coupon = MerchantCouponScope::restrict($coupon, self::ids($voucher->merchant_ids), (int) $voucher->site_id);
            if ($coupon === null) {
                return null;
            }
        }
        $coupon['voucher_id'] = (int) $voucher->id;
        $coupon['voucher_redemption_limit'] = (int) $voucher->total_redemption_limit;
        $coupon['voucher_end'] = $voucher->end_date;
        $coupon['min_amount'] = max((float) $coupon['min_amount'], (float) $voucher->min_spend);
        return $coupon;
    }

    private static function ids(?string $value): array
    {
        return array_map('intval', json_decode($value ?? '[]', true) ?: []);
    }
}

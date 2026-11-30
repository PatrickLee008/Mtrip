<?php

declare(strict_types=1);

namespace Mtrip\Shared\Support;

use Hyperf\DbConnection\Db;

final class WelcomeReward
{
    public static function onRegistration(int $siteId, int $userId): void
    {
        self::grant($siteId, $userId, ['new_user', 'registration']);
    }

    public static function onCompletedBooking(array $order): void
    {
        $hotel = (int) $order['order_type'] === 1;
        if ($hotel ? (int) $order['booking_status'] !== 4 : ! in_array((int) $order['order_status'], [2, 3], true)) {
            return;
        }
        $site = (int) $order['site_id'];
        $user = (int) $order['user_id'];
        $id = (int) $order['id'];
        if ($user <= 0 || self::rewards($site, ['first_booking'])->doesntExist()) {
            return;
        }
        Db::transaction(static function () use ($order, $site, $user, $id) {
            if (Db::table('marketing_welcome_first_booking')->insertOrIgnore(['site_id' => $site, 'user_id' => $user, 'order_id' => $id]) !== 1) {
                return;
            }
            $prior = Db::table('order_main')->where('site_id', $site)->where('user_id', $user)->where('id', '<>', $id)
                ->whereNull('deleted_at')->where(static function ($q) {
                    $q->where('booking_status', 4)->orWhere(static fn ($q) => $q->where('order_type', '<>', 1)->whereIn('order_status', [2, 3]));
                })->exists();
            if (! $prior) {
                self::grant($site, $user, ['first_booking'], $id, (float) $order['pay_amount'] + (float) ($order['hotel_balance'] ?? 0));
            }
        });
    }

    private static function rewards(int $siteId, array $types): \Hyperf\Database\Query\Builder
    {
        return Db::table('marketing_welcome_reward')->where('site_id', $siteId)->whereIn('reward_type', $types)
            ->where('status', 1)->whereNull('deleted_at')->whereNotNull('coupon_id');
    }

    private static function grant(int $site, int $user, array $types, int $orderId = 0, float $spend = 0): void
    {
        $rewards = self::rewards($site, $types)->orderBy('coupon_id')->get(['id', 'coupon_id']);
        foreach ($rewards as $item) {
            Db::transaction(static function () use ($item, $site, $user, $types, $orderId, $spend) {
                $coupon = Db::table('marketing_coupon')->where('id', $item->coupon_id)->where('site_id', $site)
                    ->where('status', 1)->whereNull('deleted_at')->lockForUpdate()->first();
                $reward = self::rewards($site, $types)->where('id', $item->id)->lockForUpdate()->first();
                if (! $coupon || ! $reward || (int) $reward->coupon_id !== (int) $coupon->id
                    || ($orderId > 0 && $spend < (float) $reward->min_spend)
                    || ((int) $coupon->total_count > 0 && $coupon->received_count >= $coupon->total_count)) {
                    return;
                }
                $grants = Db::table('marketing_welcome_reward_grant')->where('reward_id', $reward->id);
                if (((int) $reward->usage_limit > 0 && (clone $grants)->count() >= $reward->usage_limit)
                    || $grants->where('user_id', $user)->exists()) {
                    return;
                }
                $now = gmdate('Y-m-d H:i:s');
                $until = gmdate('Y-m-d H:i:s', strtotime('+' . max(1, (int) $reward->validity_days) . ' days'));
                if ((int) $coupon->valid_type === 1) {
                    if (($coupon->valid_start && $coupon->valid_start > $now) || ($coupon->valid_end && $coupon->valid_end < $now)) {
                        return;
                    }
                    if ($coupon->valid_end) $until = min($until, $coupon->valid_end);
                }
                $version = CouponVersion::ensure((array) $coupon);
                $rules = (array) $coupon;
                if ($orderId === 0) {
                    $rules['min_amount'] = max((float) $coupon->min_amount, (float) $reward->min_spend);
                }
                $receipt = (int) Db::table('marketing_coupon_receive')->insertGetId([
                    'site_id' => $site, 'user_id' => $user, 'coupon_id' => $coupon->id, 'coupon_version_id' => $version,
                    'coupon_code' => 'WR' . strtoupper(bin2hex(random_bytes(9))), 'rules_snapshot' => json_encode($rules, JSON_THROW_ON_ERROR),
                    'valid_start' => $now, 'valid_end' => $until, 'status' => 0,
                ]);
                Db::table('marketing_welcome_reward_grant')->insert([
                    'site_id' => $site, 'reward_id' => $reward->id, 'user_id' => $user, 'receive_id' => $receipt, 'order_id' => $orderId,
                    'terms' => json_encode($reward, JSON_THROW_ON_ERROR),
                ]);
                Db::table('marketing_coupon')->where('id', $coupon->id)->increment('received_count');
                if ($orderId > 0) {
                    Db::table('marketing_welcome_reward')->where('id', $reward->id)->increment('new_users_converted');
                }
            });
        }
    }
}

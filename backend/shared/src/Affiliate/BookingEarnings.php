<?php

declare(strict_types=1);

namespace Mtrip\Shared\Affiliate;

use Hyperf\DbConnection\Db;

/** Called inside the booking lifecycle transaction, after locking the order. */
final class BookingEarnings
{
    public static function rule(int $site, string $type, ?string $at = null): ?object
    {
        return Db::table('consumer_affiliate_rule')->where('site_id', $site)->where('affiliate_type', $type)
            ->where('effective_at', '<=', $at ?? gmdate('Y-m-d H:i:s'))->orderByDesc('effective_at')->orderByDesc('id')->first();
    }

    public static function promoOwner(int $site, int $user, int $receive): int
    {
        return (int) Db::table('marketing_promo_code_redeem as r')->join('consumer_affiliate_promo as p', 'p.promo_code_id', '=', 'r.promo_code_id')
            ->whereColumn('p.site_id', 'r.site_id')->where('r.site_id', $site)->where('r.user_id', $user)
            ->where('r.receive_id', $receive)->value('p.affiliate_id');
    }

    public static function checkIn(array $order): void
    {
        $site = (int) $order['site_id'];
        $user = (int) $order['user_id'];
        $profiles = Db::table('consumer_affiliate_profile')->where('site_id', $site);
        $coupon = json_decode((string) ($order['coupon_snapshot'] ?? ''), true);
        $promo = (int) ($coupon['consumerAffiliateId'] ?? 0);
        $agent = $promo ? (clone $profiles)->where('id', $promo)->whereIn('status', [1,2])->first()
            : (clone $profiles)->where('user_id', $user)->where('affiliate_type', 'agent')->where('status', 1)->first();
        $ref = Db::table('user_referral')->where('site_id', $site)->where('invitee_user_id', $user)
            ->whereNotNull('consumer_affiliate_id')->lockForUpdate()->first();
        $effective = $order['created_at'] ?? null;
        $bookingRule = $agent ? self::rule($site, $agent->affiliate_type, $effective) : null;
        $booked = $agent && $bookingRule && self::record($order, $agent, $bookingRule, 'booking', $promo ? 'promo' : 'agent');
        $campaign = (int) ($coupon['campaignId'] ?? 0);
        $stack = $booked && $campaign && $bookingRule->allow_stack && Db::table('consumer_affiliate_stack_campaign')
            ->where('rule_id', $bookingRule->id)->where('campaign_id', $campaign)->exists();
        if ($ref && ! $ref->reward_status && (! $booked || $stack)) {
            $owner = (clone $profiles)->where('id', $ref->consumer_affiliate_id)->whereIn('status', [1,2])->first();
            $rule = $owner ? self::rule($site, $owner->affiliate_type, $effective) : null;
            if ($rule) {
                self::record($order, $owner, $rule, 'referral', 'registration');
            }
        }
    }

    private static function record(array $order, object $owner, object $rule, string $kind, string $source): bool
    {
        $owner = Db::table('consumer_affiliate_profile')->where('id', $owner->id)->lockForUpdate()->first();
        if ($owner->status == 3 || ($source === 'agent' && $owner->status != 1)) return false;
        $mode = $rule->{$kind . '_mode'};
        $rate = (float) $rule->{$kind . '_value'};
        $base = (float) $order['platform_commission'];
        $original = $mode === 'fixed' ? $rate : round($base * $rate / 100, 2);
        if ($original <= 0) return false;
        $amount = self::eligibleAmount($mode, $rate, $base, self::remainingFraction($order));
        if ($amount <= 0) return false;
        Db::table('consumer_affiliate_earning')->insert([
            'site_id' => $order['site_id'], 'affiliate_id' => $owner->id, 'order_id' => $order['id'],
            'order_no' => $order['order_no'], 'kind' => $kind, 'source' => $source, 'rule_id' => $rule->id,
            'mode' => $mode, 'rate' => $rate, 'base' => $base, 'original' => $original, 'amount' => $amount,
            'freeze_days' => $rule->freeze_days, 'held' => (int) ($owner->status != 1), 'created_at' => gmdate('Y-m-d H:i:s'),
        ]);
        return true;
    }

    public static function checkOut(array $order): void
    {
        $query = Db::table('consumer_affiliate_earning')->where('order_id', $order['id']);
        $referral = (clone $query)->where('kind', 'referral')->first();
        if ($referral) {
            $ref = Db::table('user_referral')->where('site_id', $order['site_id'])->where('invitee_user_id', $order['user_id'])
                ->where('consumer_affiliate_id', $referral->affiliate_id)->lockForUpdate()->first();
            if ($ref && ! $ref->reward_status && $referral->amount > 0) {
                (clone $query)->where('id', $referral->id)->update(['invitee_id' => $order['user_id']]);
                Db::table('user_referral')->where('id', $ref->id)->update(['reward_status' => 1, 'reward_order_id' => $order['id'],
                    'reward_amount' => $referral->amount, 'reward_time' => gmdate('Y-m-d H:i:s')]);
            } else {
                (clone $query)->where('id', $referral->id)->update(['rejected' => 1, 'amount' => 0]);
            }
        }
        $query->whereNull('ready_at')->update(['ready_at' => Db::raw('DATE_ADD(UTC_TIMESTAMP(), INTERVAL freeze_days DAY)')]);
    }

    private static function eligibleAmount(string $mode, float $rate, float $base, float $fraction): float
    {
        return $mode === 'fixed' ? round($rate * $fraction, 2) : round(round($base * $fraction, 2) * $rate / 100, 2);
    }

    private static function remainingFraction(array $order): float
    {
        $refunds = Db::table('order_refund')->where('site_id', $order['site_id'])->where('order_id', $order['id'])
            ->where('late_pay', 0)->where('status', 3)->whereNull('deleted_at');
        $atHotel = ! empty($order['pay_at_hotel']) && $order['platform_commission'] > 0;
        $base = (float) ($atHotel ? $order['platform_commission'] : $order['pay_amount']);
        $returned = (float) $refunds->sum($atHotel ? 'refund_hotel_commission' : 'refund_amount');
        return $base > 0 ? max(0, 1 - $returned / $base) : ($returned > 0 ? 0 : 1);
    }

    public static function refund(array $order, string $reference, bool $full): void
    {
        $rows = Db::table('consumer_affiliate_earning')->where('order_id', $order['id'])->orderBy('affiliate_id')->get();
        $fraction = $full ? 0 : self::remainingFraction($order);
        InfluencerPayout::refund($order, $reference, $fraction);
        foreach ($rows as $row) {
            ConsumerPayout::lockProfile((int) $row->site_id, (int) $row->affiliate_id);
            $next = self::eligibleAmount($row->mode, (float) $row->rate, (float) $row->base, $fraction);
            if ($next >= (float) $row->amount) continue;
            Db::table('consumer_affiliate_earning')->where('id', $row->id)->update(['amount' => $next]);
            ConsumerPayout::audit((int) $row->site_id, 'earning', (int) $row->id, 'refund', "$reference: {$row->amount} -> $next", 0);
            ConsumerPayout::reconcileRefund($row, $next, $reference);
        }
    }
}

<?php

declare(strict_types=1);

namespace Mtrip\Shared\Affiliate;

use Hyperf\DbConnection\Db;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Exception\BusinessException;

/** The original influencer ledger uses integer amounts, separate from agent and merchant accounts. */
final class InfluencerPayout
{
    public static function lock(int $site, int $id): object
    {
        return Db::table('affiliate_partner')->where('site_id', $site)->where('id', $id)
            ->whereNull('deleted_at')->lockForUpdate()->first() ?? throw new BusinessException(ErrorCode::NOT_FOUND);
    }

    public static function rule(object $partner): ?object
    {
        return Db::table('affiliate_tier_assignment as a')->join('affiliate_payout_tier as r', function ($join) {
            $join->on('r.site_id', '=', 'a.site_id')->on('r.tier', '=', 'a.tier');
        })->where('a.partner_id', $partner->id)->where('a.site_id', $partner->site_id)
            ->orderByDesc('r.id')->first(['r.*']);
    }

    /** Pending and approved requests reserve funds without moving cash. Failed and rejected requests release them. */
    public static function balances(object $partner, ?object $rule): array
    {
        $scope = ['partner_id' => $partner->id, 'site_id' => $partner->site_id];
        $reserved = (int) Db::table('affiliate_withdraw')->where($scope)->whereIn('status', [1, 2])->sum('amount');
        $offset = (int) Db::table('affiliate_refund_recovery')->where($scope)->whereIn('status', ['pending','approved'])->sum('amount');
        // Recovery already blocks its own amount. Freeze only the remainder of that commission.
        $frozen = 0;
        if ($rule && $rule->freeze_days > 0) {
            $frozen = (int) Db::table('affiliate_commission_log')->where($scope)->where('status', 2)->where('amount', '>', 0)
                ->whereRaw('DATE_ADD(updated_at, INTERVAL ? DAY) > NOW()', [$rule->freeze_days])
                ->selectRaw("SUM(GREATEST(0, amount - COALESCE((SELECT SUM(r.amount) FROM affiliate_refund_recovery r
                    WHERE r.commission_id = affiliate_commission_log.id AND r.status IN ('pending','approved')), 0))) AS frozen")
                ->first()->frozen;
        }
        $free = (int) $partner->withdrawable - $reserved - $frozen - $offset;
        return ['reserved' => $reserved, 'frozen' => $frozen, 'offset' => $offset, 'free' => $free,
            'available' => $rule && (int) $partner->status === 1 ? max(0, $free) : 0];
    }

    private static function check(object $partner, ?object $rule, int $amount, int $additional): void
    {
        if ((int) $partner->status !== 1 || ! $rule || $amount < $rule->minimum || $amount > $rule->maximum
            || self::balances($partner, $rule)['free'] < $additional) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Check active status, tier, limits and released balance');
        }
    }

    /** Finance records the external application reference, unique within the site. */
    public static function request(int $site, int $id, int $amount, string $reference, int $actor): int
    {
        return Db::transaction(static function () use ($site, $id, $amount, $reference, $actor) {
            $partner = self::lock($site, $id);
            $rule = self::rule($partner);
            self::check($partner, $rule, $amount, $amount);
            $request = (int) Db::table('affiliate_withdraw')->insertGetId([
                'site_id' => $site, 'partner_id' => $id, 'amount' => $amount, 'status' => 1, 'remark' => $reference,
            ]);
            self::event($partner, $request, $amount, $rule, 'request', $reference, '', $actor);
            return $request;
        });
    }

    public static function decide(int $site, int $id, int $request, string $action, string $ref, string $reason, int $actor): void
    {
        Db::transaction(static function () use ($site, $id, $request, $action, $ref, $reason, $actor) {
            $partner = self::lock($site, $id);
            $query = Db::table('affiliate_withdraw')->where('id', $request)->where('partner_id', $id)->where('site_id', $site);
            $row = (clone $query)->lockForUpdate()->first() ?? throw new BusinessException(ErrorCode::NOT_FOUND);
            $allowed = [1 => ['approve' => 2, 'reject' => 4], 2 => ['paid' => 3, 'failed' => 5]];
            $next = $allowed[$row->status][$action] ?? null;
            if (! $next || ($next === 3 && $ref === '') || ($next >= 4 && $reason === '') || $row->amount <= 0) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Invalid payout decision, reason or reference');
            }
            $rule = self::rule($partner);
            $update = ['status' => $next, 'operator_id' => $actor];
            if ($next === 2 || $next === 3) {
                self::check($partner, $rule, (int) $row->amount, 0);
            }
            if ($next === 3) {
                Db::table('affiliate_partner')->where('id', $id)->decrement('withdrawable', (int) $row->amount);
                $update['paid_at'] = gmdate('Y-m-d H:i:s');
            }
            $query->update($update);
            self::event($partner, $request, (int) $row->amount, $rule, $action, $ref, $reason, $actor);
        });
    }

    private static function event(object $partner, int $request, int $amount, ?object $rule, string $action, string $ref, string $reason, int $actor): void
    {
        $events = Db::table('affiliate_payout_event')->where('site_id', $partner->site_id)->where('action', $action);
        if ($ref !== '' && $events->where('reference', $ref)->exists()) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Duplicate payout reference');
        }
        Db::table('affiliate_payout_event')->insert(['site_id' => $partner->site_id, 'partner_id' => $partner->id,
            'withdrawal_id' => $request, 'rule_id' => $rule?->id, 'action' => $action, 'amount' => $amount,
            'reference' => $ref === '' ? null : $ref, 'reason' => $reason, 'operator_id' => $actor]);
    }

    /** As with agent earnings, use the cumulative refunded fraction. Finance reviews offsets before final recovery. */
    public static function refund(array $order, string $reference, float $remaining): void
    {
        $rows = Db::table('affiliate_commission_log')->where('site_id', $order['site_id'])->where('order_id', $order['id'])
            ->where('status', 2)->where('amount', '>', 0)->orderBy('partner_id')->get();
        foreach ($rows as $row) {
            Db::table('affiliate_partner')->where('site_id', $row->site_id)->where('id', $row->partner_id)->lockForUpdate()->first();
            $prior = (int) Db::table('affiliate_refund_recovery')->where('commission_id', $row->id)->sum('amount');
            $delta = (int) $row->amount - (int) round($row->amount * $remaining) - $prior;
            if ($delta > 0) {
                Db::table('affiliate_refund_recovery')->insert(['site_id' => $row->site_id, 'partner_id' => $row->partner_id,
                    'order_id' => $order['id'], 'commission_id' => $row->id, 'refund_no' => $reference, 'amount' => $delta]);
            }
        }
    }
}

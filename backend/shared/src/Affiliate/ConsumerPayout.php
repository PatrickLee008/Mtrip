<?php

declare(strict_types=1);

namespace Mtrip\Shared\Affiliate;

use Hyperf\Database\Query\Builder;
use Hyperf\DbConnection\Db;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Exception\BusinessException;
use Mtrip\Shared\Wallet\WalletLedger;

final class ConsumerPayout
{
    public const HISTORY = ['id','amount','provider','number_suffix','status','reference','reason','eta','created_at','updated_at'];

    public static function lockProfile(int $site, int $id): object
    {
        return Db::table('consumer_affiliate_profile')->where('site_id', $site)->where('id', $id)->lockForUpdate()->first()
            ?? throw new BusinessException(ErrorCode::NOT_FOUND);
    }

    public static function audit(int $site, string $entity, int $id, string $action, string $reason, int $actor): void
    {
        Db::table('consumer_affiliate_finance_log')->insert(['site_id' => $site, 'entity' => $entity, 'entity_id' => $id,
            'action' => $action, 'reason' => $reason, 'operator_id' => $actor, 'created_at' => gmdate('Y-m-d H:i:s')]);
    }

    public static function earnings(?int $site, ?int $id): Builder
    {
        $allocated = Db::table('consumer_affiliate_allocation as a')
            ->join('consumer_affiliate_withdrawal as w', 'w.id', '=', 'a.withdrawal_id')
            ->when($site, fn ($q) => $q->where('w.site_id', $site))->when($id, fn ($q) => $q->where('w.affiliate_id', $id))
            ->whereIn('w.status', ['pending','approved','processing','paid'])
            ->groupBy('a.earning_id')->selectRaw("a.earning_id, SUM(a.amount) used, SUM(IF(w.status='paid',a.amount,0)) paid");
        return Db::table('consumer_affiliate_earning as e')->leftJoinSub($allocated, 'x', 'x.earning_id', '=', 'e.id')
            ->when($site, fn ($q) => $q->where('e.site_id', $site))->when($id, fn ($q) => $q->where('e.affiliate_id', $id))
            ->select('e.*')->selectRaw("GREATEST(0,e.amount-COALESCE(x.used,0)) free,
                CASE WHEN e.rejected THEN 'rejected' WHEN e.amount=0 THEN 'reversed'
                WHEN COALESCE(x.paid,0)>=e.amount THEN 'paid' WHEN e.held THEN 'held'
                WHEN e.ready_at IS NULL OR e.ready_at>UTC_TIMESTAMP() THEN 'pending'
                WHEN COALESCE(x.used,0)>=e.amount THEN 'reserved' ELSE 'available' END AS state");
    }

    public static function summary(object $profile): array
    {
        $site = (int) $profile->site_id;
        $id = (int) $profile->id;
        $totals = Db::query()->fromSub(self::earnings($site, $id), 'r')->selectRaw("
            COALESCE(SUM(IF(state='available',free,0)),0) available,
            COALESCE(SUM(IF(state='pending',free,0)),0) pending,
            COALESCE(SUM(IF(state='held',free,0)),0) held,
            COALESCE(SUM(IF(state IN ('available','paid','reserved'),amount,0)),0) totalEarned,
            COALESCE(SUM(IF(kind='referral',amount,0)),0) referral,
            COALESCE(SUM(IF(kind='booking',amount,0)),0) booking,
            COUNT(DISTINCT IF(ready_at IS NULL AND amount>0,order_id,NULL)) inProgress,
            COUNT(DISTINCT IF(ready_at IS NOT NULL AND amount>0,order_id,NULL)) completed")->first();
        $offset = Db::table('consumer_affiliate_adjustment')->where('affiliate_id', $id)->where('site_id', $site)
            ->where('status', 'approved')->sum('amount');
        $totals->available = max(0, round((float) $totals->available - (float) $offset, 2));
        $totals->withdrawn = Db::table('consumer_affiliate_withdrawal')->where('site_id', $site)->where('affiliate_id', $id)
            ->where('status', 'paid')->sum('amount');
        $rule = BookingEarnings::rule($site, $profile->affiliate_type);
        return ['totals' => $totals, 'rule' => $rule ? [
            'minimum' => $rule->minimum, 'maximum' => $rule->maximum, 'eta' => $rule->eta, 'freeze_days' => $rule->freeze_days,
        ] : null];
    }

    public static function submit(int $site, int $id, int $accountId, string $input, string $key): int
    {
        if (! preg_match('/^[a-zA-Z0-9_-]{12,80}$/D', $key) || ! preg_match('/^[0-9]{1,12}(?:\.[0-9]{1,2})?$/D', $input)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR);
        }
        return Db::transaction(function () use ($site, $id, $accountId, $input, $key) {
            $profile = self::lockProfile($site, $id);
            $amount = WalletLedger::cents($input);
            $old = Db::table('consumer_affiliate_withdrawal')->where('affiliate_id', $id)->where('request_key', $key)->first();
            if ($old) {
                if ((int) $old->account_id !== $accountId || WalletLedger::cents($old->amount) !== $amount) throw new BusinessException(ErrorCode::DATA_CONFLICT);
                return (int) $old->id;
            }
            $summary = self::summary($profile);
            $rule = $summary['rule'];
            if ($profile->status != 1 || ! $rule || $amount <= 0 || $amount < WalletLedger::cents($rule['minimum'])
                || $amount > WalletLedger::cents($rule['maximum']) || $amount > WalletLedger::cents($summary['totals']->available)) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Amount outside the available balance or withdrawal limits');
            }
            $account = PayoutAccounts::summary($site, $id)->where('a.id', $accountId)->where('a.status', 1)->where('p.enabled', 1)
                ->addSelect('a.holder_cipher','a.number_cipher')->lockForUpdate()->first();
            if (! $account) throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Select a verified payout account');
            $now = gmdate('Y-m-d H:i:s');
            $withdrawal = (int) Db::table('consumer_affiliate_withdrawal')->insertGetId([
                'site_id' => $site, 'affiliate_id' => $id, 'account_id' => $accountId, 'request_key' => $key,
                'provider' => $account->provider_name, 'number_suffix' => $account->number_suffix,
                'holder_cipher' => $account->holder_cipher, 'number_cipher' => $account->number_cipher,
                'eta' => $rule['eta'], 'amount' => WalletLedger::money($amount), 'status' => 'pending', 'created_at' => $now, 'updated_at' => $now,
            ]);
            $rows = Db::query()->fromSub(self::earnings($site, $id), 'r')->where('state', 'available')->orderBy('id')->get(['id','free']);
            foreach ($rows as $row) {
                $part = min($amount, WalletLedger::cents($row->free));
                Db::table('consumer_affiliate_allocation')->insert(['withdrawal_id' => $withdrawal, 'earning_id' => $row->id,
                    'amount' => WalletLedger::money($part)]);
                $amount -= $part;
                if ($amount === 0) break;
            }
            if ($amount !== 0) throw new BusinessException(ErrorCode::DATA_CONFLICT);
            self::audit($site, 'withdrawal', $withdrawal, 'submitted', '', 0);
            return $withdrawal;
        });
    }

    /** Release affected pending reservations. Approved transfers remain reserved until finance confirms the bank outcome. */
    public static function reconcileRefund(object $earning, float $next, string $reason): void
    {
        $rows = Db::table('consumer_affiliate_allocation as a')->join('consumer_affiliate_withdrawal as w','w.id','=','a.withdrawal_id')
            ->where('a.earning_id', $earning->id)->whereIn('w.status', ['pending','approved','processing','paid'])
            ->orderByDesc('w.id')->lockForUpdate()->get(['w.id','w.status','a.amount']);
        $used = WalletLedger::cents($rows->sum('amount'));
        $paid = 0;
        foreach ($rows as $row) {
            if ($row->status === 'paid') $paid += WalletLedger::cents($row->amount);
            if ($row->status === 'pending' && $used > WalletLedger::cents($next)) {
                Db::table('consumer_affiliate_withdrawal')->where('id', $row->id)->update(['status' => 'rejected',
                    'reason' => $reason, 'updated_at' => gmdate('Y-m-d H:i:s')]);
                self::audit((int) $earning->site_id, 'withdrawal', (int) $row->id, 'rejected', $reason, 0);
                $used -= WalletLedger::cents($row->amount);
            }
        }
        $logged = Db::table('consumer_affiliate_adjustment')->where('earning_id', $earning->id)->lockForUpdate()->get(['amount'])->sum('amount');
        $delta = $paid - WalletLedger::cents($next) - WalletLedger::cents($logged);
        if ($delta > 0) Db::table('consumer_affiliate_adjustment')->insert(['site_id' => $earning->site_id,
            'affiliate_id' => $earning->affiliate_id, 'earning_id' => $earning->id, 'order_id' => $earning->order_id,
            'amount' => WalletLedger::money($delta), 'reason' => $reason, 'status' => 'pending', 'created_at' => gmdate('Y-m-d H:i:s')]);
    }

    public static function assertReleased(object $row): void
    {
        $blocked = Db::table('consumer_affiliate_allocation as a')
            ->join('consumer_affiliate_earning as e', 'e.id', '=', 'a.earning_id')
            ->where('a.withdrawal_id', $row->id)
            ->whereRaw("(e.held = 1 OR e.rejected = 1 OR e.amount < (
                SELECT SUM(x.amount) FROM consumer_affiliate_allocation x
                JOIN consumer_affiliate_withdrawal w ON x.withdrawal_id = w.id
                WHERE x.earning_id = e.id AND w.status IN ('pending','approved','processing','paid')
            ))")->exists();
        if ($blocked) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Review held or reversed earnings before transfer');
        }
    }

    public static function assertTransferOperator(object $row, int $actor): void
    {
        $assigned = Db::table('consumer_affiliate_finance_log')->where('site_id', $row->site_id)->where('entity', 'withdrawal')
            ->where('entity_id', $row->id)->where('action', 'inspected')->orderBy('id')->value('operator_id');
        if ($assigned && (int) $assigned !== $actor) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Another finance operator is handling this transfer');
        }
    }

    public static function transition(object $request, string $next, string $reason, string $reference, int $actor): void
    {
        Db::transaction(function () use ($request, $next, $reason, $reference, $actor) {
            $site = (int) $request->site_id;
            $profile = self::lockProfile($site, (int) $request->affiliate_id);
            $query = Db::table('consumer_affiliate_withdrawal')->where('id', $request->id);
            $row = (clone $query)->lockForUpdate()->first();
            if ($row->status === $next && ($next !== 'paid' || $reference === $row->reference)) return;
            // Once inspected, an external transfer may have already settled. Reconcile any later refund below.
            if ($next === 'approved' || ($next === 'paid' && $row->status !== 'processing')) {
                self::assertReleased($row);
            }
            if (in_array($row->status, ['approved','processing'], true)) self::assertTransferOperator($row, $actor);
            $allowed = ['pending' => ['approved','rejected','cancelled'], 'approved' => ['paid','failed'], 'processing' => ['paid','failed']];
            if (! in_array($next, $allowed[$row->status] ?? [], true)
                || (in_array($next, ['approved', 'paid'], true) && $profile->status != 1) || ($next === 'paid' && $reference === '')
                || (in_array($next, ['rejected','failed'], true) && $reason === '') || mb_strlen($reason) > 500 || mb_strlen($reference) > 120) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Invalid transfer action, reference or reason');
            }
            $query->update(['status' => $next, 'reference' => $reference !== '' && in_array($next, ['paid','failed'], true) ? $reference : null,
                'reason' => $reason, 'updated_at' => gmdate('Y-m-d H:i:s')]);
            self::audit($site, 'withdrawal', (int) $row->id, $next, $reason ?: $reference, $actor);
            if ($next === 'paid') {
                $items = Db::table('consumer_affiliate_earning as e')->join('consumer_affiliate_allocation as a','a.earning_id','=','e.id')
                    ->where('a.withdrawal_id', $row->id)->get(['e.*']);
                foreach ($items as $item) self::reconcileRefund($item, (float) $item->amount, 'Transfer ' . $reference . ' confirmed after refund');
            }
        });
    }
}

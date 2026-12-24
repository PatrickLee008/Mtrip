<?php

declare(strict_types=1);

namespace App\Controller\Admin;

use App\Controller\AbstractController;
use Hyperf\DbConnection\Db;
use Mtrip\Shared\Affiliate\ConsumerPayout;
use Mtrip\Shared\Annotation\Permission;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Context\AdminContext;
use Mtrip\Shared\Exception\BusinessException;
use Mtrip\Shared\Support\Result;

class ConsumerAffiliateFinanceController extends AbstractController
{
    #[Permission('affiliate:wallet:list')]
    public function index(): array
    {
        $kind = $this->strInput('kind');
        $table = match ($kind) {
            'withdrawal', 'earning', 'adjustment', 'rule', 'promo', 'finance_log' => 'consumer_affiliate_' . $kind,
            default => throw new BusinessException(ErrorCode::PARAM_ERROR),
        };
        $rows = Db::table($table);
        $this->applySiteScope($rows);
        if ($kind === 'withdrawal') $rows->select(array_merge(ConsumerPayout::HISTORY, ['site_id','affiliate_id']));
        if ($kind === 'rule') $rows->leftJoin('consumer_affiliate_stack_campaign as sc', 'sc.rule_id', '=', 'consumer_affiliate_rule.id')
            ->select('consumer_affiliate_rule.*', 'sc.campaign_id');
        if ($kind === 'withdrawal') {
            if ($id = $this->intInput('affiliateId')) $rows->where('affiliate_id', $id);
            if ($status = $this->strInput('status')) $rows->where('status', $status);
            foreach (['start' => '>=', 'end' => '<='] as $key => $op) {
                if ($day = $this->strInput($key)) {
                    if (! preg_match('/^\d{4}-\d{2}-\d{2}$/D', $day)) throw new BusinessException(ErrorCode::PARAM_ERROR);
                    $rows->where('created_at', $op, $day . ($key === 'end' ? ' 23:59:59' : ' 00:00:00'));
                }
            }
        }
        if ($kind === 'earning' && $this->intInput('held')) $rows->where('held', 1);
        [$page, $size] = $this->pageParams();
        $total = (clone $rows)->count();
        return Result::page($rows->orderByDesc($kind === 'promo' ? 'promo_code_id' : 'id')->forPage($page, $size)->get()->all(), $total, $page, $size);
    }

    #[Permission('affiliate:wallet:list')]
    public function report(): array
    {
        $site = AdminContext::scopeSiteId($this->intInput('siteId'));
        $profiles = $this->applySiteScope(Db::table('consumer_affiliate_profile'))->selectRaw(
            'COUNT(*) affiliates, COALESCE(SUM(status=1),0) active, COALESCE(SUM(status=2),0) suspended')->first();
        $earnings = Db::query()->fromSub(ConsumerPayout::earnings($site, null), 'r');
        $amounts = (clone $earnings)->selectRaw("COUNT(DISTINCT IF(amount>0,order_id,NULL)) bookings,
            COALESCE(SUM(IF(kind='referral',amount,0)),0) registrationRewards, COALESCE(SUM(IF(kind='booking',amount,0)),0) bookingCommissions,
            COALESCE(SUM(IF(state='pending',free,0)),0) pending, COALESCE(SUM(IF(state='held',free,0)),0) held")->first();
        $gross = $earnings->groupBy('affiliate_id')->selectRaw("affiliate_id,SUM(IF(state='available',free,0)) available");
        $offsets = $this->applySiteScope(Db::table('consumer_affiliate_adjustment'))->where('status','approved')
            ->groupBy('affiliate_id')->selectRaw('affiliate_id,SUM(amount) deducted');
        $available = Db::query()->fromSub($gross, 'g')->leftJoinSub($offsets,'d','d.affiliate_id','=','g.affiliate_id')
            ->selectRaw('COALESCE(SUM(GREATEST(0,g.available-COALESCE(d.deducted,0))),0) available')->first();
        $transfers = $this->applySiteScope(Db::table('consumer_affiliate_withdrawal'))->selectRaw("COALESCE(SUM(IF(status='paid',amount,0)),0) paid,
            COALESCE(SUM(status='failed'),0) failedTransfers, COALESCE(SUM(IF(status IN ('pending','approved','processing'),amount,0)),0) reserved")->first();
        $registered = $this->applySiteScope(Db::table('user_referral'))->whereNotNull('consumer_affiliate_id')->count();
        return Result::success((array) $profiles + (array) $amounts + (array) $transfers + (array) $available + ['registrations' => $registered,
            'outstanding' => round($amounts->pending + $amounts->held + $available->available + $transfers->reserved, 2)]);
    }

    #[Permission('affiliate:program:save')]
    public function rule(): array
    {
        $site = $this->requireId('siteId');
        $this->assertSiteScope($site);
        $type = $this->requireStr('affiliateType');
        $at = $this->requireStr('effectiveAt');
        $date = \DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $at);
        $eta = $this->requireStr('eta');
        $min = $this->decimal('minimum');
        $max = $this->decimal('maximum');
        $days = filter_var($this->input('freezeDays'), FILTER_VALIDATE_INT);
        if (! in_array($type, ['agent','merchant'], true) || ! $date || $date->format('Y-m-d H:i:s') !== $at
            || $min <= 0 || $max < $min || mb_strlen($eta) > 120 || $days === false || $days < 0 || $days > 3650
            || ! Db::connection('system')->table('sys_site')->where('id', $site)->exists()) throw new BusinessException(ErrorCode::PARAM_ERROR);
        $row = [];
        foreach (['referral','booking'] as $kind) {
            $mode = $this->requireStr($kind . 'Mode');
            $value = $this->decimal($kind . 'Value');
            if (! in_array($mode, ['percent','fixed'], true) || ($mode === 'percent' && $value > 100)) throw new BusinessException(ErrorCode::PARAM_ERROR);
            $row[$kind . '_mode'] = $mode;
            $row[$kind . '_value'] = $value;
        }
        $campaign = $this->intInput('allowStack') === 1 ? $this->requireId('campaignId') : 0;
        if ($campaign && ! Db::table('marketing_campaign')->where('id', $campaign)->where('site_id', $site)->whereNull('deleted_at')->exists()) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Select a campaign in this site');
        }
        $fields = $row + ['site_id' => $site, 'affiliate_type' => $type,
            'effective_at' => $at, 'freeze_days' => $days, 'allow_stack' => (int) ($this->intInput('allowStack') === 1),
            'minimum' => $min, 'maximum' => $max, 'eta' => $eta, 'operator_id' => AdminContext::adminId()];
        $id = Db::transaction(function () use ($fields, $campaign) {
            $id = Db::table('consumer_affiliate_rule')->insertGetId($fields);
            if ($campaign) Db::table('consumer_affiliate_stack_campaign')->insert(['rule_id' => $id, 'campaign_id' => $campaign]);
            return $id;
        });
        return Result::success(['id' => $id]);
    }

    private function decimal(string $field): float
    {
        $value = $this->requireStr($field);
        if (! preg_match('/^\d{1,12}(?:\.\d{1,2})?$/D', $value)) throw new BusinessException(ErrorCode::PARAM_ERROR);
        return (float) $value;
    }

    #[Permission('affiliate:program:save')]
    public function promo(): array
    {
        $site = $this->requireId('siteId');
        $this->assertSiteScope($site);
        $promo = $this->requireId('promoCodeId');
        $id = $this->intInput('affiliateId');
        if (! Db::table('marketing_promo_code')->where('id', $promo)->where('site_id', $site)->exists()
            || ($id && ! Db::table('consumer_affiliate_profile')->where('site_id', $site)->where('id', $id)->where('status', 1)->exists())) {
            throw new BusinessException(ErrorCode::NOT_FOUND);
        }
        $keys = ['site_id' => $site, 'promo_code_id' => $promo];
        if ($id) Db::table('consumer_affiliate_promo')->updateOrInsert($keys, ['affiliate_id' => $id]);
        else Db::table('consumer_affiliate_promo')->where($keys)->delete();
        return Result::success();
    }

    #[Permission('affiliate:withdraw:pay')]
    public function inspect(): array
    {
        $row = $this->scoped('withdrawal');
        if (! in_array($row->status, ['approved','processing'], true)) throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Approve the request before inspecting the transfer destination');
        Db::transaction(function () use ($row) {
            $profile = ConsumerPayout::lockProfile((int) $row->site_id, (int) $row->affiliate_id);
            if ((int) $profile->status !== 1) throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Payouts suspended');
            $current = Db::table('consumer_affiliate_withdrawal')->where('id', $row->id)->lockForUpdate()->first();
            if (! in_array($current->status, ['approved','processing'], true)) throw new BusinessException(ErrorCode::DATA_CONFLICT);
            ConsumerPayout::assertReleased($current);
            ConsumerPayout::assertTransferOperator($current, AdminContext::adminId());
            Db::table('consumer_affiliate_withdrawal')->where('id', $row->id)->update(['status' => 'processing', 'updated_at' => gmdate('Y-m-d H:i:s')]);
            ConsumerPayout::audit((int) $row->site_id, 'withdrawal', (int) $row->id, 'inspected', '', AdminContext::adminId());
        });
        $holder = $this->decryptField($row->holder_cipher);
        $number = $this->decryptField($row->number_cipher);
        if ($holder === '' || $number === '') throw new BusinessException(ErrorCode::SERVER_ERROR);
        return Result::success(['holderName' => $holder, 'accountNumber' => $number]);
    }

    #[Permission('affiliate:withdraw:pay')]
    public function transfer(): array
    {
        ConsumerPayout::transition($this->scoped('withdrawal'), $this->requireStr('status'), $this->strInput('reason'),
            $this->strInput('reference'), AdminContext::adminId());
        return Result::success();
    }

    #[Permission('affiliate:wallet:adjust')]
    public function review(): array
    {
        $kind = $this->requireStr('kind');
        $status = $this->requireStr('status');
        $reason = $this->requireStr('reason');
        if (! in_array($kind, ['earning','adjustment'], true) || ! in_array($status, ['approved','rejected'], true)
            || mb_strlen($reason) > 500) throw new BusinessException(ErrorCode::PARAM_ERROR);
        $row = $this->scoped($kind);
        Db::transaction(function () use ($row, $kind, $status, $reason) {
            ConsumerPayout::lockProfile((int) $row->site_id, (int) $row->affiliate_id);
            $query = Db::table('consumer_affiliate_' . $kind)->where('id', $row->id);
            if ($kind === 'earning') {
                $changed = $query->where('held', 1)->update(['held' => 0, 'rejected' => (int) ($status === 'rejected')]);
                if ($changed && $status === 'rejected') {
                    Db::table('consumer_affiliate_earning')->where('id', $row->id)->update(['amount' => 0]);
                    ConsumerPayout::reconcileRefund($row, 0, $reason);
                }
            } else {
                $changed = $query->where('status', 'pending')->update(['status' => $status]);
            }
            if (! $changed) throw new BusinessException(ErrorCode::DATA_CONFLICT);
            ConsumerPayout::audit((int) $row->site_id, $kind, (int) $row->id, $status, $reason, AdminContext::adminId());
        });
        return Result::success();
    }

    private function scoped(string $table): object
    {
        $row = Db::table('consumer_affiliate_' . $table)->where('id', $this->requireId())->first();
        if (! $row) throw new BusinessException(ErrorCode::NOT_FOUND);
        $this->assertSiteScope((int) $row->site_id);
        return $row;
    }
}

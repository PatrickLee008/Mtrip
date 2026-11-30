<?php

declare(strict_types=1);

namespace App\Controller\Admin;

use App\Controller\AbstractController;
use App\Service\CampaignFunding;
use DateTimeImmutable;
use Hyperf\DbConnection\Db;
use Mtrip\Shared\Annotation\Permission;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Context\AdminContext;
use Mtrip\Shared\Exception\BusinessException;
use Mtrip\Shared\Support\Result;

/**
 * 管理端促销中心活动(PRD 模块6.1):列表 / 详情 / 保存 / 上下架 / 删除
 */
class CampaignController extends AbstractController
{
    public function withdrawals(): array
    {
        [$page, $pageSize] = $this->pageParams();
        $query = Db::table('marketing_campaign_withdrawal as w')
            ->join('marketing_campaign as c', 'c.id', '=', 'w.campaign_id')
            ->join('merchant_info as m', 'm.id', '=', 'w.merchant_id');
        $this->applySiteScope($query, 'w.site_id');
        $total = (clone $query)->count();
        $list = $query->orderByDesc('w.id')->forPage($page, $pageSize)
            ->get(['w.*', 'c.title as campaign_title', 'm.merchant_name'])
            ->map(static function ($row): array {
                $row = (array) $row;
                $row['participation_snapshot'] = json_decode($row['participation_snapshot'] ?? 'null', true);
                return $row;
            })->all();
        return Result::page($list, $total, $page, $pageSize);
    }

    #[Permission('marketing:campaign:withdrawal-review')]
    public function withdrawalDecision(): array
    {
        $id = $this->requireId();
        $action = $this->requireStr('action');
        $reason = mb_substr($this->strInput('reason'), 0, 500);
        if (! in_array($action, ['approve', 'reject'], true)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR);
        }
        Db::transaction(function () use ($id, $action, $reason) {
            $request = Db::table('marketing_campaign_withdrawal')->where('id', $id)->first();
            if (! $request) throw new BusinessException(ErrorCode::NOT_FOUND);
            $this->assertSiteScope((int) $request->site_id);
            // Match the merchant request lock order and serialize concurrent decisions.
            $participant = Db::table('marketing_campaign_participant')->where('id', $request->participant_id)->lockForUpdate()->first();
            $request = Db::table('marketing_campaign_withdrawal')->where('id', $id)->lockForUpdate()->first();
            if ((int) $request->status !== 0 || ! $participant || (int) $participant->status !== 1) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, 'withdrawal is no longer pending');
            }
            $now = gmdate('Y-m-d H:i:s');
            if ($action === 'approve') {
                Db::table('marketing_campaign_participant')->where('id', $participant->id)->update(['status' => 3]);
            }
            Db::table('marketing_campaign_withdrawal')->where('id', $id)->update([
                'status' => $action === 'approve' ? 1 : 2, 'decided_by' => AdminContext::adminId(),
                'decided_at' => $now, 'decision_reason' => $reason,
            ]);
            Db::table('merchant_notify')->insert([
                'site_id' => $request->site_id, 'merchant_id' => $request->merchant_id, 'category' => 'promotion',
                'title' => $action === 'approve' ? 'Campaign withdrawal approved' : 'Campaign withdrawal rejected',
                'message' => ($reason !== '' ? $reason . "\n" : '') . 'Previously claimed benefits and existing bookings retain their original terms.',
                'channels' => 'inapp', 'send_at' => $now, 'operator_id' => AdminContext::adminId(),
                'operator_name' => AdminContext::adminName(),
            ]);
        });
        return Result::success(null, 'withdrawal decision recorded');
    }

    public function index(): array
    {
        [$page, $pageSize] = $this->pageParams();
        $query = Db::table('marketing_campaign')->whereNull('deleted_at');
        $this->applySiteScope($query);
        if (($title = $this->strInput('title')) !== '') {
            $query->where('title', 'like', "%{$title}%");
        }
        if (($couponId = $this->intInput('couponId')) > 0) {
            $query->whereRaw('JSON_CONTAINS(COALESCE(coupon_ids, JSON_ARRAY()), ?)', [json_encode($couponId)]);
        }
        $status = $this->input('status');
        if ($status !== null && $status !== '') {
            $query->where('status', (int) $status);
        }
        $campaignType = $this->input('campaignType');
        if ($campaignType !== null && $campaignType !== '') {
            $query->where('campaign_type', (int) $campaignType);
        }
        $total = (clone $query)->count();
        $list = $query->orderBy('sort')->orderByDesc('id')->forPage($page, $pageSize)
            ->get()->map(static function ($row) {
                $row = (array) $row;
                $row['coupon_ids'] = $row['coupon_ids'] ? json_decode((string) $row['coupon_ids'], true) : [];
                $row['merchant_ids'] = $row['merchant_ids'] === null ? null : json_decode($row['merchant_ids'], true);
                unset($row['deleted_at']);
                return $row;
            })->all();
        return Result::page($list, $total, $page, $pageSize);
    }

    #[Permission(['marketing:campaign:list', 'marketing:campaign:save'])]
    public function overview(): array
    {
        $now = gmdate('Y-m-d H:i:s');
        $active = Db::table('marketing_campaign')->whereNull('deleted_at')->where('status', 1)
            ->where(static fn ($q) => $q->whereNull('start_time')->orWhere('start_time', '<=', $now))
            ->where(static fn ($q) => $q->whereNull('end_time')->orWhere('end_time', '>', $now));
        $withdrawals = Db::table('marketing_campaign_withdrawal')->where('status', 0);
        $receipts = Db::table('marketing_coupon_receive')->where('campaign_id', '>', 0);
        return Result::success([
            'activeCampaigns' => $this->applySiteScope($active)->count(),
            'pendingWithdrawals' => $this->applySiteScope($withdrawals)->count(),
            'claims' => $this->applySiteScope($receipts)->count(),
            'budget' => CampaignFunding::budget(AdminContext::scopeSiteId(max(0, $this->intInput('siteId'))) ?? 0),
        ]);
    }

    #[Permission(['marketing:campaign:list', 'marketing:campaign:save'])]
    public function history(): array
    {
        $id = $this->requireId();
        $this->scoped($id, includeArchived: true);
        [$page, $pageSize] = $this->pageParams();
        $query = Db::table('marketing_campaign_history')->where('campaign_id', $id);
        $total = (clone $query)->count();
        $list = $query->orderByDesc('id')->forPage($page, $pageSize)->get()->map(static function ($row): array {
            $row = (array) $row;
            $row['previous_rules'] = $row['previous_rules'] === null ? null : json_decode($row['previous_rules'], true);
            $row['rules'] = json_decode($row['rules'], true);
            return $row;
        })->all();
        return Result::page($list, $total, $page, $pageSize);
    }

    #[Permission('marketing:campaign:save')]
    public function save(): array
    {
        $id = $this->intInput('id');
        $inputs = $this->request->all();
        $couponIds = $this->input('couponIds');
        $fundingRules = $this->input('fundingRules');
        $merchantIds = $this->input('merchantIds');
        if ($merchantIds !== null && ! is_array($merchantIds)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Select participating merchants.');
        }
        if ($merchantIds !== null) {
            $merchantIds = array_values(array_unique(array_map('intval', $merchantIds)));
            sort($merchantIds);
        }
        $rewardType = $this->strInput('rewardType', 'coupon');
        if (! in_array($rewardType, ['coupon', 'voucher', 'code'], true)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Invalid campaign reward type.');
        }
        $priority = filter_var($this->input('priority', 0), FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 2147483647]]);
        if ($priority === false) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Campaign priority must be a non-negative integer.');
        }
        $data = [
            'title' => $id <= 0 || array_key_exists('title', $inputs) ? mb_substr($this->requireStr('title'), 0, 200) : '',
            'subtitle' => mb_substr($this->strInput('subtitle'), 0, 255),
            // 活动类型(P_TC_005):0常规 1季节 2每周 3每月 4节日/特别活动,App 促销中心按它分页签
            'campaign_type' => in_array($this->intInput('campaignType'), [0, 1, 2, 3, 4], true) ? $this->intInput('campaignType') : 0,
            'banner' => $this->strInput('banner'),
            'landing_url' => $this->strInput('landingUrl'),
            'coupon_ids' => is_array($couponIds) ? json_encode(array_map('intval', $couponIds)) : null,
            'goal' => mb_substr($this->strInput('goal'), 0, 500),
            'reward_type' => $rewardType,
            'merchant_ids' => $merchantIds === null ? null : json_encode($merchantIds, JSON_THROW_ON_ERROR),
            // M8:商户端活动详情要展示的出资模式 / 参与资格 / 活动条款 / 参与方式
            'funding_source' => in_array($this->intInput('fundingSource', 1), [1, 2, 3, 4], true) ? $this->intInput('fundingSource', 1) : 1,
            'funding_rules' => is_array($fundingRules) ? json_encode($fundingRules, JSON_UNESCAPED_UNICODE) : null,
            'requirements' => mb_substr($this->strInput('requirements'), 0, 1000),
            'terms' => mb_substr($this->strInput('terms'), 0, 1000),
            'invite_mode' => $this->intInput('inviteMode', 2) === 2 ? 2 : 1,
            'start_time' => ($s = $this->strInput('startTime')) !== '' ? $s : null,
            'end_time' => ($e = $this->strInput('endTime')) !== '' ? $e : null,
            'sort' => $this->intInput('sort'),
            'priority' => $priority,
            'status' => in_array($this->intInput('status', 0), [0, 1, 2], true) ? $this->intInput('status', 0) : 0,
        ];
        if ($id > 0) {
            $fields = [
                'title' => 'title', 'subtitle' => 'subtitle', 'campaign_type' => 'campaignType',
                'banner' => 'banner', 'landing_url' => 'landingUrl', 'coupon_ids' => 'couponIds',
                'goal' => 'goal', 'reward_type' => 'rewardType', 'merchant_ids' => 'merchantIds',
                'funding_source' => 'fundingSource', 'funding_rules' => 'fundingRules',
                'requirements' => 'requirements', 'terms' => 'terms', 'invite_mode' => 'inviteMode',
                'start_time' => 'startTime', 'end_time' => 'endTime', 'sort' => 'sort', 'priority' => 'priority', 'status' => 'status',
            ];
            $changes = array_intersect_key($data, array_filter($fields, static fn ($input) => array_key_exists($input, $inputs)));
            $this->change($id, $changes, 'edit');
            return Result::success(['id' => $id], '已保存');
        }
        $data['site_id'] = AdminContext::scopeSiteId($this->intInput('siteId')) ?? 0;
        if ($data['site_id'] < 0) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Invalid campaign site.');
        }
        $this->assertSchedule($data);
        $newId = Db::transaction(function () use ($data): int {
            $id = (int) Db::table('marketing_campaign')->insertGetId($data);
            $row = $this->scoped($id);
            $this->syncInvitations($row);
            $this->assertAudienceOnPublish($row);
            if ((int) $row['status'] === 1) {
                CampaignFunding::assertApproved($row);
            }
            $this->recordHistory($id, 'create', null, $row);
            return $id;
        });
        return Result::success(['id' => $newId], '已保存');
    }

    /** 上下架:status 1上架 2下架 */
    #[Permission('marketing:campaign:save')]
    public function toggleStatus(): array
    {
        $id = $this->requireId();
        $status = $this->intInput('status');
        if (! in_array($status, [1, 2], true)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, '状态只能为1上架/2下架');
        }
        $this->change($id, ['status' => $status], $status === 1 ? 'publish' : 'unpublish');
        return Result::success(null, '已更新');
    }

    #[Permission('marketing:campaign:delete')]
    public function remove(): array
    {
        $this->change($this->requireId(), ['deleted_at' => date('Y-m-d H:i:s')], 'archive');
        return Result::success(null, '已删除');
    }

    private function change(int $id, array $changes, string $action): void
    {
        Db::transaction(function () use ($id, $changes, $action) {
            $before = $this->scoped($id, lock: true);
            if ($changes === []) {
                return;
            }
            if (array_key_exists('start_time', $changes) || array_key_exists('end_time', $changes)) {
                $this->assertSchedule(array_replace($before, $changes));
            }
            Db::table('marketing_campaign')->where('id', $id)->update($changes);
            $after = $this->scoped($id, includeArchived: true);
            if ($before['merchant_ids'] !== $after['merchant_ids'] || $before['invite_mode'] !== $after['invite_mode']) {
                $this->syncInvitations($after);
            }
            if ($after['deleted_at'] === null && (int) $after['status'] === 1
                && ((int) $before['status'] !== 1 || CampaignFunding::terms($before) !== CampaignFunding::terms($after))) {
                $this->assertAudienceOnPublish($after);
                CampaignFunding::assertApproved($after);
            }
            unset($before['updated_at'], $after['updated_at']);
            if ($before !== $after) {
                $this->recordHistory($id, $action, $before, $after);
            }
        });
    }

    private function assertAudienceOnPublish(array $campaign): void
    {
        if ((int) $campaign['status'] === 1 && (int) $campaign['invite_mode'] === 1
            && ! Db::table('marketing_campaign_participant')->where('campaign_id', $campaign['id'])->whereNull('deleted_at')
                ->whereIn('status', [0, 1])->exists()) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Select at least one participating merchant before publishing an invitation-only campaign.');
        }
    }

    private function syncInvitations(array $campaign): void
    {
        if ($campaign['merchant_ids'] === null && (int) $campaign['invite_mode'] === 1) {
            return;
        }
        $ids = $campaign['merchant_ids'] === null ? [] : json_decode($campaign['merchant_ids'], true, flags: JSON_THROW_ON_ERROR);
        if ((int) $campaign['invite_mode'] === 2) {
            $ids = [];
        }
        $site = (int) $campaign['site_id'];
        $merchants = Db::table('merchant_info')->whereIn('id', $ids)->whereNull('deleted_at')->where('status', 3)
            ->when($site > 0, static fn ($q) => $q->where('site_id', $site))->get(['id', 'site_id']);
        if ($merchants->count() !== count($ids)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Select enabled merchants within the campaign site.');
        }
        $participants = Db::table('marketing_campaign_participant')->where('campaign_id', $campaign['id']);
        $removed = (clone $participants)->whereNotIn('merchant_id', $ids)->whereNull('deleted_at');
        if ((int) $campaign['invite_mode'] === 1 && (clone $removed)->where('status', 1)->exists()) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Approved participation can only end through the withdrawal workflow.');
        }
        // Keep responded invitations and accepted terms available for audit.
        (clone $removed)->where('status', 0)->update(['deleted_at' => gmdate('Y-m-d H:i:s')]);
        foreach ($merchants as $merchant) {
            $existing = (clone $participants)->where('merchant_id', $merchant->id)->first();
            if ($existing && $existing->deleted_at === null) {
                continue;
            }
            $data = ['site_id' => $merchant->site_id, 'status' => 0, 'funding_source' => $campaign['funding_source'],
                'funding_rules' => $campaign['funding_rules'], 'invited_at' => gmdate('Y-m-d H:i:s'), 'deleted_at' => null];
            Db::table('marketing_campaign_participant')->updateOrInsert(
                ['campaign_id' => $campaign['id'], 'merchant_id' => $merchant->id], $data
            );
        }
    }

    private function assertSchedule(array $campaign): void
    {
        [$start, $end] = [$campaign['start_time'], $campaign['end_time']];
        foreach ([$start, $end] as $value) {
            if ($value === null) {
                continue;
            }
            $date = DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $value);
            if (! $date || $date->format('Y-m-d H:i:s') !== $value) {
                throw new BusinessException(ErrorCode::PARAM_ERROR, 'Use a valid UTC date and time (YYYY-MM-DD HH:mm:ss).');
            }
        }
        if ($start !== null && $end !== null && $start >= $end) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'The campaign end must be later than its start.');
        }
    }

    private function recordHistory(int $id, string $action, ?array $before, array $after): void
    {
        Db::table('marketing_campaign_history')->insert([
            'campaign_id' => $id,
            'admin_id' => AdminContext::adminId(),
            'action' => $action,
            'previous_rules' => $before === null ? null : json_encode($before, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
            'rules' => json_encode($after, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
        ]);
    }

    private function scoped(int $id, bool $lock = false, bool $includeArchived = false): array
    {
        $query = Db::table('marketing_campaign')->where('id', $id);
        if (! $includeArchived) {
            $query->whereNull('deleted_at');
        }
        $row = ($lock ? $query->lockForUpdate() : $query)->first();
        if (! $row) {
            throw new BusinessException(ErrorCode::NOT_FOUND, '活动不存在');
        }
        $row = (array) $row;
        $this->assertSiteScope((int) $row['site_id']);
        return $row;
    }
}

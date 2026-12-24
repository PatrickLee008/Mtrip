<?php

declare(strict_types=1);

namespace App\Controller\Admin;

use App\Controller\AbstractController;

use Hyperf\DbConnection\Db;
use Mtrip\Shared\Annotation\Permission;
use Mtrip\Shared\Affiliate\InfluencerPayout;
use Mtrip\Shared\Affiliate\ConsumerPayout;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Context\AdminContext;
use Mtrip\Shared\Exception\BusinessException;
use Mtrip\Shared\Support\Result;

/**
 * 带货达人与联盟(Super Admin Portal Phase 2)
 * 设计源:docs/redesign/super-admin-portal/modules/06-affiliate-influencer.md
 * 路由前缀 /api/v1/admin/affiliate/*(网关 map:affiliate → marketing_service)
 * 注:Affiliate(B2B 达人)≠ Referral(C 端返利,复用 user_referral / ReferralController)
 */
class AffiliateController extends AbstractController
{
    // ── 1. 达人申请 ────────────────────────────────────────────

    #[Permission('affiliate:application:list')]
    public function applications(): array
    {
        [$page, $pageSize] = $this->pageParams();
        $query = Db::table('affiliate_application');
        $this->applySiteScope($query);
        $status = $this->input('status');
        if ($status !== null && $status !== '') {
            $query->where('status', (int) $status);
        }
        if (($type = $this->strInput('type')) !== '') {
            $query->where('type', $type);
        }
        if (($kw = $this->strInput('keyword')) !== '') {
            $query->where(function ($q) use ($kw) {
                $q->where('name', 'like', "%{$kw}%")->orWhere('handle', 'like', "%{$kw}%");
            });
        }
        $total = (clone $query)->count();
        $list = $query->orderByDesc('id')->forPage($page, $pageSize)->get()
            ->map(static function ($r) {
                $r = (array) $r;
                unset($r['contact_phone']); // 加密字段不直出
                return $r;
            })->all();
        return Result::page($list, $total, $page, $pageSize);
    }

    /** 通过申请:生成达人记录并回填 partner_id */
    #[Permission('affiliate:application:approve')]
    public function applicationApprove(): array
    {
        $app = $this->findApplication($this->requireId());
        if ((int) $app['status'] !== 1) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, '仅待审申请可通过');
        }
        $rate = $this->floatInput('commissionRate', 5);
        $partnerId = (int) Db::transaction(function () use ($app, $rate) {
            $pid = (int) Db::table('affiliate_partner')->insertGetId([
                'site_id' => (int) $app['site_id'],
                'name' => $app['name'],
                'handle' => $app['handle'],
                'type' => $app['type'],
                'platform' => $app['platform'],
                'followers' => (int) $app['followers'],
                'status' => 1,
                'commission_rate' => $rate,
                'join_date' => date('Y-m-d'),
                'last_activity' => date('Y-m-d H:i:s'),
            ]);
            Db::table('affiliate_application')->where('id', $app['id'])->update([
                'status' => 2,
                'reviewer_id' => AdminContext::adminId(),
                'reviewer_name' => AdminContext::adminName(),
                'partner_id' => $pid,
            ]);
            return $pid;
        });
        return Result::success(['partnerId' => $partnerId], '申请已通过,达人已创建');
    }

    #[Permission('affiliate:application:reject')]
    public function applicationReject(): array
    {
        $app = $this->findApplication($this->requireId());
        if ((int) $app['status'] !== 1) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, '仅待审申请可驳回');
        }
        $reason = $this->requireStr('reason');
        Db::table('affiliate_application')->where('id', $app['id'])->update([
            'status' => 3,
            'reviewer_id' => AdminContext::adminId(),
            'reviewer_name' => AdminContext::adminName(),
            'review_note' => mb_substr($reason, 0, 500),
        ]);
        return Result::success(null, '申请已驳回');
    }

    // ── 2. 合作方名录 ──────────────────────────────────────────

    #[Permission('affiliate:partner:list')]
    public function partners(): array
    {
        [$page, $pageSize] = $this->pageParams();
        $query = Db::table('affiliate_partner')->whereNull('deleted_at');
        $this->applySiteScope($query);
        $status = $this->input('status');
        if ($status !== null && $status !== '') {
            $query->where('status', (int) $status);
        }
        if (($type = $this->strInput('type')) !== '') {
            $query->where('type', $type);
        }
        if (($kw = $this->strInput('keyword')) !== '') {
            $query->where(function ($q) use ($kw) {
                $q->where('name', 'like', "%{$kw}%")->orWhere('handle', 'like', "%{$kw}%");
            });
        }
        $total = (clone $query)->count();
        $list = $query->orderByDesc('id')->forPage($page, $pageSize)->get()
            ->map(static fn ($r) => (array) $r)->all();
        return Result::page($list, $total, $page, $pageSize);
    }

    /** 达人启停:1活跃 ⇄ 3暂停 */
    #[Permission('affiliate:partner:status')]
    public function partnerToggle(): array
    {
        $partner = $this->findPartner($this->requireId());
        $status = (int) $partner['status'];
        if (! in_array($status, [1, 3], true)) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, '仅活跃/暂停达人可切换');
        }
        $next = $status === 1 ? 3 : 1;
        Db::transaction(static function () use ($partner, $status, $next) {
            $id = (int) $partner['id'];
            $site = (int) $partner['site_id'];
            $updated = Db::table('affiliate_partner')->where('id', $id)->where('site_id', $site)
                ->where('status', $status)->whereNull('deleted_at')->update(['status' => $next]);
            if ($updated !== 1) throw new BusinessException(ErrorCode::DATA_CONFLICT);
            ConsumerPayout::audit($site, 'influencer', $id, $next === 1 ? 'resume' : 'suspend', '', AdminContext::adminId());
        });
        return Result::success(['status' => $next], $next === 1 ? '已恢复' : '已暂停');
    }

    #[Permission('affiliate:partner:list')]
    public function consumerAccess(): array
    {
        $user = $this->consumerAccount($this->requireId('userId'));
        $profile = Db::table('consumer_affiliate_profile')
            ->where('site_id', $user->site_id)->where('user_id', $user->id)->first();
        $history = $profile === null ? [] : Db::table('consumer_affiliate_status_log')
            ->where('site_id', $user->site_id)->where('profile_id', $profile->id)
            ->orderByDesc('id')->limit(50)->get()->all();
        return Result::success(['user' => $user, 'profile' => $profile, 'history' => $history]);
    }

    #[Permission('affiliate:partner:manage-consumer')]
    public function setConsumerAccess(): array
    {
        $userId = $this->requireId('userId');
        $status = $this->intInput('status');
        $expected = $this->intInput('expectedStatus', -1);
        $type = $this->strInput('affiliateType');
        $reason = mb_substr($this->requireStr('reason'), 0, 500);
        if (! in_array($status, [1, 2, 3], true) || ! in_array($expected, [0, 1, 2, 3], true)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR);
        }

        $profileId = Db::transaction(function () use ($userId, $status, $expected, $type, $reason): int {
            $user = $this->consumerAccount($userId, true);
            $query = Db::table('consumer_affiliate_profile')->where('user_id', $userId);
            $profile = (clone $query)->lockForUpdate()->first();
            $previous = (int) ($profile->status ?? 0);
            if ($profile !== null && (int) $profile->site_id !== (int) $user->site_id) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, '联盟档案与用户站点不一致');
            }
            if ($status === 1 && (int) $user->user_status !== 1) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, '仅正常账户可开通联盟资格');
            }
            if ($profile !== null && $previous === $status && ($type === '' || $type === $profile->affiliate_type)) {
                return (int) $profile->id;
            }
            if ($expected !== $previous || ($previous === 0 && $status !== 1)) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, '联盟资格已变化，请刷新后重试');
            }
            $now = gmdate('Y-m-d H:i:s');
            if ($profile === null) {
                if (! in_array($type, ['agent', 'merchant'], true)) {
                    throw new BusinessException(ErrorCode::PARAM_ERROR, '请选择联盟类型');
                }
                $id = (int) Db::table('consumer_affiliate_profile')->insertGetId([
                    'user_id' => $userId, 'site_id' => (int) $user->site_id,
                    'affiliate_type' => $type, 'status' => $status, 'activated_at' => $now, 'updated_at' => $now,
                ]);
            } else {
                if ($type !== '' && $type !== $profile->affiliate_type) {
                    throw new BusinessException(ErrorCode::PARAM_ERROR, '已开通的联盟类型不能在状态操作中修改');
                }
                $id = (int) $profile->id;
                $query->update(['status' => $status, 'updated_at' => $now]);
                if ($status !== 1) {
                    Db::table('consumer_affiliate_earning')->where('site_id', $user->site_id)->where('affiliate_id', $id)
                        ->where('rejected', 0)->update(['held' => 1]);
                }
            }
            Db::table('consumer_affiliate_status_log')->insert([
                'site_id' => (int) $user->site_id, 'profile_id' => $id,
                'previous_status' => $previous, 'new_status' => $status,
                'operator_id' => AdminContext::adminId(), 'reason' => $reason, 'created_at' => $now,
            ]);
            return $id;
        });
        return Result::success(['profileId' => $profileId, 'status' => $status]);
    }

    private function consumerAccount(int $id, bool $lock = false): object
    {
        $query = Db::table('user_info')->where('id', $id)->whereNull('deleted_at');
        if ($lock) {
            $query->lockForUpdate();
        }
        $user = $query->first(['id', 'site_id', 'nickname', 'user_status']);
        if ($user === null) {
            throw new BusinessException(ErrorCode::NOT_FOUND);
        }
        $this->assertSiteScope((int) $user->site_id);
        return $user;
    }

    // ── 3. 联盟计划(佣金/奖励/全局参数)────────────────────────

    #[Permission('affiliate:program:list')]
    public function program(): array
    {
        $rows = Db::table('affiliate_program');
        $this->applySiteScope($rows);
        $all = $rows->orderBy('kind')->orderBy('sort')->get()->map(static fn ($r) => (array) $r)->all();
        return Result::success([
            'commissionRules' => array_values(array_filter($all, static fn ($r) => (int) $r['kind'] === 1)),
            'rewardRules' => array_values(array_filter($all, static fn ($r) => (int) $r['kind'] === 2)),
            'settings' => array_values(array_filter($all, static fn ($r) => (int) $r['kind'] === 3)),
        ]);
    }

    /** 新增/编辑计划规则(kind 1佣金 2奖励 3设置;config 为 JSON) */
    #[Permission('affiliate:program:save')]
    public function programSave(): array
    {
        $kind = $this->intInput('kind');
        if (! in_array($kind, [1, 2, 3], true)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, '参数 kind 不正确');
        }
        $config = $this->input('config');
        $data = [
            'kind' => $kind,
            'name' => mb_substr($this->strInput('name'), 0, 100),
            'config' => is_array($config) ? json_encode($config, JSON_UNESCAPED_UNICODE) : '{}',
            'enabled' => $this->intInput('enabled', 1) === 0 ? 0 : 1,
            'sort' => $this->intInput('sort'),
        ];
        $id = $this->intInput('id');
        if ($id > 0) {
            Db::table('affiliate_program')->where('id', $id)->update($data);
        } else {
            $data['site_id'] = AdminContext::isSuper() ? $this->intInput('siteId') : AdminContext::siteId();
            $id = (int) Db::table('affiliate_program')->insertGetId($data);
        }
        return Result::success(['id' => $id], '已保存');
    }

    // ── 4. 联盟折扣码 ──────────────────────────────────────────

    #[Permission('affiliate:code:list')]
    public function codes(): array
    {
        [$page, $pageSize] = $this->pageParams();
        $query = Db::table('affiliate_code')->whereNull('deleted_at');
        $this->applySiteScope($query);
        $status = $this->input('status');
        if ($status !== null && $status !== '') {
            $query->where('status', (int) $status);
        }
        if (($pid = $this->intInput('partnerId')) > 0) {
            $query->where('partner_id', $pid);
        }
        if (($kw = $this->strInput('keyword')) !== '') {
            $query->where(function ($q) use ($kw) {
                $q->where('code', 'like', "%{$kw}%")->orWhere('partner_name', 'like', "%{$kw}%");
            });
        }
        $total = (clone $query)->count();
        $list = $query->orderByDesc('id')->forPage($page, $pageSize)->get()
            ->map(static fn ($r) => (array) $r)->all();
        return Result::page($list, $total, $page, $pageSize);
    }

    #[Permission('affiliate:code:save')]
    public function codeSave(): array
    {
        $partner = $this->findPartner($this->requireId('partnerId'));
        $data = [
            'promotion_type' => $this->strInput('promotionType', 'percentage'),
            'discount_value' => $this->floatInput('discountValue'),
            'discount_display' => mb_substr($this->strInput('discountDisplay'), 0, 50),
            'status' => $this->intInput('status', 1),
            'start_date' => $this->strInput('startDate') ?: null,
            'end_date' => $this->strInput('endDate') ?: null,
            'usage_limit' => $this->intInput('usageLimit'),
            'per_user_limit' => $this->intInput('perUserLimit'),
            'min_spend' => $this->intInput('minSpend'),
            'eligible_merchants' => $this->strInput('eligibleMerchants', 'all'),
            'merchant_count' => $this->intInput('merchantCount'),
            'commission_rate' => $this->floatInput('commissionRate', (float) $partner['commission_rate']),
        ];
        $id = $this->intInput('id');
        if ($id > 0) {
            Db::table('affiliate_code')->where('id', $id)->whereNull('deleted_at')->update($data);
        } else {
            $code = strtoupper($this->requireStr('code'));
            if (Db::table('affiliate_code')->where('code', $code)->whereNull('deleted_at')->exists()) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, '该折扣码已存在');
            }
            $data['site_id'] = (int) $partner['site_id'];
            $data['code'] = $code;
            $data['partner_id'] = (int) $partner['id'];
            $data['partner_name'] = (string) $partner['name'];
            $data['partner_handle'] = (string) $partner['handle'];
            $data['referral_link'] = 'https://mtrip.com/r/' . strtolower($code);
            $data['created_by'] = AdminContext::adminName() ?: 'Admin';
            $id = (int) Db::table('affiliate_code')->insertGetId($data);
        }
        return Result::success(['id' => $id], '已保存');
    }

    #[Permission('affiliate:code:delete')]
    public function codeDelete(): array
    {
        $id = $this->requireId();
        Db::table('affiliate_code')->where('id', $id)->whereNull('deleted_at')
            ->update(['deleted_at' => date('Y-m-d H:i:s')]);
        return Result::success(null, '已删除');
    }

    // ── 5. 奖励钱包(佣金流水 + 提现)──────────────────────────

    #[Permission('affiliate:wallet:list')]
    public function commissionLog(): array
    {
        [$page, $pageSize] = $this->pageParams();
        $query = Db::table('affiliate_commission_log');
        $this->applySiteScope($query);
        if (($pid = $this->intInput('partnerId')) > 0) {
            $query->where('partner_id', $pid);
        }
        $status = $this->input('status');
        if ($status !== null && $status !== '') {
            $query->where('status', (int) $status);
        }
        $total = (clone $query)->count();
        $list = $query->orderByDesc('id')->forPage($page, $pageSize)->get()
            ->map(static fn ($r) => (array) $r)->all();
        return Result::page($list, $total, $page, $pageSize);
    }

    #[Permission('affiliate:wallet:list')]
    public function withdraws(): array
    {
        [$page, $pageSize] = $this->pageParams();
        $query = Db::table('affiliate_withdraw');
        $this->applySiteScope($query);
        if (($pid = $this->intInput('partnerId')) > 0) {
            $query->where('partner_id', $pid);
        }
        $status = $this->input('status');
        if ($status !== null && $status !== '') {
            $query->where('status', (int) $status);
        }
        $total = (clone $query)->count();
        $list = $query->orderByDesc('id')->forPage($page, $pageSize)->get()
            ->map(static function ($r) {
                $r = (array) $r;
                unset($r['bank_info']); // 加密字段不直出
                return $r;
            })->all();
        return Result::page($list, $total, $page, $pageSize);
    }

    #[Permission('affiliate:wallet:list')]
    public function payoutPolicy(): array
    {
        $partner = (object) $this->findPartner($this->requireId('partnerId'));
        $rule = InfluencerPayout::rule($partner);
        $scope = ['site_id' => $partner->site_id, 'partner_id' => $partner->id];
        return Result::success([
            'siteId' => $partner->site_id, 'rule' => $rule, 'balances' => InfluencerPayout::balances($partner, $rule),
            'tiers' => Db::table('affiliate_payout_tier')->where('site_id', $partner->site_id)->distinct()->pluck('tier'),
            'events' => Db::table('affiliate_payout_event')->where($scope)->orderByDesc('id')->limit(50)->get(),
            'recoveries' => Db::table('affiliate_refund_recovery')->where($scope)->orderByRaw("status = 'pending' DESC, id DESC")->get(),
        ]);
    }

    #[Permission('affiliate:program:save')]
    public function savePayoutPolicy(): array
    {
        $partner = $this->findPartner($this->requireId('partnerId'));
        $tier = $this->requireStr('tier');
        $site = (int) $partner['site_id'];
        $id = (int) $partner['id'];
        $actor = AdminContext::adminId();
        if (mb_strlen($tier) > 48 || $site !== $this->requireId('siteId')) throw new BusinessException(ErrorCode::PARAM_ERROR);
        Db::transaction(function () use ($tier, $site, $id, $actor) {
            InfluencerPayout::lock($site, $id);
            $fields = ['site_id' => $site, 'tier' => $tier, 'operator_id' => $actor];
            if ($this->intInput('publish') === 1) {
                $min = $this->moneyInput('minimum');
                $max = $this->moneyInput('maximum');
                $days = filter_var($this->input('freezeDays'), FILTER_VALIDATE_INT);
                if ($max < $min || $days === false || $days < 0 || $days > 3650) throw new BusinessException(ErrorCode::PARAM_ERROR);
                Db::table('affiliate_payout_tier')->insert($fields + ['minimum' => $min, 'maximum' => $max, 'freeze_days' => $days]);
            } elseif (! Db::table('affiliate_payout_tier')->where('site_id', $site)->where('tier', $tier)->exists()) {
                throw new BusinessException(ErrorCode::PARAM_ERROR, 'Publish the tier first');
            }
            Db::table('affiliate_tier_assignment')->updateOrInsert(['partner_id' => $id], $fields);
            ConsumerPayout::audit($site, 'influencer', $id, 'assign_tier', $tier, $actor);
        });
        return Result::success();
    }

    private function moneyInput(string $key): int
    {
        $value = $this->strInput($key);
        if (! preg_match('/^[1-9][0-9]{0,14}$/D', $value)) throw new BusinessException(ErrorCode::PARAM_ERROR);
        return (int) $value;
    }

    #[Permission('affiliate:withdraw:pay')]
    public function withdrawRequest(): array
    {
        $partner = $this->findPartner($this->requireId('partnerId'));
        $ref = $this->requireStr('reference');
        if (mb_strlen($ref) > 120) throw new BusinessException(ErrorCode::PARAM_ERROR);
        $id = InfluencerPayout::request((int) $partner['site_id'], (int) $partner['id'], $this->moneyInput('amount'), $ref, AdminContext::adminId());
        return Result::success(['id' => $id]);
    }

    #[Permission('affiliate:withdraw:pay')]
    public function withdrawPay(): array
    {
        $withdraw = Db::table('affiliate_withdraw')->where('id', $this->requireId())->first();
        if (! $withdraw) throw new BusinessException(ErrorCode::NOT_FOUND);
        $this->assertSiteScope((int) $withdraw->site_id);
        $reference = $this->strInput('reference');
        $reason = $this->strInput('reason');
        if (mb_strlen($reference) > 120 || mb_strlen($reason) > 255) throw new BusinessException(ErrorCode::PARAM_ERROR);
        InfluencerPayout::decide((int) $withdraw->site_id, (int) $withdraw->partner_id, (int) $withdraw->id,
            $this->strInput('action', 'paid'), $reference, $reason, AdminContext::adminId());
        return Result::success();
    }

    #[Permission('affiliate:withdraw:pay')]
    public function reviewRecovery(): array
    {
        $row = Db::table('affiliate_refund_recovery')->where('id', $this->requireId())->first();
        if (! $row) throw new BusinessException(ErrorCode::NOT_FOUND);
        $this->assertSiteScope((int) $row->site_id);
        $status = $this->requireStr('status');
        $reason = $this->requireStr('reason');
        if (! in_array($status, ['approved','rejected'], true) || mb_strlen($reason) > 255) throw new BusinessException(ErrorCode::PARAM_ERROR);
        Db::transaction(static function () use ($row, $status, $reason) {
            InfluencerPayout::lock((int) $row->site_id, (int) $row->partner_id);
            $count = Db::table('affiliate_refund_recovery')->where('id', $row->id)->where('status', 'pending')
                ->update(['status' => $status, 'operator_id' => AdminContext::adminId(), 'reason' => $reason, 'reviewed_at' => gmdate('Y-m-d H:i:s')]);
            if ($count !== 1) throw new BusinessException(ErrorCode::DATA_CONFLICT);
        });
        return Result::success();
    }

    /** 人工调整达人可提现余额(正=入账 负=扣减)+ 记佣金流水 */
    #[Permission('affiliate:wallet:adjust')]
    public function walletAdjust(): array
    {
        $partner = $this->findPartner($this->requireId('partnerId'));
        $amount = $this->intInput('amount');
        if ($amount === 0) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, '调整金额不能为 0');
        }
        Db::transaction(function () use ($partner, $amount) {
            $locked = InfluencerPayout::lock((int) $partner['site_id'], (int) $partner['id']);
            if ($amount < 0 && InfluencerPayout::balances($locked, InfluencerPayout::rule($locked))['free'] + $amount < 0) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Insufficient unreserved funds');
            }
            Db::table('affiliate_partner')->where('id', $partner['id'])->increment('withdrawable', $amount);
            Db::table('affiliate_commission_log')->insert([
                'site_id' => (int) $partner['site_id'],
                'partner_id' => (int) $partner['id'],
                'amount' => $amount,
                'status' => 2,
            ]);
        });
        return Result::success(null, '已调整');
    }

    // ── 6. 反欺诈合规 ──────────────────────────────────────────

    #[Permission('affiliate:fraud:list')]
    public function fraudCases(): array
    {
        [$page, $pageSize] = $this->pageParams();
        $query = Db::table('affiliate_fraud_flag');
        $this->applySiteScope($query);
        $status = $this->input('status');
        if ($status !== null && $status !== '') {
            $query->where('investigation_status', (int) $status);
        }
        if (($risk = $this->intInput('riskLevel')) > 0) {
            $query->where('risk_level', $risk);
        }
        $total = (clone $query)->count();
        $list = $query->orderByDesc('id')->forPage($page, $pageSize)->get()
            ->map(static fn ($r) => (array) $r)->all();
        return Result::page($list, $total, $page, $pageSize);
    }

    /** 处置案件:更新调查状态;suspend=1 时联动暂停达人 */
    #[Permission('affiliate:fraud:handle')]
    public function fraudHandle(): array
    {
        $id = $this->requireId();
        $case = Db::table('affiliate_fraud_flag')->where('id', $id)->first();
        if (! $case) {
            throw new BusinessException(ErrorCode::NOT_FOUND, '案件不存在');
        }
        $case = (array) $case;
        $this->assertSiteScope((int) $case['site_id']);
        $status = $this->intInput('investigationStatus');
        if (! in_array($status, [1, 2, 3, 4], true)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, '参数 investigationStatus 不正确');
        }
        Db::table('affiliate_fraud_flag')->where('id', $id)->update([
            'investigation_status' => $status,
            'reviewer' => AdminContext::adminName() ?: 'Admin',
        ]);
        if ($this->intInput('suspend') === 1 && (int) $case['partner_id'] > 0) {
            Db::table('affiliate_partner')->where('id', $case['partner_id'])->update(['status' => 3]);
        }
        return Result::success(null, '已处置');
    }

    // ── 私有助手 ───────────────────────────────────────────────

    private function findApplication(int $id): array
    {
        $row = Db::table('affiliate_application')->where('id', $id)->first();
        if (! $row) {
            throw new BusinessException(ErrorCode::NOT_FOUND, '申请不存在');
        }
        $row = (array) $row;
        $this->assertSiteScope((int) $row['site_id']);
        return $row;
    }

    private function findPartner(int $id): array
    {
        $row = Db::table('affiliate_partner')->where('id', $id)->whereNull('deleted_at')->first();
        if (! $row) {
            throw new BusinessException(ErrorCode::NOT_FOUND, '达人不存在');
        }
        $row = (array) $row;
        $this->assertSiteScope((int) $row['site_id']);
        return $row;
    }
}

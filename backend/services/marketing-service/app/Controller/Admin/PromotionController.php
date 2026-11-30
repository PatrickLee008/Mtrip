<?php

declare(strict_types=1);

namespace App\Controller\Admin;

use App\Controller\AbstractController;

use Hyperf\DbConnection\Db;
use Mtrip\Shared\Annotation\Permission;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Context\AdminContext;
use Mtrip\Shared\Exception\BusinessException;
use Mtrip\Shared\Support\Result;

/**
 * 促销独立实体:代金券 / 促销码 / 新客奖励(Super Admin Portal 模块 05)
 * 路由前缀 /api/v1/admin/marketing/*(网关 map:marketing → marketing_service)
 */
class PromotionController extends AbstractController
{
    // ── 代金券 ─────────────────────────────────────────────────

    #[Permission('marketing:voucher:list')]
    public function vouchers(): array
    {
        return $this->listTable('marketing_voucher');
    }

    #[Permission('marketing:voucher:save')]
    public function voucherSave(): array
    {
        $data = [
            'name' => $this->requireStr('name'),
            'campaign_id' => $this->intInput('campaignId'),
            'voucher_type' => $this->strInput('voucherType', 'fixed'),
            'value' => $this->floatInput('value'),
            'value_display' => mb_substr($this->strInput('valueDisplay'), 0, 50),
            'status' => $this->intInput('status', 1),
            'start_date' => $this->strInput('startDate') ?: null,
            'end_date' => $this->strInput('endDate') ?: null,
            'quantity' => max(0, $this->intInput('quantity')),
            'min_spend' => max(0, $this->intInput('minSpend')),
            'per_user_limit' => max(0, $this->intInput('perUserLimit')),
            'total_redemption_limit' => max(0, $this->intInput('totalRedemptionLimit')),
            'merchant_scope' => $this->strInput('merchantScope', 'all'),
            'merchant_count' => $this->intInput('merchantCount'),
        ];
        return $this->saveTable('marketing_voucher', $data);
    }

    #[Permission('marketing:voucher:save')]
    public function voucherDelete(): array
    {
        return $this->softDelete('marketing_voucher');
    }

    // ── 促销码 ─────────────────────────────────────────────────

    #[Permission('marketing:promocode:list')]
    public function codes(): array
    {
        return $this->listTable('marketing_promo_code');
    }

    #[Permission('marketing:promocode:save')]
    public function codeSave(): array
    {
        $data = [
            'name' => $this->strInput('name'),
            'discount_type' => $this->strInput('discountType', 'percentage'),
            'discount_value' => $this->floatInput('discountValue'),
            'discount_display' => mb_substr($this->strInput('discountDisplay'), 0, 50),
            'status' => $this->intInput('status', 1),
            'start_date' => $this->strInput('startDate') ?: null,
            'end_date' => $this->strInput('endDate') ?: null,
            'usage_limit' => $this->intInput('usageLimit'),
            'per_user_limit' => $this->intInput('perUserLimit'),
            'min_spend' => $this->intInput('minSpend'),
            'stackable' => $this->intInput('stackable') === 1 ? 1 : 0,
            'merchant_scope' => $this->strInput('merchantScope', 'all'),
            'merchant_count' => $this->intInput('merchantCount'),
        ];
        $id = $this->intInput('id');
        if ($id > 0) {
            return $this->saveTable('marketing_promo_code', $data);
        }
        $code = strtoupper($this->requireStr('code'));
        if (! preg_match('/^[A-Z0-9_-]{3,32}$/D', $code)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Use 3 to 32 letters, numbers, underscores or hyphens.');
        }
        if (Db::table('marketing_promo_code')->where('code', $code)->exists()) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, '该促销码已存在');
        }
        $data['code'] = $code;
        $data['site_id'] = AdminContext::isSuper() ? $this->intInput('siteId') : AdminContext::siteId();
        $data['created_by'] = AdminContext::adminName() ?: 'Admin';
        $data = $this->bindCode($data);
        $id = (int) Db::table('marketing_promo_code')->insertGetId($data);
        return Result::success(['id' => $id], '已保存');
    }

    #[Permission('marketing:promocode:save')]
    public function codeDelete(): array
    {
        return $this->softDelete('marketing_promo_code');
    }

    // ── 新客奖励 ───────────────────────────────────────────────

    #[Permission('marketing:welcome:list')]
    public function welcomes(): array
    {
        return $this->listTable('marketing_welcome_reward');
    }

    #[Permission('marketing:welcome:list')]
    public function welcomeGrants(): array
    {
        $id = $this->requireId();
        $reward = Db::table('marketing_welcome_reward')->where('id', $id)->first();
        if (! $reward) {
            throw new BusinessException(ErrorCode::NOT_FOUND);
        }
        $this->assertSiteScope((int) $reward->site_id);
        [$page, $size] = $this->pageParams();
        $query = Db::table('marketing_welcome_reward_grant as g')->where('g.reward_id', $id)
            ->join('marketing_coupon_receive as r', 'r.id', '=', 'g.receive_id');
        $total = (clone $query)->count();
        $list = $query->orderByDesc('g.id')->forPage($page, $size)
            ->get(['g.id', 'g.user_id', 'g.order_id', 'g.receive_id', 'g.created_at', 'r.status', 'r.valid_end', 'r.used_time'])->all();
        return Result::page($list, $total, $page, $size);
    }

    #[Permission('marketing:welcome:save')]
    public function welcomeSave(): array
    {
        $type = $this->strInput('rewardType', 'new_user');
        if (! in_array($type, ['new_user', 'registration', 'first_booking'], true)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Invalid welcome reward type.');
        }
        $data = [
            'name' => $this->requireStr('name'),
            'reward_type' => $type,
            'discount_type' => $this->strInput('discountType', 'fixed'),
            'discount_value' => $this->floatInput('discountValue'),
            'discount_display' => mb_substr($this->strInput('discountDisplay'), 0, 50),
            'status' => $this->intInput('status', 1),
            'validity_days' => max(1, min(3650, $this->intInput('validityDays', 30))),
            'usage_limit' => max(0, $this->intInput('usageLimit')),
            'min_spend' => max(0, $this->intInput('minSpend')),
        ];
        return $this->saveTable('marketing_welcome_reward', $data);
    }

    #[Permission('marketing:welcome:save')]
    public function welcomeDelete(): array
    {
        return $this->softDelete('marketing_welcome_reward');
    }

    // ── 通用助手 ───────────────────────────────────────────────

    private function listTable(string $table): array
    {
        [$page, $pageSize] = $this->pageParams();
        $query = Db::table($table)->whereNull('deleted_at');
        if ($table === 'marketing_promo_code') {
            $query->whereNotIn('coupon_id', Db::table('marketing_coupon')->where('created_by_merchant_admin', '>', 0)->select('id'));
        }
        $this->applySiteScope($query);
        $status = $this->input('status');
        if ($status !== null && $status !== '') {
            $query->where('status', (int) $status);
        }
        if (($kw = $this->strInput('keyword')) !== '') {
            $query->where('name', 'like', "%{$kw}%");
        }
        $total = (clone $query)->count();
        $list = $query->orderByDesc('id')->forPage($page, $pageSize)->get()
            ->map(static fn ($r) => (array) $r)->all();
        return Result::page($list, $total, $page, $pageSize);
    }

    private function saveTable(string $table, array $data): array
    {
        $id = $this->intInput('id');
        if ($id > 0) {
            $this->updateScoped($table, $id, $data);
        } else {
            $data['site_id'] = AdminContext::isSuper() ? $this->intInput('siteId') : AdminContext::siteId();
            $data['created_by'] = AdminContext::adminName() ?: 'Admin';
            if ($table === 'marketing_voucher') {
                return Db::transaction(function () use ($table, $data): array {
                    $data = $this->bindVoucher($data);
                    return Result::success(['id' => (int) Db::table($table)->insertGetId($data)], '已保存');
                });
            }
            if ($table === 'marketing_welcome_reward') {
                return Db::transaction(function () use ($table, $data): array {
                    $data = $this->bindWelcome($data);
                    return Result::success(['id' => (int) Db::table($table)->insertGetId($data)], '已保存');
                });
            }
            $id = (int) Db::table($table)->insertGetId($data);
        }
        return Result::success(['id' => $id], '已保存');
    }

    private function softDelete(string $table): array
    {
        $this->updateScoped($table, $this->requireId(), ['deleted_at' => date('Y-m-d H:i:s')]);
        return Result::success(null, '已删除');
    }

    private function updateScoped(string $table, int $id, array $data): void
    {
        Db::transaction(function () use ($table, $id, $data) {
            if (in_array($table, ['marketing_voucher', 'marketing_welcome_reward'], true)
                && ! array_key_exists('deleted_at', $data) && $this->intInput('couponId') > 0) {
                // Match the consumer claim lock order. Existing bindings cannot switch templates.
                Db::table('marketing_coupon')->where('id', $this->intInput('couponId'))->lockForUpdate()->first(['id']);
            }
            $query = Db::table($table)->where('id', $id)->whereNull('deleted_at');
            $row = (clone $query)->lockForUpdate()->first();
            if (! $row) {
                throw new BusinessException(ErrorCode::NOT_FOUND);
            }
            $this->assertSiteScope((int) $row->site_id);
            if ($table === 'marketing_promo_code' && $row->coupon_id > 0
                && Db::table('marketing_coupon')->where('id', $row->coupon_id)->where('created_by_merchant_admin', '>', 0)->exists()) {
                throw new BusinessException(ErrorCode::FORBIDDEN, 'Merchant promotion codes are read-only.');
            }
            if ($table === 'marketing_promo_code' && ! array_key_exists('deleted_at', $data)) {
                $data = $this->bindCode($data, $row);
            }
            if ($table === 'marketing_voucher' && ! array_key_exists('deleted_at', $data)) {
                $data = $this->bindVoucher($data, $row);
            }
            if ($table === 'marketing_welcome_reward' && ! array_key_exists('deleted_at', $data)) {
                $data = $this->bindWelcome($data, $row);
            }
            $query->update($data);
        });
    }

    private function bindWelcome(array $data, ?object $existing = null): array
    {
        $couponId = $this->intInput('couponId', (int) ($existing->coupon_id ?? 0));
        if ($existing?->coupon_id && $couponId !== (int) $existing->coupon_id) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, 'A welcome reward must keep its original coupon template.');
        }
        if ($couponId <= 0) {
            if ((int) $data['status'] === 1) {
                throw new BusinessException(ErrorCode::PARAM_ERROR, 'Select a dedicated coupon template before enabling the welcome reward.');
            }
            return $data;
        }
        if (! $existing?->coupon_id) {
            $coupon = Db::table('marketing_coupon')->where('id', $couponId)->whereNull('deleted_at')
                ->where('created_by_merchant_admin', 0)->where('status', 0)->lockForUpdate()->first();
            if (! $coupon || Db::table('marketing_coupon_receive')->where('coupon_id', $couponId)->exists()
                || Db::table('marketing_welcome_reward')->where('coupon_id', $couponId)->exists()
                || Db::table('marketing_voucher')->where('coupon_id', $couponId)->exists()) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Select a dedicated, unpublished platform coupon template.');
            }
            $this->assertSiteScope((int) $coupon->site_id);
            $siteId = (int) ($existing->site_id ?? $data['site_id']);
            if ($siteId !== 0 && $siteId !== (int) $coupon->site_id) {
                throw new BusinessException(ErrorCode::NO_DATA_PERMISSION);
            }
            $data['site_id'] = $coupon->site_id;
            $data['coupon_id'] = $couponId;
        }
        return $data;
    }

    private function bindVoucher(array $data, ?object $existing = null): array
    {
        $couponId = $this->intInput('couponId', (int) ($existing->coupon_id ?? 0));
        if ($existing?->coupon_id && $couponId !== (int) $existing->coupon_id) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, 'A voucher must keep its original coupon template.');
        }
        if ($couponId <= 0) {
            if (in_array((int) $data['status'], [1, 4], true)) {
                throw new BusinessException(ErrorCode::PARAM_ERROR, 'Select a coupon template before issuing the voucher.');
            }
            return $data;
        }
        $siteId = (int) ($existing->site_id ?? $data['site_id']);
        if (! $existing?->coupon_id) {
            $coupon = Db::table('marketing_coupon')->where('id', $couponId)->whereNull('deleted_at')
                ->where('created_by_merchant_admin', 0)->where('status', 0)->lockForUpdate()->first();
            if (! $coupon || Db::table('marketing_voucher')->where('coupon_id', $couponId)->exists()
                || Db::table('marketing_welcome_reward')->where('coupon_id', $couponId)->exists()) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Select an unpublished platform coupon template reserved for this voucher.');
            }
            $this->assertSiteScope((int) $coupon->site_id);
            if ($siteId !== 0 && $siteId !== (int) $coupon->site_id) {
                throw new BusinessException(ErrorCode::NO_DATA_PERMISSION);
            }
            $siteId = (int) $coupon->site_id;
            $data['site_id'] = $siteId;
            $data['coupon_id'] = $couponId;
        }
        if ($data['start_date'] && $data['end_date'] && $data['start_date'] > $data['end_date']) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Voucher dates are reversed.');
        }
        if ($data['quantity'] > 0 && $data['quantity'] < (int) ($existing->claimed ?? 0)) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Voucher limits cannot invalidate existing claims.');
        }
        $merchants = $data['merchant_scope'] === 'selected' ? $this->voucherIds('merchantIds', $existing?->merchant_ids) : [];
        if ($data['merchant_scope'] === 'selected' && ($merchants === [] || Db::table('merchant_info')
                ->where('site_id', $siteId)->whereNull('deleted_at')->where('status', 3)->whereIn('id', $merchants)->count() !== count($merchants))) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Select participating merchants belonging to the voucher site.');
        }
        $levels = $this->voucherIds('memberLevelIds', $existing?->member_level_ids);
        if ($levels !== [] && Db::table('user_member_level')->where('site_id', $siteId)->whereNull('deleted_at')
                ->whereIn('id', $levels)->count() !== count($levels)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Select member levels belonging to the voucher site.');
        }
        $data['merchant_ids'] = $merchants === [] ? null : json_encode($merchants);
        $data['merchant_count'] = count($merchants);
        $data['member_level_ids'] = $levels === [] ? null : json_encode($levels);
        return $data;
    }

    private function voucherIds(string $field, ?string $stored): array
    {
        $value = $this->input($field, json_decode($stored ?? '[]', true));
        return is_array($value) ? array_values(array_unique(array_map('intval', $value))) : [];
    }

    private function bindCode(array $data, ?object $existing = null): array
    {
        $couponId = $this->intInput('couponId', (int) ($existing->coupon_id ?? 0));
        $oldCampaign = (int) ($existing->campaign_id ?? 0);
        $campaignId = max(0, $this->intInput('campaignId', $oldCampaign));
        $couponChanged = $couponId !== (int) ($existing->coupon_id ?? 0);
        if (($couponChanged || $campaignId !== $oldCampaign) && (int) ($existing->usage_count ?? 0) > 0) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, 'A redeemed code must keep its original campaign and coupon template.');
        }
        $data['campaign_id'] = $campaignId;
        if ($couponId <= 0) {
            if ((int) $data['status'] === 1 || $campaignId !== 0) {
                throw new BusinessException(ErrorCode::PARAM_ERROR, 'Select a coupon template before enabling a promo code.');
            }
            $data['coupon_id'] = 0;
            return $data;
        }
        if (! $couponChanged && $campaignId === $oldCampaign) {
            return $data;
        }
        $coupon = Db::table('marketing_coupon')->where('id', $couponId)->whereNull('deleted_at')
            ->where('created_by_merchant_admin', 0)->first(['id', 'site_id']);
        if (! $coupon) {
            throw new BusinessException(ErrorCode::NOT_FOUND, 'Platform coupon template not found.');
        }
        $this->assertSiteScope((int) $coupon->site_id);
        $siteId = (int) ($existing->site_id ?? $data['site_id']);
        if ($siteId !== 0 && $siteId !== (int) $coupon->site_id) {
            throw new BusinessException(ErrorCode::NO_DATA_PERMISSION);
        }
        if ($campaignId > 0 && ! Db::table('marketing_campaign')->where('id', $campaignId)
            ->whereIn('site_id', [0, (int) $coupon->site_id])->whereNull('deleted_at')
            ->whereRaw('JSON_CONTAINS(COALESCE(coupon_ids, JSON_ARRAY()), ?)', [json_encode($couponId)])->exists()) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Select a coupon template linked to the selected campaign and site.');
        }
        // A formerly global unbound code becomes visible only at the selected template's site.
        $data['site_id'] = (int) $coupon->site_id;
        $data['coupon_id'] = $couponId;
        return $data;
    }
}

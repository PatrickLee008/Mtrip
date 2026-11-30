<?php

declare(strict_types=1);

namespace App\Controller\Admin;

use App\Controller\AbstractController;
use App\Service\CampaignFunding;
use Hyperf\DbConnection\Db;
use Mtrip\Shared\Annotation\Permission;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Context\AdminContext;
use Mtrip\Shared\Exception\BusinessException;
use Mtrip\Shared\Support\Result;

class CampaignFundingController extends AbstractController
{
    #[Permission(['marketing:campaign:list', 'marketing:campaign:save', 'marketing:campaign:funding-review'])]
    public function budget(): array
    {
        return Result::success(CampaignFunding::budget($this->budgetSite()));
    }

    #[Permission('marketing:campaign:funding-review')]
    public function saveBudget(): array
    {
        $site = $this->budgetSite();
        $amount = $this->amount(allowZero: true);
        Db::transaction(function () use ($site, $amount) {
            $pool = $this->lockBudget($site);
            if ($amount < (int) $pool->reserved_cents) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, 'The budget cannot be reduced below committed funding.');
            }
            if ($amount === (int) $pool->total_cents) {
                return;
            }
            Db::table('marketing_campaign_budget')->where('site_id', $site)->update(['total_cents' => $amount]);
            Db::table('marketing_campaign_budget_change')->insert(['site_id' => $site, 'admin_id' => AdminContext::adminId(),
                'previous_cents' => $pool->total_cents, 'total_cents' => $amount]);
        });
        return $this->budget();
    }

    #[Permission(['marketing:campaign:list', 'marketing:campaign:save', 'marketing:campaign:funding-review'])]
    public function index(): array
    {
        [$page, $size] = $this->pageParams();
        $query = Db::table('marketing_campaign_funding_request as r')->where('r.site_id', $this->budgetSite());
        $total = (clone $query)->count();
        $list = $query->orderByDesc('r.id')->forPage($page, $size)->get(['r.*',
            Db::raw("(CASE r.target_type WHEN 'coupon' THEN (SELECT c.coupon_name FROM marketing_coupon c WHERE c.id=r.target_id)
                WHEN 'longstay' THEN (SELECT CONCAT(p.store_name, ' · #', l.id) FROM marketing_longstay_tier l JOIN merchant_store p ON p.id=l.property_id WHERE l.id=r.target_id)
                ELSE (SELECT c.title FROM marketing_campaign c WHERE c.id=r.target_id) END) AS target_title"),
        ])->all();
        return Result::page($list, $total, $page, $size);
    }

    #[Permission(['marketing:campaign:save', 'marketing:coupon:edit', 'marketing:longstay:save'])]
    public function requestFunding(): array
    {
        $type = $this->strInput('targetType');
        $permission = match ($type) {
            'campaign' => 'marketing:campaign:save',
            'coupon' => 'marketing:coupon:edit',
            'longstay' => 'marketing:longstay:save',
            default => throw new BusinessException(ErrorCode::PARAM_ERROR),
        };
        if (! AdminContext::hasPermission($permission)) {
            throw new BusinessException(ErrorCode::FORBIDDEN);
        }
        $targetId = $this->requireId('targetId');
        $amount = $this->amount();
        $reason = mb_substr($this->requireStr('reason'), 0, 500);
        $id = Db::transaction(function () use ($type, $targetId, $amount, $reason): int {
            $target = $this->lockTarget($type, $targetId);
            if (! CampaignFunding::requiresApproval($target, $type) || ! in_array((int) $target['status'], [0, 2], true)) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Funding requests require an unpublished platform-funded or co-funded offer.');
            }
            $terms = CampaignFunding::terms($target, $type);
            $hash = hash('sha256', $terms);
            $existing = Db::table('marketing_campaign_funding_request')->where('target_type', $type)->where('target_id', $targetId)
                ->where('terms_hash', $hash)->whereIn('status', [0, 1])->first();
            if ($existing) {
                if ((int) $existing->status === 0 && (int) $existing->amount_cents === $amount
                    && (int) $existing->requested_by === AdminContext::adminId() && $existing->request_reason === $reason) {
                    return (int) $existing->id;
                }
                throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Funding for these terms has already been requested or approved.');
            }
            return (int) Db::table('marketing_campaign_funding_request')->insertGetId([
                'site_id' => $target['site_id'], 'target_type' => $type, 'target_id' => $targetId, 'terms_hash' => $hash, 'terms' => $terms,
                'amount_cents' => $amount, 'requested_by' => AdminContext::adminId(), 'request_reason' => $reason,
            ]);
        });
        return Result::success(['id' => $id]);
    }

    #[Permission('marketing:campaign:funding-review')]
    public function decide(): array
    {
        $id = $this->requireId();
        $status = match ($this->requireStr('action')) {
            'approve' => 1,
            'reject' => 2,
            default => throw new BusinessException(ErrorCode::PARAM_ERROR),
        };
        $reason = mb_substr($this->strInput('reason'), 0, 500);
        Db::transaction(function () use ($id, $status, $reason) {
            $query = Db::table('marketing_campaign_funding_request')->where('id', $id);
            $initial = (clone $query)->first();
            if (! $initial) {
                throw new BusinessException(ErrorCode::NOT_FOUND);
            }
            $this->assertSiteScope((int) $initial->site_id);
            $type = $initial->target_type;
            $target = $this->lockTarget($type, (int) $initial->target_id, includeArchived: $status === 2);
            $request = (clone $query)->lockForUpdate()->first();
            if ((int) $request->requested_by === AdminContext::adminId()) {
                throw new BusinessException(ErrorCode::FORBIDDEN, 'A different administrator must decide the funding request.');
            }
            if ((int) $request->status === $status) {
                return;
            }
            if ((int) $request->status !== 0) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Funding was already decided.');
            }
            if ($status === 1) {
                if (! hash_equals($request->terms_hash, hash('sha256', CampaignFunding::terms($target, $type)))) {
                    throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Campaign terms changed. Submit a funding request for the current terms.');
                }
                $pool = $this->lockBudget((int) $request->site_id);
                $available = (int) $pool->total_cents - (int) $pool->reserved_cents;
                if ((int) $request->amount_cents > $available) {
                    throw new BusinessException(ErrorCode::DATA_CONFLICT, 'The request exceeds available platform funding.');
                }
                Db::table('marketing_campaign_budget')->where('site_id', $request->site_id)
                    ->increment('reserved_cents', (int) $request->amount_cents);
            }
            $query->update(['status' => $status, 'decided_by' => AdminContext::adminId(), 'decided_at' => gmdate('Y-m-d H:i:s'),
                'decision_reason' => $reason]);
        });
        return Result::success();
    }

    private function budgetSite(): int
    {
        return AdminContext::scopeSiteId(max(0, $this->intInput('siteId'))) ?? 0;
    }

    private function amount(bool $allowZero = false): int
    {
        $amount = $this->strInput('amount');
        if (! preg_match('/^([0-9]{1,10})(?:\.([0-9]{1,2}))?$/D', $amount, $matches)) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Enter an amount with up to two decimal places.');
        }
        $cents = (int) $matches[1] * 100 + (int) str_pad($matches[2] ?? '', 2, '0');
        if (! $allowZero && $cents === 0) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Funding must be greater than zero.');
        }
        return $cents;
    }

    private function lockBudget(int $site): object
    {
        Db::table('marketing_campaign_budget')->insertOrIgnore(['site_id' => $site]);
        return Db::table('marketing_campaign_budget')->where('site_id', $site)->lockForUpdate()->first();
    }

    private function lockTarget(string $type, int $id, bool $includeArchived = false): array
    {
        $table = match ($type) {
            'campaign' => 'marketing_campaign',
            'coupon' => 'marketing_coupon',
            'longstay' => 'marketing_longstay_tier',
        };
        $query = Db::table($table)->where('id', $id);
        if ($type === 'coupon') {
            $query->where('created_by_merchant_admin', 0);
        }
        if (! $includeArchived) {
            $query->whereNull('deleted_at');
        }
        $row = $query->lockForUpdate()->first();
        if (! $row) {
            throw new BusinessException(ErrorCode::NOT_FOUND);
        }
        $this->assertSiteScope((int) $row->site_id);
        return (array) $row;
    }
}

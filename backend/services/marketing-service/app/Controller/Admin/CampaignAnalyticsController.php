<?php

declare(strict_types=1);

namespace App\Controller\Admin;

use App\Controller\AbstractController;
use DateTimeImmutable;
use Hyperf\DbConnection\Db;
use Mtrip\Shared\Annotation\Permission;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Context\AdminContext;
use Mtrip\Shared\Exception\BusinessException;
use Mtrip\Shared\Support\Result;

class CampaignAnalyticsController extends AbstractController
{
    #[Permission('marketing:campaign:list')]
    public function overview(): array
    {
        $start = $this->day('startDate', gmdate('Y-m-d', strtotime('-29 days')));
        $end = $this->day('endDate', gmdate('Y-m-d'));
        if ($start > $end) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'The end date must be on or after the start date.');
        }
        $query = Db::table('marketing_promotion_impression as e')->join('marketing_campaign as c', 'c.id', '=', 'e.campaign_id')
            ->whereBetween('e.stat_date', [$start, $end]);
        $site = AdminContext::scopeSiteId($this->intInput('siteId'));
        if (! AdminContext::isSuper() || $site > 0) {
            $query->where('e.site_id', $site);
        }
        if (($campaign = $this->intInput('campaignId')) > 0) {
            $query->where('e.campaign_id', $campaign);
        }
        $counts = static fn ($row): array => ['impressions' => (int) $row->impressions, 'clicks' => (int) $row->clicks,
            'ctr' => (int) $row->impressions > 0 ? round(100 * (int) $row->clicks / (int) $row->impressions, 2) : null];
        $totals = $counts((clone $query)->selectRaw('COALESCE(SUM(e.impressions),0) AS impressions, COALESCE(SUM(e.clicks),0) AS clicks')->first());
        $sources = $query->groupBy('e.campaign_id', 'c.title', 'e.source')->orderBy('e.campaign_id')->orderBy('e.source')
            ->selectRaw('e.campaign_id, c.title, e.source, SUM(e.impressions) AS impressions, SUM(e.clicks) AS clicks')
            ->get()->map(static fn ($row) => $counts($row) + [
                'campaign_id' => (int) $row->campaign_id, 'title' => $row->title, 'source' => $row->source,
            ])->all();
        $receipts = Db::table('marketing_coupon_receive as r')->where('r.campaign_id', '>', 0);
        if (! AdminContext::isSuper() || $site > 0) {
            $receipts->where('r.site_id', $site);
        }
        if ($campaign > 0) {
            $receipts->where('r.campaign_id', $campaign);
        }
        $startAt = $start . ' 00:00:00';
        $endAt = $end . ' 23:59:59';
        $claims = (clone $receipts)->whereBetween('r.created_at', [$startAt, $endAt])->count();
        $orders = $receipts->join('order_main as o', 'o.coupon_id', '=', 'r.id')->whereNull('o.deleted_at')
            ->whereColumn('o.site_id', 'r.site_id')->whereBetween('o.created_at', [$startAt, $endAt]);
        $bookings = (clone $orders)->count();
        $completed = $orders->where(static function ($q) {
            $q->where(static fn ($q) => $q->where('o.order_type', 1)->where('o.booking_status', 4))
                ->orWhere(static fn ($q) => $q->where('o.order_type', '<>', 1)->whereIn('o.order_status', [2, 3]));
        })->count();
        return Result::success($totals + ['sources' => $sources, 'startDate' => $start, 'endDate' => $end,
            'claims' => $claims, 'bookings' => $bookings, 'completedBookings' => $completed]);
    }

    private function day(string $key, string $default): string
    {
        $value = $this->strInput($key, $default);
        $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
        if (! $parsed || $parsed->format('Y-m-d') !== $value) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'Use YYYY-MM-DD dates.');
        }
        return $value;
    }
}

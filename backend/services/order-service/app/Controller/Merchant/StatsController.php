<?php

declare(strict_types=1);

namespace App\Controller\Merchant;

use App\Constants\BookingConst;
use App\Controller\Admin\AbstractAdminController;
use DateTimeImmutable;
use DateTimeZone;
use Hyperf\DbConnection\Db;
use Mtrip\Shared\Context\MerchantContext;
use Mtrip\Shared\Support\MaskHelper;
use Mtrip\Shared\Support\Result;

/**
 * 商户端经营看板统计(Merchant App M5)。
 * 酒店经营数据统一由 MerchantContext::scopePropertyIds() 强制裁剪。
 */
class StatsController extends AbstractAdminController
{
    /** 工作台聚合:KPI / 趋势 / 物业表现 / 今日运营 */
    public function dashboard(): array
    {
        $propertyIds = $this->scopePropertyIds();
        $site = Db::connection('system')->table('sys_site')->where('id', MerchantContext::siteId())
            ->first(['currency', 'timezone']);
        // 只有商户 Web 首页请求站点自然日。收益页和旧 App 保留原有 UTC 区间。
        $siteWeek = $this->strInput('period') === 'siteWeek';
        try {
            $zone = new DateTimeZone($siteWeek ? ($site->timezone ?? 'UTC') : 'UTC');
        } catch (\Exception) {
            $zone = new DateTimeZone('UTC');
        }
        $now = new DateTimeImmutable('now', $zone);
        $today = $now->format('Y-m-d');
        [$startDate, $endDate] = $siteWeek ? [$now->modify('-6 days')->format('Y-m-d'), $today] : $this->dateRange($today);
        $todayUtc = self::utcWindow($today, $today, $zone);
        $rangeUtc = self::utcWindow($startDate, $endDate, $zone);

        $todayOrders = Db::table('order_main')
            ->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())
            ->where('order_type', 1)
            ->whereIn('property_id', $propertyIds)
            ->whereBetween('created_at', $todayUtc);

        $paidToday = Db::table('order_main')
            ->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())
            ->where('order_type', 1)
            ->whereIn('property_id', $propertyIds)
            ->whereIn('order_status', [1, 2, 3])
            ->whereBetween('pay_time', $todayUtc);

        $pendingSettle = Db::table('finance_merchant_settle')
            ->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())
            ->whereIn('property_id', $propertyIds)
            ->whereIn('status', [0, 1]);

        // 首页使用今日快照，收益页和 App 仍使用所选区间的日均值。
        $fortnight = $this->occupancyWindow($propertyIds, date('Y-m-d', strtotime("{$today} -13 days")), $today);
        $inventory = $fortnight['lastDay'];
        $recent = array_slice($fortnight['trend'], -7);
        $prior = $this->occupancyAverage(array_slice($fortnight['trend'], 0, 7));
        $average = $this->occupancyAverage($recent);
        $occupancyTrend = $startDate === $recent[0]['date'] && $endDate === $today
            ? $recent : $this->occupancyWindow($propertyIds, $startDate, $endDate)['trend'];
        $currency = (string) ($site->currency ?? '');
        $roomCurrencies = array_unique(array_filter(array_column($inventory, 'currency')));
        if (count($roomCurrencies) === 1) {
            $currency = reset($roomCurrencies);
        }
        $settlementCurrency = Db::table('merchant_account')->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())->whereIn('merchant_id', MerchantContext::scopeMerchantIds() ?: [-1])
            ->where('currency', '<>', '')->orderByDesc('is_default')->orderBy('id')->value('currency');
        $properties = $this->propertyPerformance($propertyIds, $todayUtc, $inventory, $currency);
        $arrivals = $this->guestFlow($propertyIds, 'use_date', $today, 3);
        $departures = $this->guestFlow($propertyIds, 'end_date', $today, 4);

        return Result::success([
            'currency' => $currency,
            'settlementCurrency' => $settlementCurrency ?: $currency,
            'updatedAt' => gmdate('Y-m-d H:i:s', $now->getTimestamp()),
            ...($siteWeek ? [
                'siteUpdatedAt' => $now->format(DATE_ATOM),
                'refreshAfterSeconds' => $now->modify('tomorrow')->getTimestamp() - $now->getTimestamp(),
            ] : []),
            'startDate' => $startDate,
            'endDate' => $endDate,
            'kpi' => [
                'totalPropertyCount' => count($properties),
                'totalRooms' => array_sum(array_column($inventory, 'total')),
                'availableRooms' => array_sum(array_column($inventory, 'available')),
                'occupancyToday' => $recent[6]['occupancyRate'],
                'pendingBookingCount' => Db::table('order_main')->whereNull('deleted_at')
                    ->where('site_id', MerchantContext::siteId())->where('order_type', 1)
                    ->whereIn('property_id', $propertyIds)->where('booking_status', BookingConst::STATUS_PENDING_PAYMENT)->count(),
                'todayBookingCount' => (clone $todayOrders)->count(),
                'todayCheckInCount' => $this->dateOrderCount($propertyIds, 'use_date', $today),
                'todayCheckOutCount' => $this->dateOrderCount($propertyIds, 'end_date', $today),
                'currentGuestCount' => $this->currentGuestCount($propertyIds, $today),
                // 区间日均入住率；无库存时为 null
                'occupancyRate' => $this->occupancyAverage($occupancyTrend),
                // 近 7 日均值 − 前 7 日均值(百分点)
                'occupancyWeekDelta' => $average === null || $prior === null ? null : round($average - $prior, 1),
                'todayArrivalGuestCount' => $arrivals['guests'],
                'todayArrivalGroupCount' => $arrivals['groups'],
                'todayArrivalRemainingCount' => $arrivals['pending'],
                'todayDepartureGuestCount' => $departures['guests'],
                'todayDepartureGroupCount' => $departures['groups'],
                'todayDeparturePendingCount' => $departures['pending'],
                'syncErrorCount' => $this->syncErrorCount($propertyIds, $rangeUtc),
                'revenueToday' => round((float) (clone $paidToday)->sum('pay_amount'), 2),
                'pendingConfirmationCount' => $this->pendingConfirmationCount($propertyIds),
                'pendingSettleAmount' => round((float) (clone $pendingSettle)->sum('settle_amount'), 2),
                'activePromotionCount' => $this->activePromotionCount($propertyIds),
            ],
            'trend' => $this->trend($propertyIds, $startDate, $endDate, $rangeUtc, $zone),
            'occupancyTrend' => $occupancyTrend,
            'roomTypePerformance' => $this->roomTypePerformance($propertyIds, $rangeUtc),
            'propertyPerformance' => $properties,
            'todayOperations' => $this->todayOperations($propertyIds, $today, $todayUtc, $currency),
            'recentBookings' => $this->recentBookings($propertyIds),
            'alerts' => $this->alerts(),
        ]);
    }

    private function scopePropertyIds(): array
    {
        return MerchantContext::scopePropertyIds() ?: [-1];
    }

    // 入住日和库存日期直接使用站点日历，订单创建、支付和日志时间才需要转换为 UTC。
    private static function utcWindow(string $start, string $end, DateTimeZone $zone): array
    {
        if ($zone->getName() === 'UTC') {
            return ["{$start} 00:00:00", "{$end} 23:59:59"];
        }
        return [
            gmdate('Y-m-d H:i:s', (new DateTimeImmutable($start, $zone))->getTimestamp()),
            gmdate('Y-m-d H:i:s', (new DateTimeImmutable($end, $zone))->modify('tomorrow')->getTimestamp() - 1),
        ];
    }

    private function dateRange(string $today): array
    {
        $end = $this->strInput('endDate', $today);
        if (! preg_match('/^\d{4}-\d{2}-\d{2}$/', $end)) {
            $end = $today;
        }
        $start = $this->strInput('startDate', date('Y-m-d', strtotime("{$end} -6 days")));
        if (! preg_match('/^\d{4}-\d{2}-\d{2}$/', $start)) {
            $start = date('Y-m-d', strtotime("{$end} -6 days"));
        }
        if ($start > $end) {
            [$start, $end] = [$end, $start];
        }
        return [$start, $end];
    }

    private function dateOrderCount(array $propertyIds, string $column, string $date): int
    {
        return Db::table('order_main')
            ->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())->where('order_type', 1)
            ->whereIn('property_id', $propertyIds)
            ->whereIn('order_status', [1, 2, 3])
            ->where($column, $date)
            ->count();
    }

    private function currentGuestCount(array $propertyIds, string $date): int
    {
        return Db::table('order_main')
            ->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())->where('order_type', 1)
            ->whereIn('property_id', $propertyIds)
            ->whereIn('order_status', [1, 2])
            ->where('use_date', '<=', $date)
            ->where(static function ($query) use ($date) {
                $query->whereNull('end_date')->orWhere('end_date', '>', $date);
            })
            ->count();
    }

    private function pendingConfirmationCount(array $propertyIds): int
    {
        return Db::table('order_main')
            ->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())->where('order_type', 1)
            ->whereIn('property_id', $propertyIds)
            ->where('order_status', 1)
            ->count();
    }

    private function activePromotionCount(array $propertyIds): int
    {
        $now = date('Y-m-d H:i:s');
        return Db::table('marketing_coupon')
            ->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())
            ->whereRaw('JSON_OVERLAPS(COALESCE(property_ids, JSON_ARRAY()), ?)', [json_encode($propertyIds)])
            ->where('status', 1)
            ->where(static function ($query) use ($now) {
                $query->where('valid_type', 2)
                    ->orWhere(static function ($q) use ($now) {
                        $q->where('valid_type', 1)
                            ->where('valid_start', '<=', $now)
                            ->where('valid_end', '>=', $now);
                    });
            })
            ->count();
    }

    /** 按站点的逐日边界分组，涵盖夏令时切换，不依赖 MySQL 安装时区表。 */
    private static function trendDay(string $column, string $startDate, DateTimeZone $zone): array
    {
        if ($zone->getName() === 'UTC') {
            return ["DATE({$column})", []];
        }
        $day = new DateTimeImmutable($startDate, $zone);
        $sql = 'CASE';
        $bindings = [];
        for ($i = 0; $i < 6; ++$i) {
            $next = $day->modify('tomorrow');
            $sql .= " WHEN {$column} < ? THEN ?";
            $bindings[] = gmdate('Y-m-d H:i:s', $next->getTimestamp());
            $bindings[] = $day->format('Y-m-d');
            $day = $next;
        }
        $bindings[] = $day->format('Y-m-d');
        return [$sql . ' ELSE ? END', $bindings];
    }

    private function trend(array $propertyIds, string $startDate, string $endDate, array $rangeUtc, DateTimeZone $zone): array
    {
        [$payDay, $payBindings] = self::trendDay('pay_time', $startDate, $zone);
        [$createdDay, $createdBindings] = self::trendDay('created_at', $startDate, $zone);
        $rows = Db::table('order_main')
            ->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())->where('order_type', 1)
            ->whereIn('property_id', $propertyIds)
            ->whereIn('order_status', [1, 2, 3])
            ->whereBetween('pay_time', $rangeUtc)
            ->groupBy('day')
            ->selectRaw("{$payDay} AS day, COUNT(*) AS booking_count, COALESCE(SUM(pay_amount),0) AS sales_amount", $payBindings)
            ->get()->keyBy('day');

        // 首页预订趋势按创建日统计，与物业表一致。收益页 bookingCount 仍按支付日统计。
        $created = Db::table('order_main')
            ->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())->where('order_type', 1)
            ->whereIn('property_id', $propertyIds)
            ->whereBetween('created_at', $rangeUtc)
            ->groupBy('day')
            ->selectRaw("{$createdDay} AS day, COUNT(*) AS booking_count", $createdBindings)
            ->pluck('booking_count', 'day');

        $list = [];
        $cursor = strtotime($startDate);
        $end = strtotime($endDate);
        while ($cursor !== false && $cursor <= $end) {
            $day = date('Y-m-d', $cursor);
            $list[] = [
                'date' => $day,
                'bookingCount' => (int) ($rows[$day]->booking_count ?? 0),
                'createdBookingCount' => (int) ($created[$day] ?? 0),
                'salesAmount' => round((float) ($rows[$day]->sales_amount ?? 0), 2),
            ];
            $cursor = strtotime('+1 day', $cursor);
        }
        return $list;
    }

    private function propertyPerformance(array $propertyIds, array $todayUtc, array $inventory, string $currency): array
    {
        $properties = Db::table('merchant_store')
            ->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())->where('business_type', 'hotel')
            ->whereIn('id', $propertyIds)
            ->select(['id', 'store_name', 'operating_status', 'kyc_status', 'publish_status', 'content_status', 'content_approved_version'])
            ->selectRaw('(SELECT v.status FROM merchant_property_content_revision v
                WHERE v.property_id=merchant_store.id AND v.site_id=merchant_store.site_id
                ORDER BY v.version DESC, v.id DESC LIMIT 1) AS review_status')
            ->get()
            ->map(static fn ($row) => (array) $row)
            ->all();

        $bookingRows = Db::table('order_main')
            ->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())->where('order_type', 1)
            ->whereIn('property_id', $propertyIds)
            ->whereBetween('created_at', $todayUtc)
            ->groupBy('property_id')
            ->selectRaw('property_id, COUNT(*) AS cnt')
            ->pluck('cnt', 'property_id')
            ->all();

        $revenueRows = Db::table('order_main')
            ->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())->where('order_type', 1)
            ->whereIn('property_id', $propertyIds)
            ->whereIn('order_status', [1, 2, 3])
            ->whereBetween('pay_time', $todayUtc)
            ->groupBy('property_id')
            ->selectRaw('property_id, COALESCE(SUM(pay_amount),0) AS total')
            ->pluck('total', 'property_id')
            ->all();

        return array_map(static function (array $property) use ($bookingRows, $revenueRows, $inventory, $currency) {
            $id = (int) $property['id'];
            return [
                'propertyId' => $id,
                'propertyName' => (string) $property['store_name'],
                'todayBookings' => (int) ($bookingRows[$id] ?? 0),
                'occupancyRate' => $inventory[$id]['rate'] ?? null,
                'currency' => $inventory[$id]['currency'] ?: $currency,
                'publicationStatus' => self::publicationStatus($property),
                'revenueToday' => round((float) ($revenueRows[$id] ?? 0), 2),
                'status' => (int) $property['operating_status'],
            ];
        }, $properties);
    }

    /** 物业发布进度独立于营业状态。已发布的版本在下一版审核期间仍然生效。 */
    private static function publicationStatus(array $property): string
    {
        return match (true) {
            in_array((int) $property['kyc_status'], [2, 3], true) => 'review',
            (int) $property['kyc_status'] === 0 => 'draft',
            (int) $property['kyc_status'] !== 1 => 'unpublished',
            (int) $property['publish_status'] === 1 => 'published',
            (int) $property['content_approved_version'] > 0 => 'unpublished',
            (int) ($property['review_status'] ?? $property['content_status']) === 1 => 'review',
            (int) $property['content_status'] === 3 => 'unpublished',
            default => 'draft',
        };
    }

    private function todayOperations(array $propertyIds, string $today, array $todayUtc, string $currency): array
    {
        return Db::table('order_main as o')
            ->leftJoin('merchant_store as p', 'p.id', '=', 'o.property_id')
            ->leftJoin('hotel_room_type as r', static function ($join) {
                $join->on('r.id', '=', 'o.room_type_id')->on('r.site_id', '=', 'o.site_id')->on('r.property_id', '=', 'o.property_id');
            })
            ->whereNull('o.deleted_at')
            ->where('o.site_id', MerchantContext::siteId())->where('o.order_type', 1)
            ->whereIn('o.property_id', $propertyIds)
            ->where(static function ($query) use ($today, $todayUtc) {
                $query->where('o.use_date', $today)
                    ->orWhere('o.end_date', $today)
                    ->orWhereBetween('o.created_at', $todayUtc);
            })
            ->orderByDesc('o.id')
            ->limit(12)
            ->get([
                'o.id', 'o.order_no', 'o.contact_name', 'o.contact_phone', 'o.sku_name',
                'o.use_date', 'o.end_date', 'o.order_status', 'p.store_name', 'o.total_amount',
                'o.payment_status', 'o.booking_status', 'o.pay_method', 'r.currency',
            ])
            ->map(function ($row) use ($currency) {
                $row = (array) $row;
                return [
                    'orderId' => (int) $row['id'],
                    'orderNo' => (string) $row['order_no'],
                    'hotel' => (string) ($row['store_name'] ?? ''),
                    'guest' => (string) $row['contact_name'],
                    'guestPhone' => MaskHelper::mobile($this->decryptField((string) $row['contact_phone'])),
                    'room' => (string) $row['sku_name'],
                    'checkIn' => (string) ($row['use_date'] ?? ''),
                    'checkOut' => (string) ($row['end_date'] ?? ''),
                    'status' => (int) $row['order_status'],
                    'totalAmount' => round((float) $row['total_amount'], 2),
                    'currency' => $row['currency'] ?: $currency,
                    'paymentStatus' => (int) $row['payment_status'],
                    'bookingStatus' => (int) $row['booking_status'],
                    'payMethod' => (int) $row['pay_method'],
                ];
            })
            ->all();
    }

    /**
     * 按房型补齐稀疏日库存。总房量取在管房型基础库存，已售取日库存，
     * 未生成日库存的房型按在住订单间数计算；历史上只有日库存的物业沿用日库存总量。
     * 只保留末日分物业快照，趋势按组合总间数加权。
     */
    private function occupancyWindow(array $propertyIds, string $startDate, string $endDate): array
    {
        $stock = [];
        $stockRows = Db::table('goods_daily_stock')
            ->whereNull('deleted_at')->where('site_id', MerchantContext::siteId())
            ->where('sku_type', 1)->whereIn('property_id', $propertyIds)
            ->whereBetween('stock_date', [$startDate, $endDate])
            ->get(['property_id', 'sku_id', 'stock_date', 'stock_sold', 'stock_total']);
        foreach ($stockRows as $row) {
            $stock[$row->property_id][$row->stock_date][$row->sku_id] = $row;
        }

        $baseStock = $currencies = [];
        $roomTypes = Db::table('hotel_room_type')
            ->whereNull('deleted_at')->where('site_id', MerchantContext::siteId())
            ->whereIn('property_id', $propertyIds)->where('status', 1)
            ->orderBy('id')->get(['property_id', 'base_stock', 'currency']);
        foreach ($roomTypes as $room) {
            $id = (int) $room->property_id;
            $baseStock[$id] = ($baseStock[$id] ?? 0) + (int) $room->base_stock;
            $currencies[$id] ??= $room->currency;
        }
        $occupied = $this->occupiedRoomNights($propertyIds, $startDate, $endDate);
        $trend = $lastDay = [];
        $end = strtotime($endDate);
        for ($cursor = strtotime($startDate); $cursor !== false && $cursor <= $end; $cursor = strtotime('+1 day', $cursor)) {
            $day = date('Y-m-d', $cursor);
            $sold = $total = 0;
            foreach ($propertyIds as $id) {
                $daily = $stock[$id][$day] ?? [];
                $rooms = $baseStock[$id] ?? array_sum(array_column($daily, 'stock_total'));
                $used = array_sum(array_column($daily, 'stock_sold'));
                foreach ($occupied[$id][$day] ?? [] as $roomId => $quantity) {
                    // 旧订单缺少房型 ID 时无法去重，仅在整家酒店没有日库存时回退。
                    if ($daily === [] || ($roomId > 0 && ! isset($daily[$roomId]) && isset($baseStock[$id]))) {
                        $used += $quantity;
                    }
                }
                $used = min($used, $rooms);
                $sold += $used;
                $total += $rooms;
                if ($day === $endDate) {
                    $lastDay[$id] = [
                        'total' => $rooms, 'available' => $rooms - $used,
                        'rate' => $rooms > 0 ? round($used / $rooms * 100, 1) : null,
                        'currency' => $currencies[$id] ?? '',
                    ];
                }
            }
            $trend[] = ['date' => $day, 'occupancyRate' => $total > 0 ? round($sold / $total * 100, 1) : null];
        }
        return compact('trend', 'lastDay');
    }

    /** 区间内每日在住间夜数(use_date ≤ 当日 < end_date),按物业分组;用于日库存缺失时的分子 */
    private function occupiedRoomNights(array $propertyIds, string $startDate, string $endDate): array
    {
        $rows = Db::table('order_main')
            ->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())
            ->where('order_type', 1)
            ->whereIn('property_id', $propertyIds)
            ->whereIn('order_status', [1, 2, 3])
            ->where('use_date', '<=', $endDate)
            ->where(static function ($query) use ($startDate) {
                $query->whereNull('end_date')->orWhere('end_date', '>', $startDate);
            })
            ->get(['property_id', 'room_type_id', 'use_date', 'end_date', 'quantity']);

        $counts = [];
        $exclusiveEnd = date('Y-m-d', strtotime("{$endDate} +1 day"));
        foreach ($rows as $row) {
            $row = (array) $row;
            $propertyId = (int) $row['property_id'];
            $from = max($startDate, (string) $row['use_date']);
            $to = min($exclusiveEnd, $row['end_date'] ?: $exclusiveEnd);
            $roomId = (int) $row['room_type_id'];
            $qty = max(1, (int) $row['quantity']);
            $cursor = strtotime($from);
            $limit = strtotime($to);
            while ($cursor !== false && $limit !== false && $cursor < $limit) {
                $day = date('Y-m-d', $cursor);
                $counts[$propertyId][$day][$roomId] = ($counts[$propertyId][$day][$roomId] ?? 0) + $qty;
                $cursor = strtotime('+1 day', $cursor);
            }
        }
        return $counts;
    }

    /** 区间日均入住率(null 值不参与平均;全为 null 时返回 null) */
    private function occupancyAverage(array $trend): ?float
    {
        $values = [];
        foreach ($trend as $item) {
            if (($item['occupancyRate'] ?? null) !== null) {
                $values[] = (float) $item['occupancyRate'];
            }
        }
        return $values === [] ? null : round(array_sum($values) / count($values), 1);
    }

    /**
     * 今日到达 / 离店的住客数与单量。
     * 人数取 order_main.guests(AES 密文里的住客名单条数),为空(到店付/历史单)回退订单间数。
     * $doneStatus 为「已完成」的 booking_status:到达=3 已入住,离店=4 已退房。
     */
    private function guestFlow(array $propertyIds, string $column, string $date, int $doneStatus): array
    {
        $rows = Db::table('order_main')
            ->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())
            ->where('order_type', 1)
            ->whereIn('property_id', $propertyIds)
            ->whereIn('order_status', [1, 2, 3])
            ->where($column, $date)
            ->get(['guests', 'quantity', 'booking_status']);

        $guests = 0;
        $groups = 0;
        $pending = 0;
        foreach ($rows as $row) {
            $row = (array) $row;
            $guests += $this->guestCountOf($row);
            $groups++;
            if ((int) $row['booking_status'] !== $doneStatus) {
                $pending++;
            }
        }
        return ['guests' => $guests, 'groups' => $groups, 'pending' => $pending];
    }

    private function guestCountOf(array $row): int
    {
        $plain = $this->decryptField((string) ($row['guests'] ?? ''));
        if ($plain !== '') {
            $list = json_decode($plain, true);
            if (is_array($list) && $list !== []) {
                return count($list);
            }
        }
        return max(1, (int) ($row['quantity'] ?? 1));
    }

    /** 运营告警项:区间内 PMS/渠道同步失败次数(按订单归属物业收窄) */
    private function syncErrorCount(array $propertyIds, array $rangeUtc): int
    {
        return Db::table('order_sync_log as l')
            ->join('order_main as o', 'o.id', '=', 'l.order_id')
            ->whereNull('o.deleted_at')
            ->where('o.site_id', MerchantContext::siteId())
            ->where('o.order_type', 1)
            ->whereIn('o.property_id', $propertyIds)
            ->where('l.status', 2)
            ->whereBetween('l.created_at', $rangeUtc)
            ->count();
    }

    /** 房型预订占比(环形图):区间内已支付订单按房型聚合,取前 6,percent 为占比 */
    private function roomTypePerformance(array $propertyIds, array $rangeUtc): array
    {
        $rows = Db::table('order_main')
            ->whereNull('deleted_at')
            ->where('site_id', MerchantContext::siteId())
            ->where('order_type', 1)
            ->whereIn('property_id', $propertyIds)
            ->whereIn('order_status', [1, 2, 3])
            ->whereBetween('created_at', $rangeUtc)
            ->groupBy('room_type_id', 'sku_name')
            ->selectRaw('room_type_id, sku_name, COUNT(*) AS booking_count')
            ->orderByDesc('booking_count')
            ->limit(6)
            ->get()
            ->map(static fn ($row) => (array) $row)
            ->all();

        $total = 0;
        foreach ($rows as $row) {
            $total += (int) $row['booking_count'];
        }

        return array_map(static function (array $row) use ($total) {
            $count = (int) $row['booking_count'];
            return [
                'roomTypeId' => (int) $row['room_type_id'],
                'roomName' => (string) $row['sku_name'],
                'bookingCount' => $count,
                'percent' => $total > 0 ? round($count / $total * 100, 1) : 0.0,
            ];
        }, $rows);
    }

    /** 近期预订结算行(表格):支付状态与预订状态原样下发,文案与配色由前端映射 */
    private function recentBookings(array $propertyIds): array
    {
        return Db::table('order_main as o')
            ->leftJoin('merchant_store as p', 'p.id', '=', 'o.property_id')
            ->whereNull('o.deleted_at')
            ->where('o.site_id', MerchantContext::siteId())
            ->where('o.order_type', 1)
            ->whereIn('o.property_id', $propertyIds)
            ->orderByDesc('o.id')
            ->limit(10)
            ->get([
                'o.id', 'o.order_no', 'o.contact_name', 'o.sku_name', 'o.use_date', 'o.end_date',
                'o.total_amount', 'o.payment_status', 'o.booking_status', 'o.order_status',
                'o.pay_method', 'p.store_name',
            ])
            ->map(static function ($row) {
                $row = (array) $row;
                return [
                    'orderId' => (int) $row['id'],
                    'orderNo' => (string) $row['order_no'],
                    'guest' => (string) $row['contact_name'],
                    'propertyName' => (string) ($row['store_name'] ?? ''),
                    'roomType' => (string) $row['sku_name'],
                    'checkIn' => (string) ($row['use_date'] ?? ''),
                    'checkOut' => (string) ($row['end_date'] ?? ''),
                    'totalAmount' => round((float) $row['total_amount'], 2),
                    'paymentStatus' => (int) $row['payment_status'],
                    'bookingStatus' => (int) $row['booking_status'],
                    'orderStatus' => (int) $row['order_status'],
                    'payMethod' => (int) $row['pay_method'],
                ];
            })
            ->all();
    }

    private function alerts(): array
    {
        return [
            [
                'type' => 'sync',
                'level' => 'warning',
                'title' => 'dashboard.alerts.syncTitle',
                'message' => 'dashboard.alerts.syncMessage',
            ],
        ];
    }
}

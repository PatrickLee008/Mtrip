<?php

declare(strict_types=1);

namespace App\Controller\App;

use App\Controller\AbstractController;
use Hyperf\DbConnection\Db;
use Mtrip\Shared\Support\HotelAddons;
use Mtrip\Shared\Support\LongStayOffer;
use Mtrip\Shared\Support\HotelWeekend;
use Mtrip\Shared\Support\RoomDefaults;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Context\UserContext;
use Mtrip\Shared\Exception\BusinessException;
use Mtrip\Shared\Merchant\MarketplaceReader;
use Mtrip\Shared\Merchant\MerchantCommercialSettings;
use Mtrip\Shared\Merchant\PayAtHotelTerms;
use Mtrip\Shared\Support\Result;

/** Consumer hotel reads use Property and room type IDs only. */
final class HotelController extends AbstractController
{
    /** 客户端筛选面板的住宿类型;物业表目前只有酒店一种业态,其余类型如实返回 0 条 */
    private const PROPERTY_TYPES = ['hotel', 'homesApts', 'hostels', 'hourly'];

    /** 住客评分档位(/10 制,与客户端评价页一致;库里 rating 是 /5 制) */
    private const SCORE_LEVELS = [9, 8, 7, 6];

    /** 卧室数档位:1 / 2 / 3(=3 间及以上),物业任一在售房型命中即算 */
    private const BEDROOM_LEVELS = [1, 2, 3];

    /** Aggregate public rates only, never return hotel IDs or funding terms. */
    public function longStayDeals(): array
    {
        $siteId = $this->requireSiteId();
        $tiers = LongStayOffer::activeTiers($siteId, null);
        if (! $tiers) return Result::success(['tiers' => []]);

        $ids = array_unique(array_column($tiers, 'property_id'));
        $properties = MarketplaceReader::properties(['site_id' => $siteId], $ids);
        $eligible = array_keys(array_filter($properties, [MarketplaceReader::class, 'qualified']));
        if (! $eligible) return Result::success(['tiers' => []]);

        $publishedRooms = [];
        $rooms = Db::table('hotel_room_type')->where('site_id', $siteId)->whereIn('property_id', $eligible)
            ->where('status', 1)->where('publish_status', 2)->where('approved_version', '>', 0)->whereNull('deleted_at')
            ->get(['property_id', 'id']);
        foreach ($rooms as $room) $publishedRooms[(int) $room->property_id][] = (int) $room->id;
        return Result::success(['tiers' => LongStayOffer::promotion($tiers, $publishedRooms, $this->intInput('nights'))]);
    }

    public function list(): array
    {
        $siteId = $this->requireSiteId();
        [$page, $pageSize] = $this->pageParams();
        $citizen = $this->intInput('citizen') === 1;
        $star = $this->intInput('starLevel');
        $stars = array_map('intval', $this->csvInput('starLevels'));
        $min = $this->floatInput('priceMin');
        $max = $this->floatInput('priceMax');
        $score = $this->floatInput('reviewScore');
        $amenities = array_map([self::class, 'tag'], $this->csvInput('amenities'));
        $features = array_map([self::class, 'tag'], $this->csvInput('roomFeatures'));
        $beds = array_map([self::class, 'tag'], $this->csvInput('bedTypes'));
        $types = $this->csvInput('propertyTypes');
        $cities = array_map('mb_strtolower', $this->csvInput('cities'));
        $breakfast = $this->intInput('breakfast') === 1;
        $freeCancel = $this->intInput('freeCancel') === 1;
        $bedrooms = array_values(array_intersect(array_map('intval', $this->csvInput('bedrooms')), self::BEDROOM_LEVELS));
        $payAtHotel = $this->intInput('payAtHotel') === 1;

        /* 组内:星级/床型/类型/城市任一命中即可,设施与房间特色须全部具备;组间一律取交集 */
        $rows = array_values(array_filter($this->searchRows($siteId), static function (array $row) use ($citizen, $star, $stars, $min, $max, $score, $amenities, $features, $beds, $types, $cities, $breakfast, $freeCancel, $bedrooms, $payAtHotel): bool {
            $price = (float) ($citizen ? $row['minPriceCitizen'] : $row['minPrice']);
            if ($star > 0 && (int) $row['star_level'] !== $star) return false;
            if ($stars !== [] && ! in_array((int) $row['star_level'], $stars, true)) return false;
            if ($min > 0 && $price < $min) return false;
            if ($max > 0 && $price > $max) return false;
            if ($score > 0 && (float) $row['rating'] < $score) return false;
            if ($breakfast && ! $row['hasBreakfast']) return false;
            if ($freeCancel && ! $row['freeCancel']) return false;
            if ($payAtHotel && ! $row['_tags']['payAtHotel']) return false;
            if ($bedrooms !== [] && array_intersect($bedrooms, $row['_tags']['bedrooms']) === []) return false;
            if ($types !== [] && ! in_array($row['_tags']['type'], $types, true)) return false;
            if ($cities !== [] && ! in_array($row['_tags']['city'], $cities, true)) return false;
            if ($beds !== [] && array_intersect($beds, array_keys($row['_tags']['beds'])) === []) return false;
            foreach ($amenities as $amenity) if (! isset($row['_tags']['amenities'][$amenity])) return false;
            foreach ($features as $feature) if (! isset($row['_tags']['features'][$feature])) return false;
            return true;
        }));

        $sort = $this->strInput('sortBy');
        $lat = $this->floatInput('lat');
        $lng = $this->floatInput('lng');
        if ($sort !== '' && $sort !== 'default') {
            $priceKey = $citizen ? 'minPriceCitizen' : 'minPrice';
            usort($rows, static function (array $a, array $b) use ($sort, $lat, $lng, $priceKey): int {
                return match ($sort) {
                    'price_asc' => $a[$priceKey] <=> $b[$priceKey],
                    'price_desc' => $b[$priceKey] <=> $a[$priceKey],
                    'star' => $b['star_level'] <=> $a['star_level'],
                    'rating' => $b['rating'] <=> $a['rating'],
                    'sales' => $b['sales_count'] <=> $a['sales_count'],
                    'distance' => self::distance($a, $lat, $lng) <=> self::distance($b, $lat, $lng),
                    default => $a['rank'] <=> $b['rank'],
                };
            });
        }
        $total = count($rows);
        $list = array_map(static function (array $row): array {
            $row['payAtHotel'] = $row['_tags']['payAtHotel'];
            unset($row['_tags']);
            return self::listAliases($row);
        }, array_slice($rows, ($page - 1) * $pageSize, $pageSize));
        return Result::page($list, $total, $page, $pageSize);
    }

    /**
     * 筛选面板的选项与计数:只按目的地/关键词圈定范围,不叠加其它筛选条件。
     * counts 的键与客户端选项键一致(star:4 / score:9 / type:hotel / bedroom:2 / breakfast / freeCancel / payAtHotel);
     * 设施、床型、房间特色、城市的选项取自真实物业/房型数据,按命中物业数倒序。
     */
    public function filters(): array
    {
        $rows = $this->searchRows($this->requireSiteId());
        $counts = ['breakfast' => 0, 'freeCancel' => 0, 'payAtHotel' => 0];
        foreach (self::BEDROOM_LEVELS as $level) $counts['bedroom:' . $level] = 0;
        foreach (range(1, 5) as $star) $counts['star:' . $star] = 0;
        foreach (self::SCORE_LEVELS as $level) $counts['score:' . $level] = 0;
        foreach (self::PROPERTY_TYPES as $type) $counts['type:' . $type] = 0;
        $groups = ['amenities' => [], 'beds' => [], 'features' => [], 'cities' => []];
        foreach ($rows as $row) {
            if (isset($counts['star:' . $row['star_level']])) ++$counts['star:' . $row['star_level']];
            foreach (self::SCORE_LEVELS as $level) if ((float) $row['rating'] * 2 >= $level) ++$counts['score:' . $level];
            ++$counts['type:' . $row['_tags']['type']];
            if ($row['hasBreakfast']) ++$counts['breakfast'];
            if ($row['freeCancel']) ++$counts['freeCancel'];
            if ($row['_tags']['payAtHotel']) ++$counts['payAtHotel'];
            foreach ($row['_tags']['bedrooms'] as $level) ++$counts['bedroom:' . $level];
            $tags = $row['_tags'];
            foreach (['amenities' => $tags['amenities'], 'beds' => $tags['beds'], 'features' => $tags['features'],
                'cities' => $tags['city'] === '' ? [] : [$tags['city'] => ucwords($tags['city'])]] as $group => $items) {
                foreach ($items as $key => $label) {
                    $groups[$group][$key] ??= ['key' => $key, 'label' => $label, 'count' => 0];
                    ++$groups[$group][$key]['count'];
                }
            }
        }
        foreach ($groups as $group => $items) {
            $items = array_values($items);
            usort($items, static fn ($a, $b) => ($b['count'] <=> $a['count']) ?: strcmp($a['label'], $b['label']));
            $groups[$group] = $items;
        }
        return Result::success(['total' => count($rows), 'counts' => $counts] + $groups);
    }

    /**
     * 目的地 + 关键词圈定的可售物业,每行附带 `_tags`(仅供筛选,出参前剥掉):
     * type 住宿类型 / city 城市键 / amenities 物业设施 / beds 床型 / features 房间设施与景观,
     * 后三者都是「归一化键 => 展示名」,归一化规则见 tag()。
     */
    private function searchRows(int $siteId): array
    {
        $rows = MarketplaceReader::searchable($siteId, $this->strInput('countryCode'), $this->strInput('cityKey'));
        $keyword = mb_strtolower($this->strInput('keyword'));
        if ($keyword !== '') {
            $rows = array_values(array_filter($rows, static fn (array $row): bool => str_contains(mb_strtolower($row['property_name'] . ' ' . $row['address']), $keyword)));
        }
        $rows = $this->availableRows($siteId, $rows);
        $ids = array_column($rows, 'property_id');
        if ($ids === []) return [];

        $stores = Db::table('merchant_store')->where('site_id', $siteId)->whereIn('id', $ids)
            ->get(['id', 'merchant_id', 'amenities', 'hotel_policies'])->keyBy('id')->all();
        $merchantIds = array_values(array_unique(array_map(static fn ($store) => (int) $store->merchant_id, $stores)));
        $policies = $this->commercialPolicies($siteId, $merchantIds);
        $rooms = Db::table('hotel_room_type')->where('site_id', $siteId)->whereIn('property_id', $ids)
            ->where('status', 1)->where('publish_status', 2)->where('approved_version', '>', 0)->whereNull('deleted_at')
            ->get(['property_id', 'bed_type', 'bedding', 'bedroom_count', 'room_view', 'facilities']);
        $roomTags = [];
        foreach ($rooms as $room) {
            $pid = (int) $room->property_id;
            $roomTags[$pid] ??= ['beds' => [], 'features' => [], 'bedrooms' => []];
            $level = min(3, max(1, (int) $room->bedroom_count));
            $roomTags[$pid]['bedrooms'][$level] = $level;
            $beds = array_column($this->jsonList($room->bedding), 'type');
            $beds[] = (string) $room->bed_type;
            foreach ($beds as $bed) self::addTag($roomTags[$pid]['beds'], (string) $bed);
            foreach ($this->jsonList($room->facilities) as $facility) if (is_string($facility)) self::addTag($roomTags[$pid]['features'], $facility);
            self::addTag($roomTags[$pid]['features'], (string) $room->room_view);
        }

        foreach ($rows as &$row) {
            $pid = (int) $row['property_id'];
            $tags = [];
            foreach ($row['facilities'] as $facility) if (is_string($facility)) self::addTag($tags, $facility);
            $store = $stores[$pid] ?? null;
            $policy = $policies[(int) ($store->merchant_id ?? 0)] ?? [];
            foreach ($this->jsonList($store->amenities ?? null) as $amenity) {
                if (is_array($amenity) && ($amenity['enabled'] ?? true) && is_string($amenity['name'] ?? null)) self::addTag($tags, $amenity['name']);
            }
            $row['_tags'] = [
                'type' => 'hotel',
                'city' => mb_strtolower((string) $row['city_key']),
                'amenities' => $tags,
                'beds' => $roomTags[$pid]['beds'] ?? [],
                'features' => $roomTags[$pid]['features'] ?? [],
                'bedrooms' => array_values($roomTags[$pid]['bedrooms'] ?? []),
                'payAtHotel' => PayAtHotelTerms::isAvailable((bool) ($policy['pay_at_hotel_enabled'] ?? false),
                    $policy['source'] ?? '', $store->hotel_policies ?? null),
            ];
        }
        unset($row);
        return $rows;
    }

    /**
     * 详情带了 checkIn/checkOut 时,每个房型补 `available`:这段日期最多还能订几间(客户端加减器的上限)。
     * 不带日期则不补该字段;内部配额字段(base_stock/launch_stock)不下发。
     */
    private function withAvailability(int $siteId, int $propertyId, array $rooms): array
    {
        $checkIn = $this->strInput('checkIn');
        $checkOut = $this->strInput('checkOut');
        $valid = self::isDate($checkIn) && self::isDate($checkOut) && $checkOut > $checkIn;
        $nights = $valid ? (int) round((strtotime($checkOut) - strtotime($checkIn)) / 86400) : 0;
        $tiers = $nights > LongStayOffer::ORDINARY_NIGHTS ? LongStayOffer::activeTiers($siteId, [$propertyId]) : [];
        $eligible = $valid && ($nights <= LongStayOffer::ORDINARY_NIGHTS
            || LongStayOffer::tier($tiers, $propertyId, $nights));
        $citizen = $this->intInput('citizen') === 1;
        $stocks = $eligible ? self::stockMap($siteId, [$propertyId], $checkIn, self::shiftDate($checkOut, -1)) : null;
        $weekend = $eligible ? (HotelWeekend::byProperty($siteId, [$propertyId])[$propertyId] ?? []) : [];
        $breakdown = $this->intInput('includeNightlyRates') === 1;
        return array_map(static function (array $room) use ($valid, $stocks, $checkIn, $nights, $citizen, $tiers, $propertyId, $breakdown, $weekend): array {
            if ($valid) $room['available'] = 0;
            if ($stocks !== null && ($nights <= LongStayOffer::ORDINARY_NIGHTS
                || LongStayOffer::tier($tiers, $propertyId, $nights, (int) $room['id']))) {
                $room['available'] = self::minAvailable($room, $stocks, $checkIn, $nights);
                $room += RoomDefaults::stayPrices($room + ['weekend_days' => $weekend], $stocks[$room['id']] ?? [], $checkIn, $nights, $citizen, $breakdown);
            }
            unset($room['base_stock'], $room['launch_stock']);
            return $room;
        }, $rooms);
    }

    /**
     * 带了 checkIn/checkOut 时只留有房的物业:任一在售房型在每一晚都有余量即可订。
     * 余量口径同 calendar():有日库存行取 total-sold-locked(关房为 0),没有则取房型默认配额。
     * flexDays(0~7)按 0,-1,+1,-2,+2… 的顺序找第一个可订窗口(入住日不早于今天),
     * 命中的日期写进 availableCheckIn/availableCheckOut,客户端据此提示并带进详情页。
     */
    private function availableRows(int $siteId, array $rows): array
    {
        $checkIn = $this->strInput('checkIn');
        $checkOut = $this->strInput('checkOut');
        if ($rows === [] || ! self::isDate($checkIn) || ! self::isDate($checkOut) || $checkOut <= $checkIn) return $rows;
        $nights = (int) round((strtotime($checkOut) - strtotime($checkIn)) / 86400);
        $flex = min(7, max(0, $this->intInput('flexDays')));
        $today = date('Y-m-d');
        $offsets = [0];
        for ($i = 1; $i <= $flex; ++$i) array_push($offsets, -$i, $i);
        $offsets = array_values(array_filter($offsets, static fn (int $o): bool => self::shiftDate($checkIn, $o) >= $today));
        if ($offsets === []) return [];

        $ids = array_column($rows, 'property_id');
        $tiers = LongStayOffer::activeTiers($siteId, $ids);
        $citizen = $this->intInput('citizen') === 1;
        $roomCount = min(20, max(1, $this->intInput('rooms', 1)));
        $adults = $this->intInput('adults');
        $children = $this->intInput('children');
        $rooms = Db::table('hotel_room_type')->where('site_id', $siteId)->whereIn('property_id', $ids)
            ->where('status', 1)->where('publish_status', 2)->where('approved_version', '>', 0)->whereNull('deleted_at')
            ->orderBy('id')->get(['id', 'property_id', 'base_stock', 'launch_stock', 'base_price', 'base_price_citizen', 'weekend_price', 'currency',
                'max_adults', 'max_children', 'max_guests'])->map(static fn ($r) => (array) $r)->all();
        $stocks = self::stockMap($siteId, $ids, self::shiftDate($checkIn, min($offsets)), self::shiftDate($checkOut, max($offsets) - 1));
        $byProperty = [];
        $weekends = HotelWeekend::byProperty($siteId, $ids);
        foreach ($rooms as $room) {
            $room['weekend_days'] = $weekends[$room['property_id']] ?? [];
            $byProperty[(int) $room['property_id']][] = $room;
        }

        $result = [];
        foreach ($rows as $row) {
            $propertyId = (int) $row['property_id'];
            if ($nights > LongStayOffer::ORDINARY_NIGHTS && ! LongStayOffer::tier($tiers, $propertyId, $nights)) continue;
            foreach ($offsets as $offset) {
                $start = self::shiftDate($checkIn, $offset);
                $standardRate = $citizenRate = null;
                $offer = null;
                foreach ($byProperty[$propertyId] ?? [] as $room) {
                    $tier = LongStayOffer::tier($tiers, $propertyId, $nights, (int) $room['id']);
                    if ($nights > LongStayOffer::ORDINARY_NIGHTS && $tier === null) continue;
                    if (self::minAvailable($room, $stocks, $start, $nights) < $roomCount) continue;
                    if ($adults > (int) $room['max_adults'] * $roomCount || $children > (int) $room['max_children'] * $roomCount
                        || $adults + $children > (int) $room['max_guests'] * $roomCount) continue;
                    $standardTotal = 0.0;
                    $citizenTotal = 0.0;
                    for ($night = 0; $night < $nights; ++$night) {
                        $date = self::shiftDate($start, $night);
                        $stock = $stocks[(int) $room['id']][$date] ?? null;
                        $standardTotal += RoomDefaults::nightlyPrice($room, $date, false, $stock);
                        $citizenTotal += RoomDefaults::nightlyPrice($room, $date, true, $stock);
                    }
                    $currency = (string) $room['currency'];
                    $standardRate = RoomDefaults::lowerRate($standardRate, round($standardTotal / $nights, 2), $currency);
                    $citizenRate = RoomDefaults::lowerRate($citizenRate, round($citizenTotal / $nights, 2), $currency);
                    if ($tier === null) continue;
                    $original = ($citizen ? $citizenTotal : $standardTotal) * $roomCount;
                    $discount = LongStayOffer::discount($tier, $original);
                    $total = round($original - $discount, 2);
                    if ($offer === null || $total < $offer['total']) {
                        $offer = ['nights' => $nights, 'rate' => (float) $tier['discount_rate'], 'original' => round($original, 2),
                            'discount' => $discount, 'total' => $total, 'currency' => $room['currency']];
                    }
                }
                if ($standardRate === null) continue;
                $row['minPrice'] = $standardRate['price'];
                $row['currency'] = $standardRate['currency'];
                $row['minPriceCitizen'] = $citizenRate['price'];
                $row['minPriceCitizenCurrency'] = $citizenRate['currency'];
                $result[] = $row + ['availableCheckIn' => $start, 'availableCheckOut' => self::shiftDate($start, $nights), 'longStay' => $offer];
                break;
            }
        }
        return $result;
    }

    /** [房型 id][日期] => 当日可售余量(关房为 0);没有日库存行的日期不在表里,由调用方回落默认配额 */
    private static function stockMap(int $siteId, array $propertyIds, string $from, string $to): array
    {
        $stocks = [];
        Db::table('goods_daily_stock')->where('site_id', $siteId)->whereIn('property_id', $propertyIds)->where('sku_type', 1)
            ->whereBetween('stock_date', [$from, $to])->whereNull('deleted_at')
            ->get(['sku_id', 'stock_date', 'stock_total', 'stock_sold', 'stock_locked', 'is_closed', 'price', 'price_citizen', 'source'])
            ->each(static function ($s) use (&$stocks): void {
                $stocks[(int) $s->sku_id][(string) $s->stock_date] = ['source' => $s->source, 'price' => $s->price, 'price_citizen' => $s->price_citizen,
                    'available' => (int) $s->is_closed === 1 ? 0 : max(0, (int) $s->stock_total - (int) $s->stock_sold - (int) $s->stock_locked)];
            });
        return $stocks;
    }

    /** 房型在 start 起连续 nights 晚里每晚余量的最小值 = 这段日期最多能订几间 */
    private static function minAvailable(array $room, array $stocks, string $start, int $nights): int
    {
        $default = RoomDefaults::stock($room);
        $min = PHP_INT_MAX;
        for ($n = 0; $n < $nights; ++$n) {
            $min = min($min, $stocks[(int) $room['id']][self::shiftDate($start, $n)]['available'] ?? $default);
        }
        return $min === PHP_INT_MAX ? 0 : $min;
    }

    private static function isDate(string $value): bool
    {
        $time = strtotime($value);
        return $time !== false && date('Y-m-d', $time) === $value;
    }

    private static function shiftDate(string $date, int $days): string
    {
        return date('Y-m-d', (int) strtotime(sprintf('%s %+d day', $date, $days)));
    }

    /**
     * 归一化键:小写、去掉非字母数字、去掉前缀 free ——
     * 物业设施里的「Free WiFi」、房型设施里的「wifi」、客户端 chip 的「Wifi」都落到 wifi。
     */
    private static function tag(string $label): string
    {
        $key = (string) preg_replace('/[^a-z0-9]/', '', mb_strtolower($label));
        return (string) preg_replace('/^free(?=.)/', '', $key);
    }

    /** 纯数字的旧床型编码(1/2)没有语义,不当作选项 */
    private static function addTag(array &$tags, string $label): void
    {
        $label = trim($label);
        $key = self::tag($label);
        if ($key === '' || ctype_digit($key) || isset($tags[$key])) return;
        $tags[$key] = strlen($key) <= 2 ? strtoupper($label) : ucfirst(str_replace('_', ' ', $label));
    }

    private function commercialPolicies(int $siteId, array $merchantIds): array
    {
        if ($merchantIds === []) return [];
        $merchants = Db::table('merchant_info')->where('site_id', $siteId)->whereIn('id', $merchantIds)
            ->whereNull('deleted_at')->get()->map(static fn ($row) => (array) $row)->all();
        return MerchantCommercialSettings::effectiveMany($merchants);
    }

    private function csvInput(string $key): array
    {
        return array_values(array_filter(array_map('trim', explode(',', $this->strInput($key))), 'strlen'));
    }

    public function detail(): array
    {
        $siteId = $this->requireSiteId();
        $propertyId = $this->requireId('propertyId');
        $summary = $this->publishedProperty($siteId, $propertyId);
        $property = (array) Db::table('merchant_store')->where('id', $propertyId)->where('site_id', $siteId)
            ->where('business_type', 'hotel')->whereNull('deleted_at')->first([
                'id', 'merchant_id', 'hotel_policies', 'store_name', 'address', 'longitude', 'latitude', 'images', 'description', 'star_level',
                'facilities', 'amenities', 'nearby_attractions', 'website', 'checkin_time', 'checkout_time', 'addons',
            ]);
        if ($property === []) throw new BusinessException(ErrorCode::NOT_FOUND, '酒店物业不存在');
        foreach (['images', 'facilities'] as $field) $property[$field] = $this->jsonList($property[$field] ?? null);

        $rooms = Db::table('hotel_room_type')->where('site_id', $siteId)->where('property_id', $propertyId)
            ->where('status', 1)->where('publish_status', 2)->where('approved_version', '>', 0)->whereNull('deleted_at')
            ->orderBy('sort')->orderBy('id')->get([
                'id', 'property_id', 'room_name', 'description', 'bed_type', 'bed_count', 'bedroom_count', 'bedding', 'area', 'area_unit',
                'max_adults', 'max_children', 'max_guests', 'floor_name', 'room_view', 'smoking', 'breakfast', 'meal_plan',
                'cancellation_policy', 'currency', 'checkin_notes', 'base_price', 'base_price_citizen', 'weekend_price', 'extra_bed_price',
                'images', 'image_gallery', 'video_url', 'facilities', 'panorama', 'vr_tour', 'floor_plan', 'sort',
                'base_stock', 'launch_stock',
            ])->map(function ($row): array {
                $room = (array) $row;
                $room = \App\Service\RoomContentService::unpack($room);
                foreach (['panorama', 'vr_tour', 'floor_plan'] as $field) {
                    if (empty($room[$field]['enabled'])) unset($room[$field]);
                }
                $room['room_type_id'] = (int) $room['id'];
                return $room;
            })->all();
        $rooms = $this->withAvailability($siteId, $propertyId, $rooms);
        $roomIds = array_column($rooms, 'id');
        $rules = $roomIds === [] ? [] : Db::table('goods_refund_rule')->where('site_id', $siteId)
            ->where('property_id', $propertyId)->where('sku_type', 1)->whereIn('sku_id', $roomIds)
            ->whereNull('deleted_at')->get(['id', 'sku_type', 'sku_id', 'rule_type', 'rules', 'remark'])
            ->map(function ($row): array {
                $rule = (array) $row;
                $rule['rules'] = $this->jsonList($rule['rules'] ?? null);
                return $rule;
            })->all();
        $dated = $this->availableRows($siteId, [$summary])[0] ?? null;
        $detail = self::listAliases($dated ?? $summary) + $property;
        $detail['property_id'] = $propertyId;
        $detail['roomTypes'] = $rooms;
        $detail['skus'] = $rooms;
        $detail['refundRules'] = $rules;
        $detail['reviewSummary'] = ['rating' => $summary['rating'], 'count' => $summary['reviewCount'], 'dimensions' => $this->reviewDimensions($propertyId)];
        $detail['longStay'] = $dated['longStay'] ?? null;
        $detail['longStayTiers'] = array_values(array_map(static fn ($tier) => [
            'minNights' => (int) $tier['min_nights'], 'maxNights' => (int) $tier['max_nights'], 'rate' => (float) $tier['discount_rate'],
            'roomTypeIds' => LongStayOffer::roomTypes($tier),
        ], LongStayOffer::activeTiers($siteId, [$propertyId])));
        /* 附加服务:只下发已发布配置里启用的项(Enhance Your Stay),计价规则见 shared HotelAddons */
        $detail['addons'] = HotelAddons::enabled($property['addons'] ?? null);
        $merchantId = (int) $property['merchant_id'];
        $policy = $this->commercialPolicies($siteId, [$merchantId])[$merchantId] ?? [];
        $detail['payAtHotel'] = PayAtHotelTerms::isAvailable((bool) ($policy['pay_at_hotel_enabled'] ?? false),
            $policy['source'] ?? '', $property['hotel_policies']);
        $amenities = $this->jsonList($property['amenities'] ?? null);
        $detail['amenities'] = $amenities === []
            ? array_map(static fn ($name) => ['name' => $name], $property['facilities'])
            : self::enabledRows($amenities, 'enabled');
        $detail['facilities'] = array_column($detail['amenities'], 'name');
        $detail['nearbyAttractions'] = self::enabledRows($this->jsonList($property['nearby_attractions'] ?? null));
        $policies = json_decode((string) ($property['hotel_policies'] ?? ''), true) ?: [];
        foreach (['children', 'rules'] as $section) {
            $policies[$section] = self::enabledRows($policies[$section] ?? []);
        }
        if (!filter_var($policies['pet']['status'] ?? true, FILTER_VALIDATE_BOOLEAN)) unset($policies['pet']);
        $detail['hotelPolicies'] = $policies;
        unset($detail['hotel_policies'], $detail['nearby_attractions']);
        $detail['goods_detail'] = $property['description'];
        $detail['open_time'] = $property['checkin_time'];
        $detail['close_time'] = $property['checkout_time'];
        return Result::success($detail);
    }

    public function reviews(): array
    {
        $siteId = $this->requireSiteId();
        $propertyId = $this->requireId('propertyId');
        $this->publishedProperty($siteId, $propertyId);
        [$page, $pageSize] = $this->pageParams();
        $query = Db::table('goods_review as r')->leftJoin('user_info as u', 'u.id', '=', 'r.user_id')
            ->where('r.site_id', $siteId)->where('r.property_id', $propertyId)
            ->where('r.status', 1)->whereNull('r.deleted_at');
        $total = (clone $query)->count();
        $list = $query->orderByDesc('r.id')->forPage($page, $pageSize)
            ->get(['r.id', 'r.rating', 'r.rating_cleanliness', 'r.rating_location', 'r.rating_service', 'r.rating_amenities',
                'r.traveler_type', 'r.content', 'r.images', 'r.videos', 'r.reply_content', 'r.created_at', 'u.nickname', 'u.avatar'])
            ->map(function ($row): array {
                $review = (array) $row;
                $review['images'] = $this->jsonList($review['images'] ?? null);
                $review['videos'] = $this->jsonList($review['videos'] ?? null);
                $review['nickname'] = $review['nickname'] ?: '匿名用户';
                return $review;
            })->all();
        return Result::page($list, $total, $page, $pageSize);
    }

    /** 评价奖励积分(设计稿「Earn points 70」) */
    public const REVIEW_POINTS = 70;

    public const REVIEW_MAX_IMAGES = 20;

    public const REVIEW_MAX_VIDEOS = 3;

    private const TRAVELER_TYPES = ['solo', 'couple', 'family', 'friends', 'business'];

    /**
     * 评价页上下文(Figma「Hotel Review」):订单摘要 + 能不能评 + 已评内容 + 奖励积分与数量上限。
     * 可评条件与 reviewAdd 一致:本人酒店订单、入住/完成后、未评过。
     */
    public function reviewContext(): array
    {
        $siteId = $this->requireSiteId();
        $orderId = $this->requireId('orderId');
        $order = (array) Db::table('order_main')->where('id', $orderId)->where('site_id', $siteId)
            ->where('user_id', UserContext::userId())->where('order_type', 1)->whereNull('deleted_at')
            ->first(['id', 'property_id', 'goods_name', 'sku_name', 'use_date', 'end_date', 'order_status']);
        if ($order === []) throw new BusinessException(ErrorCode::NOT_FOUND, '酒店订单不存在');
        $property = (array) Db::table('merchant_store')->where('id', (int) $order['property_id'])->first(['store_name', 'images']);
        $review = (array) Db::table('goods_review')->where('order_id', $orderId)->whereNull('deleted_at')->first();
        $reviewed = $review !== [];
        $statusOk = in_array((int) $order['order_status'], [2, 3], true);
        return Result::success([
            'orderId' => $orderId,
            'propertyId' => (int) $order['property_id'],
            'hotelName' => (string) ($property['store_name'] ?? $order['goods_name']),
            'roomName' => (string) ($order['sku_name'] ?: $order['goods_name']),
            'checkIn' => $order['use_date'],
            'checkOut' => $order['end_date'],
            'images' => array_slice(array_values(array_filter($this->jsonList($property['images'] ?? null), 'is_string')), 0, 6),
            'canReview' => $statusOk && ! $reviewed && (int) $order['property_id'] > 0,
            'reviewed' => $reviewed,
            'review' => $reviewed ? $this->reviewView($review) : null,
            'points' => self::REVIEW_POINTS,
            'maxImages' => self::REVIEW_MAX_IMAGES,
            'maxVideos' => self::REVIEW_MAX_VIDEOS,
        ]);
    }

    /**
     * 评价分项平均分(1-5,保留 1 位小数):清洁度 / 位置 / 服务 / 设施。
     * 只统计「显示中」的评价,且只算打了分的(0 = 没评,不拉低平均);某一项一条都没人评就是 null,
     * App 据此不画这一条(不用设计稿的假数字顶替)。
     */
    private function reviewDimensions(int $propertyId): array
    {
        $columns = ['cleanliness' => 'rating_cleanliness', 'location' => 'rating_location', 'service' => 'rating_service', 'amenities' => 'rating_amenities'];
        $selects = [];
        foreach ($columns as $key => $column) {
            $selects[] = "AVG(NULLIF({$column}, 0)) AS {$key}";
        }
        $row = (array) Db::table('goods_review')->where('property_id', $propertyId)->where('status', 1)->whereNull('deleted_at')
            ->selectRaw(implode(', ', $selects))->first();
        $result = [];
        foreach ($columns as $key => $column) {
            $result[$key] = isset($row[$key]) && $row[$key] !== null ? round((float) $row[$key], 1) : null;
        }
        return $result;
    }

    private function reviewView(array $review): array
    {
        return [
            'id' => (int) $review['id'],
            'rating' => (int) $review['rating'],
            'rating_cleanliness' => (int) $review['rating_cleanliness'],
            'rating_location' => (int) $review['rating_location'],
            'rating_service' => (int) $review['rating_service'],
            'rating_amenities' => (int) $review['rating_amenities'],
            'traveler_type' => (string) $review['traveler_type'],
            'content' => (string) $review['content'],
            'images' => $this->jsonList($review['images'] ?? null),
            'videos' => $this->jsonList($review['videos'] ?? null),
            'created_at' => $review['created_at'],
        ];
    }

    /** 分项评分:PRD 要求清洁度/位置/服务/设施每项都必须评 1-5 分(酒店总分 = 五项之和 ÷ 25 × 10) */
    private function subRating(string $key): int
    {
        $value = $this->intInput($key);
        if ($value < 1 || $value > 5) throw new BusinessException(ErrorCode::PARAM_ERROR, '请完成全部评分项(每项1-5分)');
        return $value;
    }

    /** 评价媒体地址:必须是本人在 review-media 接口上传的文件(user-service 写入 /uploads/user/{uid}/review-{img|vid}-*) */
    private function reviewMedia(string $key, string $tag, int $max, string $label): array
    {
        $raw = $this->input($key);
        if ($raw === null || $raw === '') return [];
        if (! is_array($raw)) throw new BusinessException(ErrorCode::PARAM_ERROR, $label . '格式不正确');
        $prefix = '/uploads/user/' . UserContext::userId() . '/review-' . $tag . '-';
        $urls = [];
        foreach ($raw as $url) {
            if (! is_string($url) || ! str_starts_with($url, $prefix) || str_contains($url, '..') || mb_strlen($url) > 255) {
                throw new BusinessException(ErrorCode::PARAM_ERROR, $label . '地址无效,请重新上传');
            }
            $urls[$url] = $url;
        }
        $urls = array_values($urls);
        if (count($urls) > $max) throw new BusinessException(ErrorCode::PARAM_ERROR, $label . '最多 ' . $max . ' 个');
        return $urls;
    }

    public function reviewAdd(): array
    {
        $siteId = $this->requireSiteId();
        $orderId = $this->requireId('orderId');
        $rating = $this->intInput('rating', 0);
        if ($rating < 1 || $rating > 5) throw new BusinessException(ErrorCode::PARAM_ERROR, '请先给总体评分(1-5)');
        $sub = [
            'rating_cleanliness' => $this->subRating('ratingCleanliness'),
            'rating_location' => $this->subRating('ratingLocation'),
            'rating_service' => $this->subRating('ratingService'),
            'rating_amenities' => $this->subRating('ratingAmenities'),
        ];
        $traveler = $this->strInput('travelerType');
        if ($traveler !== '' && ! in_array($traveler, self::TRAVELER_TYPES, true)) throw new BusinessException(ErrorCode::PARAM_ERROR, '出行类型不正确');
        $images = $this->reviewMedia('images', 'img', self::REVIEW_MAX_IMAGES, '图片');
        $videos = $this->reviewMedia('videos', 'vid', self::REVIEW_MAX_VIDEOS, '视频');
        $userId = UserContext::userId();
        $order = (array) Db::table('order_main')->where('id', $orderId)->where('site_id', $siteId)
            ->where('user_id', $userId)->where('order_type', 1)->whereNull('deleted_at')
            ->first(['id', 'property_id', 'order_status']);
        if ($order === []) throw new BusinessException(ErrorCode::NOT_FOUND, '酒店订单不存在');
        if (! in_array((int) $order['order_status'], [2, 3], true)) throw new BusinessException(ErrorCode::DATA_CONFLICT, '入住/完成后方可评价');
        if ((int) $order['property_id'] < 1) throw new BusinessException(ErrorCode::DATA_CONFLICT, '历史订单未归属物业，暂无法评价');
        if (Db::table('goods_review')->where('order_id', $orderId)->exists()) throw new BusinessException(ErrorCode::DATA_CONFLICT, '该订单已评价');

        Db::transaction(function () use ($siteId, $order, $orderId, $userId, $rating, $sub, $traveler, $images, $videos): void {
            Db::table('goods_review')->insert([
                'site_id' => $siteId, 'property_id' => (int) $order['property_id'], 'goods_id' => 0,
                'user_id' => $userId, 'order_id' => $orderId, 'rating' => $rating,
                'traveler_type' => $traveler,
                'content' => mb_substr($this->strInput('content'), 0, 2000),
                'images' => $images === [] ? null : json_encode($images, JSON_UNESCAPED_UNICODE),
                'videos' => $videos === [] ? null : json_encode($videos, JSON_UNESCAPED_UNICODE),
                'status' => 1,
            ] + $sub);
            // 奖励积分:评价成功才发,同一订单只会走到这里一次(uk_order 兜底)
            $user = Db::table('user_info')->where('id', $userId)->lockForUpdate()->first(['id', 'points']);
            if ($user) {
                $after = (int) $user->points + self::REVIEW_POINTS;
                Db::table('user_info')->where('id', $userId)->update(['points' => $after]);
                Db::table('user_points_log')->insert([
                    'site_id' => $siteId, 'user_id' => $userId, 'change_type' => 3, 'points' => self::REVIEW_POINTS,
                    'after_points' => $after, 'order_id' => $orderId, 'remark' => '评价奖励',
                ]);
            }
        });
        return Result::success(['points' => self::REVIEW_POINTS], '评价已提交');
    }

    public function calendar(): array
    {
        $siteId = $this->requireSiteId();
        $propertyId = $this->requireId('propertyId');
        $roomTypeId = $this->requireId('roomTypeId');
        $this->publishedProperty($siteId, $propertyId);
        $days = min(90, max(1, $this->intInput('days', 30)));
        $start = $this->strInput('startDate', date('Y-m-d'));
        $startTime = strtotime($start);
        if ($startTime === false || date('Y-m-d', $startTime) !== $start) throw new BusinessException(ErrorCode::PARAM_ERROR, 'startDate 格式须为 YYYY-MM-DD');
        $room = (array) Db::table('hotel_room_type')->where('id', $roomTypeId)->where('site_id', $siteId)
            ->where('property_id', $propertyId)->where('status', 1)->where('publish_status', 2)
            ->where('approved_version', '>', 0)->whereNull('deleted_at')->first();
        if ($room === []) throw new BusinessException(ErrorCode::NOT_FOUND, '房型不存在或已停售');
        $end = date('Y-m-d', $startTime + ($days - 1) * 86400);
        $stocks = Db::table('goods_daily_stock')->where('site_id', $siteId)->where('property_id', $propertyId)
            ->where('sku_type', 1)->where('sku_id', $roomTypeId)->whereBetween('stock_date', [$start, $end])
            ->whereNull('deleted_at')->get()->keyBy('stock_date');
        $room['weekend_days'] = HotelWeekend::byProperty($siteId, [$propertyId])[$propertyId] ?? [];
        $calendar = [];
        for ($i = 0; $i < $days; ++$i) {
            $date = date('Y-m-d', $startTime + $i * 86400);
            $stock = $stocks->get($date);
            if ($stock) {
                $stock = (array) $stock;
                $price = RoomDefaults::nightlyPrice($room, $date, false, $stock);
                $citizen = RoomDefaults::nightlyPrice($room, $date, true, $stock);
                $calendar[] = ['date' => $date, 'price' => $price, 'priceCitizen' => $citizen > 0 ? $citizen : $price,
                    'stock' => (int) $stock['is_closed'] === 1 ? 0 : max(0, (int) $stock['stock_total'] - (int) $stock['stock_sold'] - (int) $stock['stock_locked']),
                    'closed' => (int) $stock['is_closed'] === 1];
            } else {
                $price = RoomDefaults::price($room, $date);
                $citizen = (float) ($room['base_price_citizen'] ?? 0);
                $calendar[] = ['date' => $date, 'price' => $price, 'priceCitizen' => $citizen > 0 ? $citizen : $price,
                    'stock' => RoomDefaults::stock($room), 'closed' => false];
            }
        }
        return Result::success(['propertyId' => $propertyId, 'roomTypeId' => $roomTypeId, 'calendar' => $calendar]);
    }

    private function publishedProperty(int $siteId, int $propertyId): array
    {
        foreach (MarketplaceReader::searchable($siteId, '', '', [$propertyId]) as $row) {
            return $row;
        }
        throw new BusinessException(ErrorCode::NOT_FOUND, '酒店尚未发布或已失去展示资格');
    }

    private static function listAliases(array $row): array
    {
        return $row + ['goods_type' => 1, 'category_id' => 0, 'goods_name' => $row['property_name'],
            'goods_brief' => $row['description'], 'is_recommend' => $row['featured'], 'is_hot' => 0];
    }

    private static function enabledRows(array $rows, string $flag = 'status'): array
    {
        return array_values(array_filter($rows, static fn ($row) =>
            is_array($row) && filter_var($row[$flag] ?? true, FILTER_VALIDATE_BOOLEAN)));
    }

    private function jsonList(mixed $value): array
    {
        if (is_string($value)) $value = json_decode($value, true);
        return is_array($value) ? array_values($value) : [];
    }

    private static function distance(array $row, float $lat, float $lng): float
    {
        if ($lat === 0.0 && $lng === 0.0) return PHP_FLOAT_MAX;
        $pLat = deg2rad((float) ($row['latitude'] ?? 0));
        $dLat = $pLat - deg2rad($lat);
        $dLng = deg2rad((float) ($row['longitude'] ?? 0) - $lng);
        $a = sin($dLat / 2) ** 2 + cos(deg2rad($lat)) * cos($pLat) * sin($dLng / 2) ** 2;
        return 6371 * 2 * atan2(sqrt($a), sqrt(1 - $a));
    }
}

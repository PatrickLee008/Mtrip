<?php

declare(strict_types=1);

namespace App\Service;

use Hyperf\DbConnection\Db;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Exception\BusinessException;

final class CampaignFunding
{
    public static function budget(int $siteId): array
    {
        $row = Db::table('marketing_campaign_budget')->where('site_id', $siteId)->first();
        $total = (int) ($row->total_cents ?? 0);
        $reserved = (int) ($row->reserved_cents ?? 0);
        return ['siteId' => $siteId, 'total' => $total / 100, 'reserved' => $reserved / 100, 'available' => ($total - $reserved) / 100];
    }

    public static function requiresApproval(array $target, string $type = 'campaign'): bool
    {
        return $type === 'longstay'
            ? (float) $target['platform_funding_pct'] > 0
            : in_array((int) $target['funding_source'], [1, 4], true);
    }

    public static function terms(array $target, string $type = 'campaign'): string
    {
        $fields = match ($type) {
            'coupon' => ['site_id', 'funding_source', 'funding_rules', 'coupon_type', 'discount_value', 'min_amount', 'max_discount',
                'goods_scope', 'goods_ids', 'property_ids', 'sku_ids', 'room_type_ids', 'total_count', 'per_user_limit',
                'valid_type', 'valid_start', 'valid_end', 'valid_days', 'stackable', 'min_nights', 'max_nights',
                'book_advance_days', 'min_room_count', 'min_hotel_count', 'stay_start', 'stay_end'],
            'longstay' => ['site_id', 'property_id', 'platform_funding_pct', 'min_nights', 'max_nights', 'discount_rate',
                'starts_at', 'ends_at', 'priority', 'offer_source'],
            default => ['site_id', 'funding_source', 'funding_rules', 'coupon_ids', 'reward_type', 'merchant_ids',
                'requirements', 'terms', 'invite_mode', 'start_time', 'end_time'],
        };
        $terms = [];
        foreach ($fields as $key) {
            $terms[$key] = isset($target[$key]) ? (string) $target[$key] : null;
            if (in_array($key, ['platform_funding_pct', 'discount_rate'], true)) {
                $terms[$key] = number_format((float) $target[$key], 2, '.', '');
            }
        }
        if ($type === 'longstay' && ($rooms = \Mtrip\Shared\Support\LongStayOffer::roomTypes($target)) !== []) {
            $terms['room_type_ids'] = $rooms;
        }
        return json_encode($terms, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    }

    private static function hasApproval(array $target, string $type): bool
    {
        return Db::table('marketing_campaign_funding_request')->where('target_type', $type)->where('target_id', $target['id'])
            ->where('terms_hash', hash('sha256', self::terms($target, $type)))->where('status', 1)->exists();
    }

    public static function assertApproved(array $target, string $type = 'campaign'): void
    {
        if (self::requiresApproval($target, $type) && (empty($target['id']) || ! self::hasApproval($target, $type))) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, 'Platform funding requires independent approval. Save a draft or disable the offer before requesting funding.');
        }
    }
}

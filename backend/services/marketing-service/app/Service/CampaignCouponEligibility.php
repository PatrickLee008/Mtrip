<?php

declare(strict_types=1);

namespace App\Service;

use Hyperf\DbConnection\Db;

/** Narrow new campaign claims to merchants whose platform offer remains accepted. */
final class CampaignCouponEligibility
{
    public static function apply(array $coupon, bool $lock = false, int $campaignId = 0): ?array
    {
        $query = Db::table('marketing_campaign')
            ->whereRaw('JSON_CONTAINS(COALESCE(coupon_ids, JSON_ARRAY()), ?)', [json_encode((int) $coupon['id'])]);
        if ($campaignId > 0) {
            $query->where('id', $campaignId);
            if ($lock) $query->lockForUpdate();
        }
        $campaigns = $query->get();
        if ($campaigns->isEmpty()) return $campaignId > 0 ? null : $coupon;
        $now = gmdate('Y-m-d H:i:s');
        $site = (int) $coupon['site_id'];
        $active = $campaigns->filter(static fn ($c) => in_array((int) $c->site_id, [0, $site], true)
            && $c->deleted_at === null && (int) $c->status === 1
            && (! $c->start_time || $c->start_time <= $now) && (! $c->end_time || $c->end_time > $now))->keyBy('id');
        $query = Db::table('marketing_campaign_participant')->whereIn('campaign_id', $active->keys()->all())->whereNull('deleted_at')->orderBy('id');
        $participants = ($lock ? $query->lockForUpdate() : $query)->get()->filter(static fn ($p) => (int) $p->status === 1);
        $merchants = $participants->pluck('merchant_id')->all();
        if ($merchants === []) return null;
        $eligible = MerchantCouponScope::restrict($coupon, $merchants, $site);
        $campaignIds = $participants->pluck('campaign_id')->unique()->values();
        if ($eligible !== null && $campaignIds->count() === 1) {
            $eligible['campaign_id'] = (int) $campaignIds->first();
            $eligible['campaign_priority'] = (int) $active->get($eligible['campaign_id'])->priority;
        }
        return $eligible;
    }
}

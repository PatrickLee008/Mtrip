<?php

declare(strict_types=1);

require __DIR__ . '/M12Bootstrap.php';

use App\Controller\Admin\CampaignController;
use App\Controller\Admin\PromotionController;
use Hyperf\DbConnection\Db;
use Mtrip\Shared\Context\AdminContext;

$super = ['admin_id' => 1, 'is_super' => true];
$operator = ['admin_id' => 11, 'site_id' => 991, 'permissions' => [
    'marketing:voucher:save', 'marketing:promocode:save', 'marketing:welcome:save', 'marketing:campaign:save', 'marketing:campaign:list',
]];
$promotions = $container->get(PromotionController::class);
$campaigns = $container->get(CampaignController::class);

foreach ([
    ['marketing_voucher', 'voucherSave', 'voucherDelete', ['status' => 5]],
    ['marketing_promo_code', 'codeSave', 'codeDelete', ['code' => 'M14-SITE', 'status' => 5]],
    ['marketing_welcome_reward', 'welcomeSave', 'welcomeDelete', ['status' => 5]],
] as [$table, $save, $delete, $fields]) {
    AdminContext::set($super);
    setRequest($fields + ['siteId' => 992, 'name' => 'Other site']);
    $id = (int) $promotions->{$save}()['data']['id'];
    AdminContext::set($operator);
    setRequest(['id' => $id, 'siteId' => 992, 'name' => 'Updated', 'status' => 5]);
    rejects(40302, fn () => $promotions->{$save}(), "$table rejects cross-site updates");
    rejects(40302, fn () => $promotions->{$delete}(), "$table rejects cross-site deletes");
    $row = Db::table($table)->find($id);
    check($row->name === 'Other site' && $row->deleted_at === null, "$table retains original record");
    AdminContext::set($super);
    $promotions->{$save}();
    check(Db::table($table)->find($id)->name === 'Updated', "$table allows authorized updates");
    $promotions->{$delete}();
    check(Db::table($table)->find($id)->deleted_at !== null, "$table allows authorized deletes");
}

AdminContext::set($operator);
setRequest([
    'title' => 'Original', 'fundingSource' => 4, 'fundingRules' => ['platform' => 40, 'merchant' => 60],
    'requirements' => 'Verified properties', 'terms' => 'Original terms', 'inviteMode' => 2,
]);
$id = (int) $campaigns->save()['data']['id'];
setRequest(['id' => $id, 'title' => 'New title']);
$campaigns->save();
$row = Db::table('marketing_campaign')->find($id);
check($row->title === 'New title', 'campaign title can be edited independently');
check((int) $row->funding_source === 4 && json_decode($row->funding_rules, true)['platform'] === 40
    && (int) $row->invite_mode === 2 && $row->terms === 'Original terms' && $row->requirements === 'Verified properties',
    'title edit preserves omitted funding, eligibility, terms and enrollment');
setRequest(['id' => $id, 'title' => 'New title', 'fundingRules' => null, 'requirements' => '', 'terms' => '']);
$campaigns->save();
$row = Db::table('marketing_campaign')->find($id);
check($row->funding_rules === null && $row->terms === '' && $row->requirements === '', 'explicit clears still work');

setRequest(['id' => $id]);
check($campaigns->history()['data']['total'] === 3, 'campaign history records create and both edits');
$changes = $campaigns->history()['data']['list'];
check($changes[0]['admin_id'] === 11 && $changes[0]['previous_rules']['terms'] === 'Original terms'
    && $changes[0]['rules']['terms'] === '', 'campaign history preserves the original terms and operator');

$funding = $container->get(\App\Controller\Admin\CampaignFundingController::class);
$finance = ['admin_id' => 12, 'site_id' => 991, 'permissions' => ['marketing:campaign:funding-review']];
AdminContext::set($finance);
setRequest(['siteId' => 991, 'amount' => '100000']);
$funding->saveBudget();
AdminContext::set($operator);
setRequest(['id' => $id, 'status' => 1]);
rejects(40901, fn () => $campaigns->toggleStatus(), 'platform campaign needs a funding decision before activation');
setRequest(['targetType' => 'campaign', 'targetId' => $id, 'amount' => '60000', 'reason' => 'Campaign budget']);
$first = (int) $funding->requestFunding()['data']['id'];
setRequest(['id' => $first, 'action' => 'approve']);
rejects(40301, fn () => $funding->decide(), 'campaign manager cannot authorize platform funds');

setRequest(['title' => 'Second funded campaign', 'fundingSource' => 1]);
$secondCampaign = (int) $campaigns->save()['data']['id'];
setRequest(['targetType' => 'campaign', 'targetId' => $secondCampaign, 'amount' => '60000', 'reason' => 'Campaign budget']);
$second = (int) $funding->requestFunding()['data']['id'];
AdminContext::set($finance);
setRequest([]);
check((float) $funding->budget()['data']['reserved'] === 0.0, 'pending requests reserve nothing');
setRequest(['id' => $first, 'action' => 'approve']);
$funding->decide();
$funding->decide();
setRequest(['id' => $second, 'action' => 'approve']);
rejects(40901, fn () => $funding->decide(), 'approval cannot exceed balance');
setRequest(['id' => $second, 'action' => 'reject', 'reason' => 'Insufficient budget']);
$funding->decide();
setRequest([]);
check((float) $funding->budget()['data']['reserved'] === 60000.0
    && (float) $funding->budget()['data']['available'] === 40000.0, 'approval retries and rejection do not change the reservation');
AdminContext::set($operator);
setRequest(['id' => $id, 'status' => 1]);
$campaigns->toggleStatus();
setRequest(['id' => $id, 'terms' => 'Materially different']);
rejects(40901, fn () => $campaigns->save(), 'an active campaign cannot adopt terms using the old funding approval');
setRequest(['id' => $secondCampaign, 'status' => 1]);
rejects(40901, fn () => $campaigns->toggleStatus(), 'rejection cannot authorize activation');

foreach ([
    ['Upcoming code', 3, 1, '2099-02-01 00:00:00', '2099-02-28 23:59:59'],
    ['Past code', 3, 1, '2020-02-01 00:00:00', '2020-02-28 23:59:59'],
    ['Disabled code', 3, 2, '2099-02-01 00:00:00', '2099-02-28 23:59:59'],
    ['Upcoming fixed amount', 2, 1, '2099-02-01 00:00:00', '2099-02-28 23:59:59'],
] as [$name, $kind, $status, $start, $end]) {
    Db::table('marketing_coupon')->insert([
        'site_id' => 991, 'coupon_name' => $name, 'coupon_type' => 1, 'created_by_merchant_admin' => 99,
        'promotion_kind' => $kind, 'funding_source' => 2, 'status' => $status, 'valid_start' => $start, 'valid_end' => $end,
    ]);
}
$coupons = $container->get(\App\Controller\Admin\CouponController::class);
setRequest(['merchantOwned' => 1, 'promotionKind' => 3, 'enabled' => 1, 'lifecycle' => 'scheduled',
    'validFrom' => '2099-02-12 00:00:00', 'validTo' => '2099-02-13 00:00:00']);
$monitor = $coupons->index()['data']['list'];
check(array_column($monitor, 'coupon_name') === ['Upcoming code'], 'monitor combines date, enabled, lifecycle and promotion-kind filters');
check($monitor[0]['lifecycle'] === 'scheduled', 'monitor returns lifecycle separately from the raw enabled status');

$couponId = (int) Db::table('marketing_coupon')->insertGetId([
    'site_id' => 991, 'coupon_name' => 'Platform code template', 'coupon_type' => 1, 'discount_value' => 1000,
    'funding_source' => 2, 'status' => 1, 'valid_type' => 2, 'valid_days' => 10,
]);
setRequest(['code' => 'M14-REDEEM', 'couponId' => $couponId, 'name' => 'Platform issued code']);
$promoCode = (int) $promotions->codeSave()['data']['id'];
check((int) Db::table('marketing_promo_code')->find($promoCode)->coupon_id === $couponId, 'admin-issued code stores the selected coupon template');
\Mtrip\Shared\Context\UserContext::set(['site_id' => 991, 'user_id' => 1902]);
setRequest(['code' => 'M14-REDEEM', 'siteId' => 991]);
$consumer = $container->get(\App\Controller\App\MarketingController::class);
$received = $consumer->redeemPromoCode()['data'];
check($received['receiveId'] > 0 && (int) Db::table('marketing_promo_code')->find($promoCode)->usage_count === 1,
    'consumer redeems the admin-created code and usage increments once');

setRequest(['title' => 'Invalid times', 'startTime' => '2099-03-01 00:00:00', 'endTime' => '2099-02-01 00:00:00']);
rejects(40001, fn () => $campaigns->save(), 'campaign rejects a reversed schedule');
foreach ([
    'platform-wide' => [0, '2020-01-01 00:00:00', '2099-01-01 00:00:00', true],
    'future' => [991, '2099-01-01 00:00:00', null, false],
    'ended' => [991, null, '2020-01-01 00:00:00', false],
    'out-of-scope' => [992, null, null, false],
] as $name => [$siteId, $start, $end, $visible]) {
    $activity = (int) Db::table('marketing_campaign')->insertGetId([
        'site_id' => $siteId, 'title' => $name, 'status' => 1, 'start_time' => $start, 'end_time' => $end,
    ]);
    setRequest(['id' => $activity]);
    check(in_array($activity, array_column($consumer->campaigns()['data'], 'id'), true) === $visible, "$name campaign list respects date and site");
    if ($visible) {
        check($consumer->campaignDetail()['data']['id'] === $activity, "$name campaign detail matches the list");
    } else {
        rejects(40401, fn () => $consumer->campaignDetail(), "$name campaign detail is unavailable");
    }
}

AdminContext::set($super);
setRequest(['siteId' => 991, 'couponName' => 'Requires funding', 'couponType' => 1, 'discountValue' => 1000,
    'fundingSource' => 1, 'goodsScope' => 1, 'validType' => 2, 'validDays' => 5, 'stackable' => 1]);
$fundedCoupon = (int) $coupons->add()['data']['id'];
check((int) Db::table('marketing_coupon')->find($fundedCoupon)->stackable === 1, 'admin can configure a coupon for stacking after Long Stay discount');
setRequest(['id' => $fundedCoupon]);
rejects(40901, fn () => $coupons->publish(), 'new platform-funded coupon cannot publish without approval');
setRequest(['targetType' => 'coupon', 'targetId' => $fundedCoupon, 'amount' => '10000', 'reason' => 'Coupon launch']);
$couponRequest = (int) $funding->requestFunding()['data']['id'];
AdminContext::set($finance);
setRequest(['id' => $couponRequest, 'action' => 'approve']);
$funding->decide();
AdminContext::set($super);
setRequest(['id' => $fundedCoupon]);
$coupons->publish();
check((int) Db::table('marketing_coupon')->find($fundedCoupon)->status === 1, 'independent coupon funding approval permits publication');

$invitedMerchant = merchantFixture();
$outsideMerchant = merchantFixture(992);
AdminContext::set($operator);
setRequest(['title' => 'Selected merchants', 'fundingSource' => 2, 'inviteMode' => 1,
    'merchantIds' => [$invitedMerchant], 'goal' => 'New bookings', 'rewardType' => 'coupon']);
$invitation = (int) $campaigns->save()['data']['id'];
check(Db::table('marketing_campaign_participant')->where('campaign_id', $invitation)->where('merchant_id', $invitedMerchant)->exists(),
    'a targeted campaign creates a pending invitation for the selected merchant');
setRequest(['id' => $invitation, 'merchantIds' => [$outsideMerchant]]);
rejects(40001, fn () => $campaigns->save(), 'site campaign cannot invite a merchant from another site');

AdminContext::set($super);
$storeId = (int) Db::table('merchant_store')->insertGetId([
    'site_id' => 991, 'merchant_id' => $invitedMerchant, 'store_name' => 'Funded stay', 'business_type' => 'hotel', 'status' => 1,
]);
$tier = ['siteId' => 991, 'propertyId' => $storeId, 'minNights' => 7, 'maxNights' => 21,
    'discountRate' => 10, 'offerSource' => 'platform', 'platformFundingPct' => 20];
$longstay = $container->get(\App\Controller\Admin\LongstayController::class);
setRequest($tier + ['status' => 1]);
rejects(40901, fn () => $longstay->save(), 'platform-funded Long Stay cannot activate without its own approval');
setRequest($tier + ['status' => 2]);
$tierId = (int) $longstay->save()['data']['id'];
setRequest(['targetType' => 'longstay', 'targetId' => $tierId, 'amount' => '10000', 'reason' => 'Long Stay launch']);
$tierRequest = (int) $funding->requestFunding()['data']['id'];
AdminContext::set($finance);
setRequest(['id' => $tierRequest, 'action' => 'approve']);
$funding->decide();
AdminContext::set($super);
setRequest($tier + ['id' => $tierId, 'status' => 1]);
$longstay->save();
check((int) Db::table('marketing_longstay_tier')->find($tierId)->status === 1, 'approved Long Stay can be activated');

$analytics = $container->get(\App\Controller\Admin\CampaignAnalyticsController::class);
Db::table('marketing_campaign')->where('id', $invitation)->update(['status' => 1]);
setRequest(['items' => [
    ['campaignId' => $invitation, 'source' => 'campaign_page', 'count' => 10],
    ['campaignId' => $invitation, 'source' => 'campaign_page', 'event' => 'click', 'count' => 2],
]]);
$consumer->impression();
AdminContext::set($operator);
setRequest(['campaignId' => $invitation]);
$report = $analytics->overview()['data'];
check($report['impressions'] === 10 && $report['clicks'] === 2 && $report['ctr'] === 20.0,
    'campaign analytics counts impressions and clicks separately');

$voucherTemplate = (int) Db::table('marketing_coupon')->insertGetId([
    'site_id' => 991, 'coupon_name' => 'Voucher benefit', 'coupon_type' => 1, 'discount_value' => 1000,
    'funding_source' => 2, 'status' => 0, 'valid_type' => 2, 'valid_days' => 10,
]);
setRequest(['name' => 'Limited voucher', 'couponId' => $voucherTemplate, 'quantity' => 1, 'status' => 1]);
$voucher = (int) $promotions->voucherSave()['data']['id'];
check((int) Db::table('marketing_voucher')->find($voucher)->coupon_id === $voucherTemplate, 'voucher binds its dedicated coupon template');
Db::table('marketing_coupon')->where('id', $voucherTemplate)->update(['status' => 1]);
setRequest(['couponId' => $voucherTemplate]);
$voucherReceive = (int) $consumer->claim()['data']['receiveId'];
check((int) Db::table('marketing_coupon_receive')->find($voucherReceive)->voucher_id === $voucher
    && (int) Db::table('marketing_voucher')->find($voucher)->claimed === 1, 'claim records the voucher and updates its count');
rejects(40901, fn () => $consumer->claim(), 'voucher cannot issue more than its configured quantity');

$welcomeTemplate = (int) Db::table('marketing_coupon')->insertGetId([
    'site_id' => 991, 'coupon_name' => 'First completed booking reward', 'coupon_type' => 1, 'discount_value' => 1000,
    'funding_source' => 2, 'status' => 0, 'valid_type' => 2, 'valid_days' => 7,
]);
setRequest(['name' => 'First completed booking', 'rewardType' => 'first_booking', 'couponId' => $welcomeTemplate, 'status' => 1]);
$welcome = (int) $promotions->welcomeSave()['data']['id'];
Db::table('marketing_coupon')->where('id', $welcomeTemplate)->update(['status' => 1]);
$order = ['id' => 111, 'site_id' => 991, 'user_id' => 1902, 'order_type' => 1, 'booking_status' => 2, 'pay_amount' => 5000];
\Mtrip\Shared\Support\WelcomeReward::onCompletedBooking($order);
check((int) Db::table('marketing_coupon')->find($welcomeTemplate)->received_count === 0, 'paid but unfulfilled booking has no welcome reward');
$order['booking_status'] = 4;
\Mtrip\Shared\Support\WelcomeReward::onCompletedBooking($order);
\Mtrip\Shared\Support\WelcomeReward::onCompletedBooking($order);
check(Db::table('marketing_welcome_reward_grant')->where('reward_id', $welcome)->count() === 1
    && (int) Db::table('marketing_coupon')->find($welcomeTemplate)->received_count === 1, 'first fulfilled booking issues one welcome reward even when repeated');

$ticketGoods = (int) Db::table('goods_info')->insertGetId([
    'site_id' => 991, 'merchant_id' => $invitedMerchant, 'goods_type' => 2, 'goods_name' => 'Participating ticket',
]);
$ticketCoupon = (int) Db::table('marketing_coupon')->insertGetId([
    'site_id' => 991, 'coupon_name' => 'Campaign ticket coupon', 'coupon_type' => 1, 'goods_scope' => 2,
    'discount_value' => 1000, 'status' => 1, 'valid_type' => 2, 'valid_days' => 5,
]);
Db::table('marketing_campaign')->where('id', $invitation)->update(['coupon_ids' => json_encode([$ticketCoupon])]);
Db::table('marketing_campaign_participant')->where('campaign_id', $invitation)->where('merchant_id', $invitedMerchant)->update(['status' => 1]);
setRequest(['couponId' => $ticketCoupon]);
$ticketReceipt = (int) $consumer->claim()['data']['receiveId'];
$ticketSnapshot = json_decode(Db::table('marketing_coupon_receive')->find($ticketReceipt)->rules_snapshot, true);
check(json_decode($ticketSnapshot['goods_ids'], true) === [$ticketGoods], 'campaign can issue ticket coupons limited to a participating merchant');
setRequest(['campaignId' => $invitation]);
$report = $analytics->overview()['data'];
check($report['claims'] === 1 && $report['bookings'] === 0 && $report['completedBookings'] === 0,
    'campaign funnel reports attributed claims separately from bookings and completed bookings');

setRequest(['siteId' => 992]);
$overview = $campaigns->overview()['data'];
check($overview['activeCampaigns'] === 2 && $overview['claims'] === 1,
    'campaign overview reads live schedule and attributed claims for the operator site');
check((float) $overview['budget']['total'] === 100000.0 && (float) $overview['budget']['reserved'] === 80000.0,
    'campaign overview ignores forged site and reads the same approved budget and reservation ledger');

setRequest(['id' => $invitation, 'priority' => 20]);
$campaigns->save();
check((int) (Db::table('marketing_campaign')->find($invitation)->priority ?? 0) === 20,
    'campaign priority is configurable independently of display order');
$priorityReceipts = [];
$priorityCampaigns = [];
$priorityTemplates = [];
foreach ([[10, 400], [30, 200]] as [$priority, $discount]) {
    $template = (int) Db::table('marketing_coupon')->insertGetId([
        'site_id' => 991, 'coupon_name' => 'Priority ' . $priority, 'coupon_type' => 1, 'goods_scope' => 2,
        'discount_value' => $discount, 'status' => 1, 'valid_type' => 2, 'valid_days' => 5,
    ]);
    setRequest(['title' => 'Priority ' . $priority, 'merchantIds' => [$invitedMerchant], 'inviteMode' => 1,
        'couponIds' => [$template], 'priority' => $priority, 'fundingSource' => 2, 'status' => 1]);
    $campaign = (int) $campaigns->save()['data']['id'];
    $priorityCampaigns[$priority] = $campaign;
    $priorityTemplates[$priority] = $template;
    Db::table('marketing_campaign_participant')->where('campaign_id', $campaign)->update(['status' => 1]);
    \Mtrip\Shared\Context\UserContext::set(['site_id' => 991, 'user_id' => 1903]);
    setRequest(['couponId' => $template]);
    $priorityReceipts[$priority] = $consumer->claim()['data']['receiveId'];
    if ($priority === 30) {
        setRequest(['id' => $campaign, 'priority' => 0, 'status' => 2]);
        $campaigns->save();
    }
}
setRequest(['siteId' => 991, 'orderType' => 2, 'goodsId' => $ticketGoods, 'amount' => 1000]);
$matches = $consumer->couponMatchList()['data'];
check($matches['best']['couponId'] === $priorityReceipts[30]
    && $matches['best']['discount'] === 200.0 && $consumer->bestMatch()['data'] === $matches['best'],
    'recommendations prefer higher claim-time campaign priority after the activity is edited and paused');
check(count(array_filter($matches['list'], static fn (array $coupon) => $coupon['unusableReason'] === null)) === 2,
    'non-recommended campaign claims remain redeemable under their original terms');

setRequest(['code' => 'M14-CAMPAIGN-CODE', 'couponId' => $priorityTemplates[10], 'campaignId' => $priorityCampaigns[30]]);
rejects(40001, fn () => $promotions->codeSave(), 'campaign code must use a coupon configured for the selected campaign');
setRequest(['id' => $priorityCampaigns[30], 'couponIds' => array_values($priorityTemplates), 'status' => 1, 'priority' => 30]);
$campaigns->save();
setRequest(['code' => 'M14-CAMPAIGN-CODE', 'couponId' => $priorityTemplates[10], 'campaignId' => $priorityCampaigns[30]]);
$linkedCode = (int) $promotions->codeSave()['data']['id'];
\Mtrip\Shared\Context\UserContext::set(['site_id' => 991, 'user_id' => 1904]);
setRequest(['code' => 'M14-CAMPAIGN-CODE']);
$linkedReceipt = Db::table('marketing_coupon_receive')->find($consumer->redeemPromoCode()['data']['receiveId']);
check((int) $linkedReceipt->campaign_id === $priorityCampaigns[30],
    'a shared template redeemed by code is attributed to the explicitly linked campaign');
setRequest(['id' => $priorityCampaigns[30], 'status' => 2]);
$campaigns->save();
\Mtrip\Shared\Context\UserContext::set(['site_id' => 991, 'user_id' => 1905]);
setRequest(['code' => 'M14-CAMPAIGN-CODE']);
rejects(40914, fn () => $consumer->redeemPromoCode(), 'a paused campaign blocks its linked code even if the same coupon is available elsewhere');
check((int) Db::table('marketing_promo_code')->find($linkedCode)->usage_count === 1, 'failed linked redemption does not increment usage');

foreach ([[991, 1, 4, 3], [991, 1, 3, 2], [991, 2, 0, 2], [992, 1, 4, 3]] as $index => [$siteId, $type, $bookingStatus, $orderStatus]) {
    Db::table('order_main')->insert([
        'order_no' => 'M14-ANALYTICS-' . $index, 'site_id' => $siteId, 'order_type' => $type,
        'booking_status' => $bookingStatus, 'order_status' => $orderStatus, 'coupon_id' => $linkedReceipt->id,
        'goods_name' => 'QA booking', 'sku_name' => 'QA option', 'contact_name' => '', 'contact_phone' => '',
    ]);
}
AdminContext::set($operator);
setRequest(['siteId' => 992, 'campaignId' => $priorityCampaigns[30]]);
$report = $analytics->overview()['data'];
check($report['claims'] === 2 && $report['bookings'] === 3 && $report['completedBookings'] === 2,
    'campaign report separates claims, checkout and ticket redemption while excluding cross-site orders');

<?php

declare(strict_types=1);

// Run in the local order-service container with its dependencies and migrated test database.
use Hyperf\DbConnection\Db;
use Mtrip\Shared\Affiliate\BookingEarnings;
use Mtrip\Shared\Affiliate\ConsumerPayout;
use Mtrip\Shared\Exception\BusinessException;

define('BASE_PATH', getcwd());
require BASE_PATH . '/vendor/autoload.php';
Hyperf\Di\ClassLoader::init();
require BASE_PATH . '/config/container.php';

function expectValue($actual, $expected, string $case): void
{
    if ($actual != $expected) throw new RuntimeException("$case: expected $expected, got $actual");
    echo "PASS $case\n";
}

function blocked(callable $fn, string $case): void
{
    try { $fn(); } catch (BusinessException) { echo "PASS $case\n"; return; }
    throw new RuntimeException("Expected rejection: $case");
}

Db::beginTransaction();
try {
    $site = random_int(710000,990000);
    $user = $site * 100;
    $now = gmdate('Y-m-d H:i:s');
    $owner = Db::table('consumer_affiliate_profile')->insertGetId(['site_id' => $site,'user_id' => $user,'affiliate_type' => 'agent',
        'status' => 1,'activated_at' => $now,'updated_at' => $now]);
    $other = Db::table('consumer_affiliate_profile')->insertGetId(['site_id' => $site,'user_id' => $user + 1,'affiliate_type' => 'merchant',
        'status' => 2,'activated_at' => $now,'updated_at' => $now]);
    $profile = ConsumerPayout::lockProfile($site, $owner);
    $rule = ['site_id' => $site,'effective_at' => $now,'referral_mode' => 'fixed','referral_value' => 1000,'booking_mode' => 'percent',
        'booking_value' => 20,'allow_stack' => 1,'minimum' => 100,'maximum' => 100000,'eta' => '2 days','operator_id' => 1];
    $ruleId = Db::table('consumer_affiliate_rule')->insertGetId($rule + ['affiliate_type' => 'agent','freeze_days' => 0]);
    Db::table('consumer_affiliate_stack_campaign')->insert(['rule_id' => $ruleId, 'campaign_id' => 123]);
    Db::table('consumer_affiliate_rule')->insert($rule + ['affiliate_type' => 'merchant','freeze_days' => 2]);
    Db::table('user_referral')->insert(['site_id' => $site,'inviter_user_id' => $user + 1,'invitee_user_id' => $user,'consumer_affiliate_id' => $other]);
    $order = ['id' => $user,'order_no' => 'AFF' . $site,'user_id' => $user,'site_id' => $site,
        'platform_commission' => 45000,'pay_amount' => 300000,'pay_at_hotel' => 0,'coupon_snapshot' => '{"campaignId":123}'];
    BookingEarnings::checkIn($order);
    $totals = fn () => ConsumerPayout::summary($profile)['totals'];
    expectValue($totals()->pending, 9000, 'platform commission base and pending check-in');
    expectValue(ConsumerPayout::earnings($site, $other)->first()->state, 'held', 'suspended registration owner held');
    BookingEarnings::checkOut($order);
    expectValue($totals()->available, 9000, 'checkout releases zero-day freeze');
    $second = array_merge($order, ['id' => $user + 1,'order_no' => 'AFFB' . $site]);
    BookingEarnings::checkIn($second);
    expectValue(Db::table('consumer_affiliate_earning')->where('order_id', $second['id'])->count(), 1, 'no repeat registration reward');
    $provider = Db::table('consumer_affiliate_payout_provider')->insertGetId(['site_id' => $site,'name' => 'Test','kind' => 'wallet','enabled' => 1]);
    $account = Db::table('consumer_affiliate_payout_account')->insertGetId(['site_id' => $site,'affiliate_id' => $owner,'provider_id' => $provider,
        'holder_cipher' => 'fixture','number_cipher' => 'fixture','number_hash' => hash('sha256','fixture'),'number_suffix' => '0001','status' => 1]);
    blocked(fn () => ConsumerPayout::submit($site, $owner, $account + 1, '1000','bad-account-key'), 'reject other account');
    blocked(fn () => ConsumerPayout::submit($site + 1, $owner, $account, '1000','bad-site-request'), 'reject other site');
    blocked(fn () => ConsumerPayout::submit($site, $owner, $account, '99','below-minimum'), 'minimum limit');
    $submit = fn (string $key, string $amount) => ConsumerPayout::submit($site, $owner, $account, $amount, $key);
    $request = fn (int $id) => Db::table('consumer_affiliate_withdrawal')->where('id', $id)->first();
    $id = $submit('request-key-one','8000');
    expectValue($id, $submit('request-key-one','8000'), 'idempotent submission');
    expectValue($totals()->available, 1000, 'reserve');
    blocked(fn () => $submit('request-key-two','2000'), 'overdraft prevented');
    ConsumerPayout::transition($request($id),'rejected','Wrong details','',1);
    expectValue($totals()->available, 9000, 'rejection releases reservation');
    $id = $submit('request-failed-one','8000');
    ConsumerPayout::transition($request($id),'approved','','',1);
    ConsumerPayout::transition($request($id),'failed','Bank confirmed failure','',1);
    expectValue($totals()->available, 9000, 'confirmed failure releases reservation');
    $id = $submit('request-paid-one','8000');
    ConsumerPayout::transition($request($id),'approved','','',1);
    $accountProfile = Db::table('consumer_affiliate_profile')->where('id', $owner);
    $accountProfile->update(['status' => 2]);
    blocked(fn () => ConsumerPayout::transition($request($id),'paid','','TEST-BANK-1',1), 'suspension after approval blocks payment');
    $accountProfile->update(['status' => 1]);
    ConsumerPayout::transition($request($id),'paid','','TEST-BANK-1',1);
    expectValue($totals()->withdrawn, 8000, 'paid transfer');
    Db::table('order_refund')->insert(['site_id' => $site,'order_id' => $user,'refund_no' => 'R' . $site,'order_no' => $order['order_no'],
        'refund_amount' => 150000,'status' => 3]);
    BookingEarnings::refund($order,'R' . $site,false);
    BookingEarnings::refund($order,'R' . $site,false);
    $adjust = Db::table('consumer_affiliate_adjustment')->where('affiliate_id',$owner);
    expectValue($adjust->sum('amount'), 3500, 'paid shortfall requires review once');
    expectValue($totals()->available, 0, 'unpaid part reversed');
    BookingEarnings::checkOut($second);
    expectValue($totals()->available, 9000, 'pending adjustment does not debit');
    $adjust->update(['status' => 'approved']);
    expectValue($totals()->available, 5500, 'approved adjustment offsets future income');
    Db::table('consumer_affiliate_earning')->where('affiliate_id',$other)->update(['held' => 0]);
    expectValue(ConsumerPayout::earnings($site,$other)->first()->state, 'pending', 'freeze persists after review');

    $newGuest = $user + 2;
    Db::table('user_referral')->insert(['site_id' => $site,'inviter_user_id' => $user + 1,'invitee_user_id' => $newGuest,'consumer_affiliate_id' => $other]);
    Db::table('consumer_affiliate_promo')->insert(['site_id' => $site,'promo_code_id' => $user,'affiliate_id' => $owner]);
    Db::table('marketing_promo_code_redeem')->insert(['site_id' => $site,'promo_code_id' => $user,'user_id' => $newGuest,
        'coupon_id' => 123,'code' => 'FIXTURE','receive_id' => $user]);
    expectValue(BookingEarnings::promoOwner($site,$newGuest,$user), $owner, 'only the explicitly mapped redeemed code identifies B');
    expectValue(BookingEarnings::promoOwner($site,$newGuest,$user + 1), 0, 'another coupon issue does not inherit B');
    $promoOrder = array_merge($order, ['user_id' => $newGuest,'id' => $user + 2,
        'coupon_snapshot' => json_encode(['campaignId' => 999,'consumerAffiliateId' => $owner])]);
    BookingEarnings::checkIn($promoOrder);
    BookingEarnings::checkOut($promoOrder);
    expectValue(Db::table('consumer_affiliate_earning')->where('order_id',$promoOrder['id'])->count(), 1, 'unconfigured campaign cannot stack');
    expectValue(Db::table('user_referral')->where('invitee_user_id',$newGuest)->value('consumer_affiliate_id'), $other, 'registration owner A unchanged');
    $plain = array_merge($promoOrder, ['id' => $user + 3, 'coupon_snapshot' => null]);
    BookingEarnings::checkIn($plain);
    BookingEarnings::checkOut($plain);
    expectValue(Db::table('consumer_affiliate_earning')->where('order_id',$plain['id'])->value('affiliate_id'), $other, 'eligible later stay awards A once');
    $plain['id']++;
    BookingEarnings::checkIn($plain);
    expectValue(Db::table('consumer_affiliate_earning')->where('order_id',$plain['id'])->count(), 0, 'independent subsequent stay earns no referral commission');

    $hotel = array_merge($order,['id' => $user + 5,'order_no' => 'HOT' . $site,'pay_at_hotel' => 1]);
    BookingEarnings::checkIn($hotel);
    Db::table('order_refund')->insert(['site_id' => $site,'order_id' => $hotel['id'],'refund_no' => 'H' . $site,
        'order_no' => $hotel['order_no'],'refund_amount' => 15000,'refund_hotel_commission' => 4500,'status' => 3]);
    BookingEarnings::refund($hotel,'H' . $site,false);
    expectValue(Db::table('consumer_affiliate_earning')->where('order_id',$hotel['id'])->value('amount'), 8100, 'hotel refund uses only returned commission');
    $cancelId = $submit('request-cancelled','100');
    $before = $totals()->available;
    ConsumerPayout::transition($request($cancelId),'cancelled','Cancelled by affiliate','',0);
    expectValue($totals()->available,$before + 100,'pre-processing cancellation releases funds');
} finally {
    Db::rollBack();
}

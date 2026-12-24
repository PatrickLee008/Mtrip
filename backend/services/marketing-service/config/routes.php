<?php

declare(strict_types=1);

/**
 * marketing-service 路由总表(管理端 /api/v1/admin/marketing/*)
 * 活动/Banner/积分商城归后续迭代;本期落地优惠券模板 + 领券记录
 */

use App\Controller\Admin\AffiliateController;
use App\Controller\Admin\AffiliatePayoutAccountController;
use App\Controller\Admin\CampaignController;
use App\Controller\Admin\CouponController;
use App\Controller\Admin\LongstayController;
use App\Controller\Admin\PromotionController;
use App\Controller\App\MarketingController;
use App\Controller\Merchant\CampaignController as MerchantCampaignController;
use App\Controller\Merchant\PromotionController as MerchantPromotionController;
use Hyperf\HttpServer\Router\Router;
use Mtrip\Shared\Middleware\AdminAuthMiddleware;
use Mtrip\Shared\Middleware\MerchantAuthMiddleware;
use Mtrip\Shared\Middleware\OperationLogMiddleware;
use Mtrip\Shared\Middleware\UserAuthMiddleware;

// 健康检查(网关探活)
Router::get('/healthz', static fn () => ['status' => 'ok', 'service' => 'marketing-service']);

// C端营销:促销中心 / 领券中心 / 我的券 / 自动择优(登录态)
Router::addGroup('/api/v1/app/marketing', static function () {
    Router::get('/promotion/banners', [MarketingController::class, 'promotionBanners']);
    Router::get('/campaigns', [MarketingController::class, 'campaigns']);
    Router::get('/campaign/detail', [MarketingController::class, 'campaignDetail']);
    Router::get('/coupon/available', [MarketingController::class, 'availableCoupons']);
    Router::get('/coupon/detail', [MarketingController::class, 'couponDetail']);
    Router::post('/coupon/claim', [MarketingController::class, 'claim']);
    Router::post('/coupon/redeem', [MarketingController::class, 'redeemPromoCode']);
    Router::get('/coupon/my', [MarketingController::class, 'myCoupons']);
    Router::get('/coupon/best-match', [MarketingController::class, 'bestMatch']);
    Router::get('/coupon/match-list', [MarketingController::class, 'couponMatchList']);
    // M8 促销曝光上报(促销中心列表/详情渲染时批量累加;按日聚合表 marketing_promotion_impression)
    Router::post('/impression', [MarketingController::class, 'impression']);
}, [
    'middleware' => [UserAuthMiddleware::class],
]);

Router::addGroup('/api/v1/admin/marketing', static function () {
    Router::get('/coupon/list', [CouponController::class, 'index']);
    Router::get('/coupon/detail', [CouponController::class, 'detail']);
    Router::post('/coupon/add', [CouponController::class, 'add']);
    Router::post('/coupon/update', [CouponController::class, 'update']);
    Router::post('/coupon/publish', [CouponController::class, 'publish']);
    Router::post('/coupon/toggle-status', [CouponController::class, 'toggleStatus']);
    Router::post('/coupon/finish', [CouponController::class, 'finish']);
    Router::post('/coupon/delete', [CouponController::class, 'remove']);
    Router::get('/coupon/receives', [CouponController::class, 'receives']);
    // 长住折扣梯度(PRD 模块2.1)
    Router::get('/longstay/proposals', [LongstayController::class, 'proposals']);
    Router::post('/longstay/review', [LongstayController::class, 'review']);
    Router::get('/longstay/list', [LongstayController::class, 'index']);
    Router::post('/longstay/save', [LongstayController::class, 'save']);
    Router::post('/longstay/delete', [LongstayController::class, 'delete']);
    // 促销中心活动(PRD 模块6.1)
    Router::get('/campaign/list', [CampaignController::class, 'index']);
    Router::get('/campaign/overview', [CampaignController::class, 'overview']);
    Router::get('/campaign/history', [CampaignController::class, 'history']);
    Router::get('/campaign/analytics', [\App\Controller\Admin\CampaignAnalyticsController::class, 'overview']);
    Router::get('/campaign/funding/budget', [\App\Controller\Admin\CampaignFundingController::class, 'budget']);
    Router::post('/campaign/funding/budget', [\App\Controller\Admin\CampaignFundingController::class, 'saveBudget']);
    Router::get('/campaign/funding/requests', [\App\Controller\Admin\CampaignFundingController::class, 'index']);
    Router::post('/campaign/funding/request', [\App\Controller\Admin\CampaignFundingController::class, 'requestFunding']);
    Router::post('/campaign/funding/decision', [\App\Controller\Admin\CampaignFundingController::class, 'decide']);
    Router::get('/campaign/withdrawals', [CampaignController::class, 'withdrawals']);
    Router::post('/campaign/withdrawal-decision', [CampaignController::class, 'withdrawalDecision']);
    Router::post('/campaign/save', [CampaignController::class, 'save']);
    Router::post('/campaign/toggle-status', [CampaignController::class, 'toggleStatus']);
    Router::post('/campaign/delete', [CampaignController::class, 'remove']);
    // 促销独立实体(Super Admin Portal 模块05):代金券/促销码/新客奖励
    Router::get('/voucher/list', [PromotionController::class, 'vouchers']);
    Router::post('/voucher/save', [PromotionController::class, 'voucherSave']);
    Router::post('/voucher/delete', [PromotionController::class, 'voucherDelete']);
    Router::get('/promo-code/list', [PromotionController::class, 'codes']);
    Router::post('/promo-code/save', [PromotionController::class, 'codeSave']);
    Router::post('/promo-code/delete', [PromotionController::class, 'codeDelete']);
    Router::get('/welcome/list', [PromotionController::class, 'welcomes']);
    Router::get('/welcome/grants', [PromotionController::class, 'welcomeGrants']);
    Router::post('/welcome/save', [PromotionController::class, 'welcomeSave']);
    Router::post('/welcome/delete', [PromotionController::class, 'welcomeDelete']);
}, [
    'middleware' => [AdminAuthMiddleware::class, OperationLogMiddleware::class],
]);

// Merchant App M8: promotions owned by the current merchant scope.
Router::addGroup('/api/v1/merchant/promotions', static function () {
    Router::get('/summary', [MerchantPromotionController::class, 'summary']);
    Router::get('/list', [MerchantPromotionController::class, 'index']);
    Router::get('/detail', [MerchantPromotionController::class, 'detail']);
    // 抽屉选项集(物业 + 房型 + 只读币种),一次取齐
    Router::get('/options', [MerchantPromotionController::class, 'options']);
    // 效果分析:曝光/领券/核销/预订/转化率/促销收益/商户出资/ROI
    Router::get('/performance', [MerchantPromotionController::class, 'performance']);
    Router::post('/add', [MerchantPromotionController::class, 'add']);
    Router::post('/update', [MerchantPromotionController::class, 'update']);
    Router::post('/duplicate', [MerchantPromotionController::class, 'duplicate']);
    Router::post('/publish', [MerchantPromotionController::class, 'publish']);
    Router::post('/toggle-status', [MerchantPromotionController::class, 'toggleStatus']);
    Router::post('/end', [MerchantPromotionController::class, 'end']);
    Router::post('/delete', [MerchantPromotionController::class, 'remove']);
}, [
    'middleware' => [MerchantAuthMiddleware::class, OperationLogMiddleware::class],
]);

// Merchant App M8: platform campaign participation (accept / decline invitations).
// ⚠ 新增二级模块 `campaigns` 已同步登记网关 map $merchant_module(硬约定,漏登记网关返回 404)
Router::addGroup('/api/v1/merchant/campaigns', static function () {
    Router::get('/summary', [MerchantCampaignController::class, 'summary']);
    Router::get('/list', [MerchantCampaignController::class, 'index']);
    Router::get('/detail', [MerchantCampaignController::class, 'detail']);
    Router::post('/respond', [MerchantCampaignController::class, 'respond']);
    Router::post('/withdraw', [MerchantCampaignController::class, 'withdraw']);
}, [
    'middleware' => [MerchantAuthMiddleware::class, OperationLogMiddleware::class],
]);

// ============================================================
// 带货达人与联盟(Super Admin Portal Phase 2)前缀 /api/v1/admin/affiliate/*
// 网关 map:affiliate → marketing_service(deploy/openresty/conf.d/mtrip.conf)
// ============================================================
Router::addGroup('/api/v1/admin/affiliate', static function () {
    // 申请审核
    Router::get('/application/list', [AffiliateController::class, 'applications']);
    Router::post('/application/approve', [AffiliateController::class, 'applicationApprove']);
    Router::post('/application/reject', [AffiliateController::class, 'applicationReject']);
    // 合作方名录
    Router::get('/partner/list', [AffiliateController::class, 'partners']);
    Router::post('/partner/toggle-status', [AffiliateController::class, 'partnerToggle']);
    Router::get('/partner/consumer-access', [AffiliateController::class, 'consumerAccess']);
    Router::post('/partner/consumer-access', [AffiliateController::class, 'setConsumerAccess']);
    Router::get('/payout-providers', [AffiliatePayoutAccountController::class, 'providers']);
    Router::post('/payout-providers/save', [AffiliatePayoutAccountController::class, 'saveProvider']);
    Router::get('/payout-accounts', [AffiliatePayoutAccountController::class, 'index']);
    Router::post('/payout-accounts/inspect', [AffiliatePayoutAccountController::class, 'inspect']);
    Router::post('/payout-accounts/review', [AffiliatePayoutAccountController::class, 'review']);
    // 联盟计划
    Router::get('/program', [AffiliateController::class, 'program']);
    Router::post('/program/save', [AffiliateController::class, 'programSave']);
    // 联盟折扣码
    Router::get('/code/list', [AffiliateController::class, 'codes']);
    Router::post('/code/save', [AffiliateController::class, 'codeSave']);
    Router::post('/code/delete', [AffiliateController::class, 'codeDelete']);
    // 奖励钱包
    Router::get('/wallet/commission-log', [AffiliateController::class, 'commissionLog']);
    Router::get('/wallet/withdraw-list', [AffiliateController::class, 'withdraws']);
    Router::get('/consumer-finance/index', [\App\Controller\Admin\ConsumerAffiliateFinanceController::class, 'index']);
    Router::get('/consumer-finance/report', [\App\Controller\Admin\ConsumerAffiliateFinanceController::class, 'report']);
    Router::post('/consumer-finance/rule', [\App\Controller\Admin\ConsumerAffiliateFinanceController::class, 'rule']);
    Router::post('/consumer-finance/promo', [\App\Controller\Admin\ConsumerAffiliateFinanceController::class, 'promo']);
    Router::post('/consumer-finance/inspect', [\App\Controller\Admin\ConsumerAffiliateFinanceController::class, 'inspect']);
    Router::post('/consumer-finance/transfer', [\App\Controller\Admin\ConsumerAffiliateFinanceController::class, 'transfer']);
    Router::post('/consumer-finance/review', [\App\Controller\Admin\ConsumerAffiliateFinanceController::class, 'review']);
    Router::get('/wallet/policy', [AffiliateController::class, 'payoutPolicy']);
    Router::post('/wallet/policy', [AffiliateController::class, 'savePayoutPolicy']);
    Router::post('/wallet/withdraw-request', [AffiliateController::class, 'withdrawRequest']);
    Router::post('/wallet/recovery', [AffiliateController::class, 'reviewRecovery']);
    Router::post('/wallet/withdraw-pay', [AffiliateController::class, 'withdrawPay']);
    Router::post('/wallet/adjust', [AffiliateController::class, 'walletAdjust']);
    // 反欺诈
    Router::get('/fraud/list', [AffiliateController::class, 'fraudCases']);
    Router::post('/fraud/handle', [AffiliateController::class, 'fraudHandle']);
}, [
    'middleware' => [AdminAuthMiddleware::class, OperationLogMiddleware::class],
]);

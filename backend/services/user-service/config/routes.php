<?php

declare(strict_types=1);

/**
 * user-service 路由总表(双前缀)
 * - C端  /api/v1/app/*   :公开 注册/登录;受保护 UserAuthMiddleware(JWT aud=app)
 * - 管理端 /api/v1/admin/user/*:AdminAuthMiddleware + OperationLogMiddleware
 */

use App\Controller\Admin\AdminRealNameController;
use App\Controller\Admin\AdminChatController;
use App\Controller\Admin\AdminFeedbackController;
use App\Controller\Admin\AdminRiskController;
use App\Controller\Admin\AdminReferralController;
use App\Controller\Admin\AdminUserController;
use App\Controller\App\AccountController;
use App\Controller\App\AffiliatePayoutAccountController;
use App\Controller\App\AppealController;
use App\Controller\App\AuthController;
use App\Controller\App\PasswordController;
use App\Controller\App\FacebookAuthController;
use App\Controller\App\TikTokAuthController;
use App\Controller\App\AppleAuthController;
use App\Controller\AppleCallbackController;
use App\Controller\FacebookCallbackController;
use App\Controller\TikTokCallbackController;
use App\Controller\App\ChatController;
use App\Controller\App\ConsumerAffiliateController;
use App\Controller\App\FavoriteController;
use App\Controller\App\NotifyController;
use App\Controller\App\ProfileSetupController;
use App\Controller\App\ReviewMediaController;
use App\Controller\App\ReferralController;
use App\Controller\App\TravelerController;
use App\Controller\App\UserController;
use Hyperf\HttpServer\Router\Router;
use Mtrip\Shared\Middleware\AdminAuthMiddleware;
use Mtrip\Shared\Middleware\OperationLogMiddleware;
use Mtrip\Shared\Middleware\UserAuthMiddleware;

// 健康检查(网关探活)
Router::get('/healthz', static fn () => ['status' => 'ok', 'service' => 'user-service']);

// 公开接口(游客可用,须携带 X-Site-Id)
Router::post('/api/v1/app/auth/register', [AuthController::class, 'register']);
Router::post('/api/v1/app/auth/login', [AuthController::class, 'login']);
Router::post('/api/v1/app/auth/referral/open', [ConsumerAffiliateController::class, 'recordOpen']);
Router::post('/api/v1/app/auth/facebook/settings', [FacebookAuthController::class, 'settings']);
Router::post('/api/v1/app/auth/facebook/android/settings', [FacebookAuthController::class, 'androidSettings']);
Router::post('/api/v1/app/auth/facebook/android/login', [FacebookAuthController::class, 'androidLogin']);
Router::post('/api/v1/app/auth/tiktok/settings', [TikTokAuthController::class, 'settings']);
Router::post('/api/v1/app/auth/apple/settings', [AppleAuthController::class, 'settings']);
Router::post('/api/v1/app/auth/facebook/start', [FacebookAuthController::class, 'start']);
Router::post('/api/v1/app/auth/tiktok/start', [TikTokAuthController::class, 'start']);
Router::post('/api/v1/app/auth/apple/start', [AppleAuthController::class, 'start']);
Router::post('/api/v1/app/auth/facebook/exchange', [FacebookAuthController::class, 'exchange']);
Router::post('/api/v1/app/auth/tiktok/exchange', [TikTokAuthController::class, 'exchange']);
Router::post('/api/v1/app/auth/apple/exchange', [AppleAuthController::class, 'exchange']);
Router::get('/api/v1/auth/facebook/callback', [FacebookCallbackController::class, 'callback']);
Router::get('/api/v1/auth/tiktok/callback', [TikTokCallbackController::class, 'callback']);
Router::post('/api/v1/auth/apple/callback', [AppleCallbackController::class, 'callback']);
// 短信验证码(SMSPoh Verify API V3):三场景共用发码/验码,验码换一次性 verifyToken
Router::post('/api/v1/app/auth/sms/send', [AuthController::class, 'smsSend']);
Router::post('/api/v1/app/auth/sms/verify', [AuthController::class, 'smsVerify']);
Router::post('/api/v1/app/auth/login-by-sms', [AuthController::class, 'loginBySms']);
Router::post('/api/v1/app/auth/email/send', [PasswordController::class, 'sendRecoveryEmail']);
Router::post('/api/v1/app/auth/email/verify', [PasswordController::class, 'verifyRecoveryEmail']);
Router::post('/api/v1/app/auth/reset-password', [PasswordController::class, 'resetPassword']);

// 登录态接口
Router::addGroup('/api/v1/app', static function () {
    Router::post('/auth/logout', [AuthController::class, 'logout']);
    Router::post('/auth/refresh', [AuthController::class, 'refresh']);

    Router::get('/user/me', [UserController::class, 'me']);
    Router::post('/user/update', [UserController::class, 'update']);
    Router::post('/user/password/send', [PasswordController::class, 'sendChangeCode']);
    Router::post('/user/password/verify', [PasswordController::class, 'verifyChangeCode']);
    Router::post('/user/change-password', [PasswordController::class, 'changePassword']);
    // 账户安全:关联邮箱 / 关联手机号(先发码,验码通过才保存)+ 账户注销(Consumer App PRD 模块 19 / 19.2)
    Router::post('/user/email/send-code', [AccountController::class, 'emailSendCode']);
    Router::post('/user/email/bind', [AccountController::class, 'emailBind']);
    Router::post('/user/phone/send-code', [AccountController::class, 'phoneSendCode']);
    Router::post('/user/phone/bind', [AccountController::class, 'phoneBind']);
    Router::post('/user/account/delete', [AccountController::class, 'delete']);
    Router::get('/user/balance-logs', [UserController::class, 'balanceLogs']);
    Router::get('/user/points-logs', [UserController::class, 'pointsLogs']);
    Router::post('/user/feedback/add', [UserController::class, 'addFeedback']);
    Router::get('/user/feedback/list', [UserController::class, 'feedbackList']);

    // 资料向导(Set Up Profile):回填 / 第1步个人资料 / 第2步实名资料 / 图片上传
    Router::get('/user/profile-setup/detail', [ProfileSetupController::class, 'detail']);
    Router::post('/user/profile-setup/profile', [ProfileSetupController::class, 'saveProfile']);
    Router::post('/user/profile-setup/identity', [ProfileSetupController::class, 'submitIdentity']);
    Router::post('/user/upload', [ProfileSetupController::class, 'upload']);
    // 订单评价的图片 / 视频上传(goods-service review/add 按本人目录前缀校验)
    Router::post('/user/review-media', [ReviewMediaController::class, 'upload']);

    // 常旅客(Frequent Traveler)
    Router::get('/user/traveler/list', [TravelerController::class, 'list']);
    Router::post('/user/traveler/add', [TravelerController::class, 'add']);
    Router::post('/user/traveler/update', [TravelerController::class, 'update']);
    Router::post('/user/traveler/delete', [TravelerController::class, 'delete']);

    // 收藏(Saved Hotels)
    Router::get('/user/favorite/list', [FavoriteController::class, 'list']);
    Router::get('/user/favorite/status', [FavoriteController::class, 'status']);
    Router::post('/user/favorite/add', [FavoriteController::class, 'add']);
    Router::post('/user/favorite/remove', [FavoriteController::class, 'remove']);

    // 推荐返利(Refer & Earn)
    Router::get('/user/affiliate/access', [ConsumerAffiliateController::class, 'access']);
    Router::get('/user/affiliate/payout-accounts', [AffiliatePayoutAccountController::class, 'index']);
    Router::get('/user/affiliate/dashboard', [AffiliatePayoutAccountController::class, 'dashboard']);
    Router::get('/user/affiliate/history', [AffiliatePayoutAccountController::class, 'history']);
    Router::post('/user/affiliate/withdraw', [AffiliatePayoutAccountController::class, 'withdraw']);
    Router::post('/user/affiliate/cancel', [AffiliatePayoutAccountController::class, 'cancel']);
    Router::post('/user/affiliate/payout-accounts/remove', [AffiliatePayoutAccountController::class, 'remove']);
    Router::post('/user/affiliate/payout-accounts/save', [AffiliatePayoutAccountController::class, 'save']);
    Router::post('/user/affiliate/payout-accounts/default', [AffiliatePayoutAccountController::class, 'makeDefault']);
    Router::get('/user/referral/my', [ReferralController::class, 'my']);
    Router::get('/user/referral/invitees', [ReferralController::class, 'invitees']);

    // 站内通知(Notification Center)
    Router::get('/user/notify/list', [NotifyController::class, 'list']);
    Router::get('/user/notify/unread-count', [NotifyController::class, 'unreadCount']);
    Router::post('/user/notify/read', [NotifyController::class, 'read']);

    // 风控申诉(Booking Risk Appeal)
    Router::get('/user/appeal/status', [AppealController::class, 'status']);
    Router::post('/user/appeal/submit', [AppealController::class, 'submit']);

    // 在线客服 / 与酒店聊天(Chat)
    Router::get('/chat/detail', [ChatController::class, 'detail']);
    Router::post('/chat/receipt', [ChatController::class, 'receipt']);
    Router::post('/chat/ticket', [\App\Controller\ChatTransportController::class, 'ticket']);
    Router::post('/chat/upload', [\App\Controller\ChatTransportController::class, 'upload']);
    Router::post('/chat/file-ticket', [\App\Controller\ChatTransportController::class, 'fileTicket']);
    Router::get('/chat/faqs', [ChatController::class, 'faqs']);
    Router::get('/chat/conversations', [ChatController::class, 'conversations']);
    Router::get('/chat/summary', [ChatController::class, 'summary']);
    Router::post('/chat/start', [ChatController::class, 'start']);
    Router::get('/chat/messages', [ChatController::class, 'messages']);
    Router::post('/chat/send', [ChatController::class, 'send']);
    Router::post('/chat/finish', [ChatController::class, 'finish']);
    Router::post('/chat/rate', [ChatController::class, 'rate']);
    // mTrip 平台客服(PRD 模块 13):预订上下文 / 转人工
    Router::get('/chat/support/bookings', [ChatController::class, 'supportBookings']);
    Router::post('/chat/support/context', [ChatController::class, 'supportContext']);
    Router::post('/chat/support/handoff', [ChatController::class, 'supportHandoff']);
}, [
    'middleware' => [UserAuthMiddleware::class],
]);

// 管理端:C端用户管理 + 反馈处理
Router::addGroup('/api/v1/admin/user', static function () {
    Router::get('/list', [AdminUserController::class, 'index']);
    Router::get('/detail', [AdminUserController::class, 'detail']);
    Router::post('/adjust-balance', [AdminUserController::class, 'adjustBalance']);
    Router::get('/balance-logs', [AdminUserController::class, 'balanceLogs']);
    Router::get('/wallet-lots', [AdminUserController::class, 'walletLots']);
    Router::get('/wallet-adjust/list', [AdminUserController::class, 'walletAdjustList']);
    Router::post('/wallet-adjust/review', [AdminUserController::class, 'walletAdjustReview']);
    Router::post('/wallet-adjust/reverse', [AdminUserController::class, 'walletAdjustReverse']);
    Router::post('/toggle-status', [AdminUserController::class, 'toggleStatus']);
    // 账户注销:客服批准「有余额时注销」(余额届时没收)/ 撤销批准(Consumer App PRD 模块 19)
    Router::get('/deletion/report', [\App\Controller\Admin\AccountDeletionReportController::class, 'index']);
    Router::post('/deletion/export', [\App\Controller\Admin\AccountDeletionReportController::class, 'export']);
    Router::get('/deletion/list', [\App\Controller\Admin\AccountDeletionController::class, 'index']);
    Router::get('/deletion/detail', [\App\Controller\Admin\AccountDeletionController::class, 'detail']);
    Router::post('/deletion/request', [\App\Controller\Admin\AccountDeletionController::class, 'request']);
    Router::post('/deletion/prepare', [\App\Controller\Admin\AccountDeletionController::class, 'prepare']);
    Router::post('/deletion/check', [\App\Controller\Admin\AccountDeletionController::class, 'check']);
    Router::get('/deletion/config', [\App\Controller\Admin\AccountDeletionController::class, 'config']);
    Router::post('/deletion/config/save', [\App\Controller\Admin\AccountDeletionController::class, 'saveConfig']);
    Router::post('/deletion/approve', [\App\Controller\Admin\AccountDeletionController::class, 'approve']);
    Router::post('/deletion/revoke', [\App\Controller\Admin\AccountDeletionController::class, 'revoke']);
    Router::get('/feedback/list', [AdminFeedbackController::class, 'index']);
    Router::post('/feedback/handle', [AdminFeedbackController::class, 'handle']);
    // 风控与申诉(PRD 模块10.1)
    Router::get('/appeal/list', [AdminRiskController::class, 'appealList']);
    Router::post('/appeal/handle', [AdminRiskController::class, 'appealHandle']);
    Router::get('/fraud/list', [AdminRiskController::class, 'fraudList']);
    // 推荐返利记录(Super Admin Portal Phase 2 · Referral)
    Router::get('/referral-list', [AdminReferralController::class, 'index']);
    // Customer 360 + 黑名单(Super Admin Portal Phase 3)
    Router::get('/customer360', [AdminUserController::class, 'customer360']);
    Router::post('/blacklist', [AdminUserController::class, 'blacklist']);
    Router::post('/unblacklist', [AdminUserController::class, 'unblacklist']);
    // 实名审核(App 资料向导第 2 步提交的实名资料)
    Router::get('/real-name/queues', [AdminRealNameController::class, 'queues']);
    Router::get('/real-name/list', [AdminRealNameController::class, 'index']);
    Router::get('/real-name/detail', [AdminRealNameController::class, 'detail']);
    Router::post('/real-name/approve', [AdminRealNameController::class, 'approve']);
    Router::post('/real-name/reject', [AdminRealNameController::class, 'reject']);
}, [
    'middleware' => [AdminAuthMiddleware::class, OperationLogMiddleware::class],
]);

// 管理端:客服工作台(PRD 模块13)
Router::addGroup('/api/v1/admin/chat', static function () {
    Router::get('/list', [AdminChatController::class, 'index']);
    Router::get('/messages', [AdminChatController::class, 'messages']);
    Router::post('/reply', [AdminChatController::class, 'reply']);
    Router::post('/close', [AdminChatController::class, 'close']);
}, [
    'middleware' => [AdminAuthMiddleware::class, OperationLogMiddleware::class],
]);

// Download tickets are single-use capabilities; the handler rechecks live conversation access.
Router::get('/api/v1/app/chat/file', [\App\Controller\ChatTransportController::class, 'file']);
Router::get('/api/v1/merchant/chat/file', [\App\Controller\ChatTransportController::class, 'file']);
Router::addGroup('/api/v1/merchant/chat', static function () {
    $c = \App\Controller\Merchant\ChatController::class;
    Router::get('/list', [$c, 'index']);
    Router::get('/summary', [$c, 'summary']);
    Router::get('/preferences', [$c, 'preferences']);
    Router::post('/preferences', [$c, 'savePreferences']);
    Router::post('/contact', [$c, 'contact']);
    Router::get('/detail', [$c, 'detail']);
    Router::get('/messages', [$c, 'messages']);
    Router::get('/note-history', [$c, 'noteHistory']);
    Router::get('/quick-replies', [$c, 'quickReplies']);
    Router::post('/send', [$c, 'send']);
    Router::post('/receipt', [$c, 'receipt']);
    Router::post('/note', [$c, 'saveNote']);
    Router::post('/assign', [$c, 'assign']);
    Router::post('/claim', [$c, 'claim']);
    Router::post('/resolve', [$c, 'resolve']);
    Router::post('/quick-reply', [$c, 'saveQuickReply']);
    Router::post('/ticket', [\App\Controller\ChatTransportController::class, 'ticket']);
    Router::post('/upload', [\App\Controller\ChatTransportController::class, 'upload']);
    Router::post('/file-ticket', [\App\Controller\ChatTransportController::class, 'fileTicket']);
}, ['middleware' => [\Mtrip\Shared\Middleware\MerchantAuthMiddleware::class, OperationLogMiddleware::class]]);

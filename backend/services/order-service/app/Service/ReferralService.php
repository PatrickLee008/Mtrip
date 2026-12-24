<?php

declare(strict_types=1);

namespace App\Service;

use Hyperf\DbConnection\Db;
use Hyperf\Di\Annotation\Inject;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Exception\BusinessException;
use Mtrip\Shared\Support\ReferralRewards;

/**
 * 推荐返利发放(PRD 模块14):被推荐人首个**已入住核销**的酒店订单达成时,给推荐人+新人钱包入账。
 *
 * 触发点是 `Booking\BookingLifecycleService::checkIn`(商户后台点入住 / 商户核销 / 平台手工核销
 * 三个入口都汇到那里),单酒店与多酒店 Trip 下的订单一视同仁;reward_status=0→1 保证仅首单发放。
 * 早期版本在支付成功时发放,已于 2026-09-21 按「入住后才发」的口径移走。
 */
class ReferralService
{
    #[Inject]
    protected WalletService $walletService;

    /** 首单达成发放(须在入住核销事务内调用) */
    public function grantOnFirstBooking(int $siteId, int $inviteeUserId, int $orderId): void
    {
        $ref = Db::table('user_referral')
            ->where('invitee_user_id', $inviteeUserId)
            ->where('reward_status', 0)
            ->whereNull('consumer_affiliate_id')
            ->lockForUpdate()
            ->first();
        if (! $ref) {
            return;
        }
        $ref = (array) $ref;
        if ((int) $ref['site_id'] !== $siteId || Db::table('user_info')
            ->whereIn('id', [(int) $ref['inviter_user_id'], $inviteeUserId])
            ->where('site_id', $siteId)->whereNull('deleted_at')
            ->orderBy('id')->lockForUpdate()->get(['id'])->count() !== 2) {
            throw new BusinessException(ErrorCode::DATA_CONFLICT, '推荐关系与预订的账户或站点不一致');
        }
        $program = ReferralRewards::forSite($siteId);
        $inviterReward = $program['inviterAmount'];
        $inviteeReward = $program['inviteeAmount'];
        if ($inviterReward > 0) {
            $this->walletService->credit($siteId, (int) $ref['inviter_user_id'], $inviterReward, 4, $orderId, 0, '推荐返利-邀请奖励', true);
        }
        if ($inviteeReward > 0) {
            $this->walletService->credit($siteId, $inviteeUserId, $inviteeReward, 4, $orderId, 0, '推荐返利-新人奖励', true);
        }
        Db::table('user_referral')->where('id', $ref['id'])->update([
            'reward_status' => 1,
            'reward_amount' => $inviterReward,
            'reward_order_id' => $orderId,
            'reward_time' => date('Y-m-d H:i:s'),
        ]);
    }
}

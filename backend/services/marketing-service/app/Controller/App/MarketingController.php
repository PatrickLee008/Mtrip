<?php

declare(strict_types=1);

namespace App\Controller\App;

use App\Controller\AppAbstractController;
use App\Service\CouponView;
use App\Service\CampaignCouponEligibility;
use App\Service\VoucherEligibility;

use Hyperf\Di\Annotation\Inject;
use Hyperf\DbConnection\Db;
use Mtrip\Shared\Constants\ErrorCode;
use Mtrip\Shared\Context\UserContext;
use Mtrip\Shared\Exception\BusinessException;
use Mtrip\Shared\Support\Result;
use Mtrip\Shared\Support\CouponVersion;

/**
 * C端营销:促销中心 Banner / 活动 / 领券中心 / 我的优惠券 / 券详情 / 促销码兑换 / 自动择优
 * PRD 模块 6.1;2026-09 计划 C-M6(后端)+ C-M6.1(App)
 *
 * 全部券字段统一由 CouponView 产出 —— 领券中心、活动详情、券详情、我的券、结账择优
 * 共用同一套口径(见 App\Service\CouponView 头注释)。
 */
class MarketingController extends AppAbstractController
{
    #[Inject]
    protected CouponView $couponView;

    /** 促销中心活动列表(展示中):PRD 模块6.1 */
    public function campaigns(): array
    {
        $siteId = $this->requireSiteId();
        $rows = $this->visibleCampaigns($siteId)
            // 促销中心按活动类型分页签(0常规 1季节 2每周 3每月 4节日/特别活动);不传 = 全部
            ->when(($type = $this->input('campaignType')) !== null && $type !== '', static fn ($q) => $q->where('campaign_type', (int) $type))
            ->orderBy('sort')->orderByDesc('id')
            ->get(['id', 'title', 'subtitle', 'campaign_type', 'banner', 'landing_url', 'start_time', 'end_time'])
            ->map(static fn ($r) => (array) $r)->all();
        return Result::success($rows);
    }

    /** 活动详情:含落地页 + 可领优惠券(统一券口径,带本人已领数与可领判定) */
    public function campaignDetail(): array
    {
        $siteId = $this->requireSiteId();
        $userId = UserContext::userId();
        $c = $this->visibleCampaigns($siteId)->where('id', $this->requireId())->first();
        if (! $c) {
            throw new BusinessException(ErrorCode::NOT_FOUND, '活动不存在或已下架');
        }
        $c = (array) $c;
        $couponIds = $c['coupon_ids'] ? (json_decode((string) $c['coupon_ids'], true) ?: []) : [];
        $c['coupon_ids'] = array_map('intval', is_array($couponIds) ? $couponIds : []);
        $c['coupons'] = [];
        if ($c['coupon_ids'] !== []) {
            $rows = Db::table('marketing_coupon')
                ->whereIn('id', $c['coupon_ids'])->where('site_id', $siteId)
                ->whereNull('deleted_at')
                ->get(CouponView::TEMPLATE_COLUMNS)
                ->map(static fn ($r) => (array) $r)->all();
            $c['coupons'] = $this->templateViews($rows, $userId);
        }
        unset($c['deleted_at']);
        return Result::success($c);
    }

    private function visibleCampaigns(int $siteId): \Hyperf\Database\Query\Builder
    {
        $now = gmdate('Y-m-d H:i:s');
        return Db::table('marketing_campaign')->whereIn('site_id', [0, $siteId])->where('status', 1)->whereNull('deleted_at')
            ->where(static fn ($q) => $q->whereNull('start_time')->orWhere('start_time', '<=', $now))
            ->where(static fn ($q) => $q->whereNull('end_time')->orWhere('end_time', '>', $now));
    }

    /** 促销中心 Banner:复用 marketing_banner 专题位(position=3),展示中 */
    public function promotionBanners(): array
    {
        $siteId = $this->requireSiteId();
        $now = date('Y-m-d H:i:s');
        $rows = Db::table('marketing_banner')
            ->where('site_id', $siteId)
            ->where('status', 1)
            ->where('position', 3)
            ->whereNull('deleted_at')
            ->where(static function ($q) use ($now) {
                $q->whereNull('start_time')->orWhere('start_time', '<=', $now);
            })
            ->where(static function ($q) use ($now) {
                $q->whereNull('end_time')->orWhere('end_time', '>=', $now);
            })
            ->orderBy('sort')->orderByDesc('id')
            ->get(['id', 'title', 'image', 'link_type', 'link_value'])
            ->map(static fn ($row) => (array) $row)->all();
        return Result::success($rows);
    }

    /** 领券中心:进行中的券模板(附本人已领数 / 可领判定 / 不可领原因) */
    public function availableCoupons(): array
    {
        $siteId = $this->requireSiteId();
        $userId = UserContext::userId();
        [$page, $pageSize] = $this->pageParams();
        $now = date('Y-m-d H:i:s');

        $query = Db::table('marketing_coupon')
            ->where('site_id', $siteId)
            ->whereNotIn('id', Db::table('marketing_welcome_reward')->whereNotNull('coupon_id')->select('coupon_id'))
            ->where('status', 1)
            ->whereNull('deleted_at')
            ->where(static function ($q) use ($now) {
                // 固定有效期未结束,或领后N天型(无固定结束)
                $q->where('valid_type', 2)
                    ->orWhere(static function ($q2) use ($now) {
                        $q2->where('valid_type', 1)->where(static function ($q3) use ($now) {
                            $q3->whereNull('valid_end')->orWhere('valid_end', '>=', $now);
                        });
                    });
            });
        $total = (clone $query)->count();
        $rows = $query->orderByDesc('id')->forPage($page, $pageSize)
            ->get(CouponView::TEMPLATE_COLUMNS)
            ->map(static fn ($row) => (array) $row)->all();

        return Result::page($this->templateViews($rows, $userId), $total, $page, $pageSize);
    }

    /**
     * 券详情(统一口径):传 receiveId = 我的券(带券码/状态),传 couponId = 券模板(带可领判定)
     */
    public function couponDetail(): array
    {
        $siteId = $this->requireSiteId();
        $userId = UserContext::userId();
        $receiveId = $this->intInput('receiveId');

        if ($receiveId > 0) {
            $row = Db::table('marketing_coupon_receive as r')
                ->join('marketing_coupon as c', 'c.id', '=', 'r.coupon_id')
                ->leftJoin('marketing_coupon_version as v', 'v.id', '=', 'r.coupon_version_id')
                ->where('r.id', $receiveId)->where('r.user_id', $userId)
                ->whereNull('r.deleted_at')
                ->first(CouponView::RECEIVE_COLUMNS);
            if (! $row) {
                throw new BusinessException(ErrorCode::NOT_FOUND, '优惠券不存在');
            }
            $view = $this->couponView->receive((array) $row);
            return Result::success($this->couponView->attachApplicableOne($view));
        }

        $couponId = $this->requireId('couponId');
        $row = Db::table('marketing_coupon')
            ->where('id', $couponId)->where('site_id', $siteId)->whereNull('deleted_at')
            ->first(CouponView::TEMPLATE_COLUMNS);
        if (! $row) {
            throw new BusinessException(ErrorCode::NOT_FOUND, '优惠券不存在');
        }
        $mine = Db::table('marketing_coupon_receive')
            ->where('coupon_id', $couponId)->where('user_id', $userId)->whereNull('deleted_at')->count();
        $views = $this->templateViews([(array) $row], $userId, [$couponId => $mine]);
        return Result::success($views[0]);
    }

    /** 领取优惠券:校验进行中/未领满/未超个人限领,生成券码写领券记录 */
    public function claim(): array
    {
        $siteId = $this->requireSiteId();
        $userId = UserContext::userId();
        $couponId = $this->requireId('couponId');

        $issued = Db::transaction(function () use ($siteId, $userId, $couponId) {
            $c = Db::table('marketing_coupon')
                ->where('id', $couponId)->where('site_id', $siteId)->whereNull('deleted_at')
                ->lockForUpdate()->first();
            if (! $c) {
                throw new BusinessException(ErrorCode::NOT_FOUND, '优惠券不存在');
            }
            $c = (array) $c;
            $mine = Db::table('marketing_coupon_receive')
                ->where('coupon_id', $couponId)->where('user_id', $userId)->whereNull('deleted_at')->count();
            $blocker = $this->assertClaimable($c, (int) $mine);
            if ($blocker !== null) {
                throw new BusinessException(ErrorCode::DATA_CONFLICT, $blocker);
            }
            return $this->issueCoupon($siteId, $userId, $c);
        });
        return Result::success($issued, '领取成功');
    }

    /**
     * 促销码兑换(C-M6):校验站点、用户、活动状态、有效期、总量、每人限兑与重复兑换,
     * 成功后按促销码绑定的券模板写入领券记录。
     *
     * 错误码按「不存在 / 过期 / 领完 / 重复 / 资格不符」分开返回,App 据此给不同文案。
     */
    public function redeemPromoCode(): array
    {
        $siteId = $this->requireSiteId();
        $userId = UserContext::userId();
        if ($userId <= 0) {
            throw new BusinessException(ErrorCode::UNAUTHORIZED);
        }
        $code = strtoupper($this->strInput('code'));
        if ($code === '') {
            throw new BusinessException(ErrorCode::PARAM_ERROR, '请输入促销码');
        }

        $result = Db::transaction(function () use ($siteId, $userId, $code) {
            // Match merchant edits: always lock the coupon before its code mirror.
            $couponId = (int) Db::table('marketing_promo_code')->whereRaw('UPPER(`code`) = ?', [$code])
                ->whereNull('deleted_at')->value('coupon_id');
            $c = $couponId > 0 ? Db::table('marketing_coupon')->where('id', $couponId)
                ->whereNull('deleted_at')->lockForUpdate()->first() : null;
            $promo = Db::table('marketing_promo_code')
                ->whereRaw('UPPER(`code`) = ?', [$code])
                ->whereNull('deleted_at')
                ->lockForUpdate()->first();
            // 站点不符与不存在返回同一个码,避免暴露其他站点的促销码
            if (! $promo || ((int) $promo->site_id !== 0 && (int) $promo->site_id !== $siteId)) {
                throw new BusinessException(ErrorCode::PROMO_CODE_NOT_FOUND);
            }
            $promo = (array) $promo;

            $this->assertPromoUsable($promo);

            $couponId = (int) $promo['coupon_id'];
            if ($couponId <= 0) {
                // 促销码未绑定券模板(后台只填了 discount_type/value 的旧数据):C端无券可发
                throw new BusinessException(ErrorCode::PROMO_CODE_INELIGIBLE, '该促销码暂不支持在 App 兑换');
            }

            // 每人限兑:促销码天然「一人一次」,后台未配置(<=0)时按 1 处理
            $perUser = (int) $promo['per_user_limit'];
            $perUser = $perUser > 0 ? $perUser : 1;
            $redeemed = Db::table('marketing_promo_code_redeem')
                ->where('promo_code_id', $promo['id'])->where('user_id', $userId)->count();
            if ($redeemed >= $perUser) {
                throw new BusinessException(ErrorCode::PROMO_CODE_DUPLICATED);
            }

            if (! $c || (int) $c->id !== $couponId) {
                throw new BusinessException(ErrorCode::PROMO_CODE_INELIGIBLE, '促销码关联的优惠券已不存在');
            }
            $c = (array) $c;
            if ((int) $c['site_id'] !== 0 && (int) $c['site_id'] !== $siteId) {
                throw new BusinessException(ErrorCode::PROMO_CODE_INELIGIBLE, '该促销码不适用于当前站点');
            }
            $mine = Db::table('marketing_coupon_receive')
                ->where('coupon_id', $couponId)->where('user_id', $userId)->whereNull('deleted_at')->count();
            $campaignId = (int) $promo['campaign_id'];
            $this->assertCouponIssuable($c, (int) $mine, $campaignId);

            $issued = $this->issueCoupon($siteId, $userId, $c, $campaignId);
            Db::table('marketing_promo_code_redeem')->insert([
                'site_id' => $siteId,
                'promo_code_id' => $promo['id'],
                'code' => $promo['code'],
                'user_id' => $userId,
                'coupon_id' => $couponId,
                'receive_id' => $issued['receiveId'],
            ]);
            Db::table('marketing_promo_code')->where('id', $promo['id'])->increment('usage_count');
            $issued['couponName'] = (string) $c['coupon_name'];
            return $issued;
        });
        return Result::success($result, '兑换成功');
    }

    /** 我的优惠券:type=available 可用 / used 已用 / expired 已失效(统一券口径) */
    public function myCoupons(): array
    {
        $userId = UserContext::userId();
        [$page, $pageSize] = $this->pageParams();
        $type = $this->strInput('type', 'available');
        $now = date('Y-m-d H:i:s');

        $query = Db::table('marketing_coupon_receive as r')
            ->join('marketing_coupon as c', 'c.id', '=', 'r.coupon_id')
            ->leftJoin('marketing_coupon_version as v', 'v.id', '=', 'r.coupon_version_id')
            ->where('r.user_id', $userId)
            ->whereNull('r.deleted_at');
        match ($type) {
            'used' => $query->where('r.status', 1),
            'expired' => $query->where(static function ($q) use ($now) {
                $q->whereIn('r.status', [2, 3])
                    ->orWhere(static function ($q2) use ($now) {
                        $q2->where('r.status', 0)->whereNotNull('r.valid_end')->where('r.valid_end', '<', $now);
                    });
            }),
            default => $query->where('r.status', 0)->where(static function ($q) use ($now) {
                $q->whereNull('r.valid_end')->orWhere('r.valid_end', '>=', $now);
            }),
        };
        $total = (clone $query)->count();
        $rows = $query->orderByDesc('r.id')->forPage($page, $pageSize)
            ->get(CouponView::RECEIVE_COLUMNS)->map(static fn ($row) => (array) $row)->all();

        $views = array_map(fn (array $row) => $this->couponView->receive($row), $rows);
        $this->couponView->attachApplicable($views);
        return Result::page($views, $total, $page, $pageSize);
    }

    /**
     * 结账选券(C-M6):给定下单上下文,返回本人**全部未使用券**的
     * 「可用 / 不可用 + 本单实际抵扣额 + 不可用原因」,外加抵扣最高的一张 best。
     *
     * 与 bestMatch 的区别:bestMatch 只回一张,用于「进入结账自动应用」;
     * 这里回整张列表,用于「打开券列表手动更换」—— App 要能解释每一张为什么不能选,
     * 且**抵扣额必须由服务端算**(与 order-service `PricingService::resolveCoupon` 同一公式),
     * 否则复核页显示的优惠与实际扣款会对不上。
     *
     * 已使用/已作废的券不返回(结账场景无意义);过期与未生效的会返回并带上原因。
     */
    public function couponMatchList(): array
    {
        $views = $this->couponMatches();
        $best = $this->recommendCoupon($views);
        $bestId = $best['couponId'] ?? 0;
        usort($views, static function (array $a, array $b) use ($bestId): int {
            $rank = static fn (array $view) => $view['receive_id'] === $bestId ? 0 : ($view['unusableReason'] === null ? 1 : 2);
            return $rank($a) <=> $rank($b) ?: $b['discount'] <=> $a['discount'];
        });
        $views = array_slice($views, 0, 100);
        $this->couponView->attachApplicable($views);
        return Result::success(['list' => $views, 'best' => $best]);
    }

    public function bestMatch(): array
    {
        return Result::success($this->recommendCoupon($this->couponMatches()));
    }

    private function couponMatches(): array
    {
        $ctx = [
            'siteId' => $this->requireSiteId(),
            'orderType' => $this->intInput('orderType', 1),
            'propertyId' => $this->intInput('propertyId'),
            'roomTypeId' => $this->intInput('roomTypeId'),
            'goodsId' => $this->intInput('goodsId'),
            'skuId' => $this->intInput('skuId'),
            'amount' => round($this->floatInput('amount'), 2),
            'items' => $this->couponItems(),
        ];

        $rows = Db::table('marketing_coupon_receive as r')
            ->join('marketing_coupon as c', 'c.id', '=', 'r.coupon_id')
            ->leftJoin('marketing_coupon_version as v', 'v.id', '=', 'r.coupon_version_id')
            ->where('r.user_id', UserContext::userId())
            ->where('r.site_id', $ctx['siteId'])
            ->where('r.status', 0)
            ->whereNull('r.deleted_at')
            ->orderByDesc('r.id')
            ->get(CouponView::RECEIVE_COLUMNS);

        return $rows->map(fn ($row) => $this->couponView->receive((array) $row, $ctx))->all();
    }

    private function recommendCoupon(array $views): ?array
    {
        $campaign = null;
        $standalone = null;
        foreach ($views as $view) {
            if ($view['unusableReason'] !== null || $view['discount'] <= 0) {
                continue;
            }
            if ($view['campaignId'] === 0) {
                if ($standalone === null || $view['discount'] > $standalone['discount']) {
                    $standalone = $view;
                }
                continue;
            }
            if ($campaign === null
                || [$view['campaignPriority'], $view['discount']] > [$campaign['campaignPriority'], $campaign['discount']]) {
                $campaign = $view;
            }
        }
        $best = ($standalone['discount'] ?? 0) > ($campaign['discount'] ?? 0) ? $standalone : $campaign;
        return $best === null ? null : [
            'couponId' => $best['receive_id'],
            'couponName' => $best['coupon_name'],
            'discount' => $best['discount'],
        ];
    }

    /**
     * 促销曝光上报(M8 效果分析的曝光量来源;此前全平台无任何埋点)。
     *
     * 入参:`items` = `[{couponId, campaignId, source, count}]`,列表渲染时批量调用。
     * 落到按日聚合表 `marketing_promotion_impression`(uk: coupon_id + campaign_id + stat_date + source),
     * 用 `ON DUPLICATE KEY UPDATE` 累加 —— 不写行级流水,避免 C 端每次渲染都插一行。
     *
     * 幂等边界:同一天同一来源重复上报会继续累加,所以客户端只在**真正渲染出卡片**时上报一次,
     * 不要放在每次组件重渲染里。`count` 上限 50,`items` 上限 50 条,防止刷量。
     */
    public function impression(): array
    {
        $siteId = $this->requireSiteId();
        $items = $this->input('items');
        if (! is_array($items) || $items === []) {
            throw new BusinessException(ErrorCode::PARAM_ERROR, 'items is required');
        }

        $today = gmdate('Y-m-d');
        $accepted = 0;
        foreach (array_slice(array_values($items), 0, 50) as $item) {
            if (! is_array($item)) {
                continue;
            }
            $couponId = (int) ($item['couponId'] ?? 0);
            $campaignId = (int) ($item['campaignId'] ?? 0);
            if ($couponId <= 0 && $campaignId <= 0) {
                continue;
            }
            if ($campaignId > 0 && ! $this->visibleCampaigns($siteId)->where('id', $campaignId)->exists()) {
                continue;
            }
            $count = min(50, max(1, (int) ($item['count'] ?? 1)));
            $source = mb_substr(preg_replace('/[^a-z0-9_]/i', '', (string) ($item['source'] ?? 'app')) ?: 'app', 0, 32);
            $counter = ($item['event'] ?? '') === 'click' ? 'clicks' : 'impressions';

            $scope = [
                'site_id' => $siteId,
                'coupon_id' => $couponId,
                'campaign_id' => $campaignId,
                'stat_date' => $today,
                'source' => $source,
            ];
            // 先 insertOrIgnore 占位再累加:并发下靠唯一键兜底,避免「先查后插」的竞态
            Db::table('marketing_promotion_impression')->insertOrIgnore($scope);
            Db::table('marketing_promotion_impression')->where($scope)->increment($counter, $count);
            $accepted++;
        }

        return Result::success(['accepted' => $accepted]);
    }

    /**
     * 批量把券模板行转成统一视图(补本人已领数,避免 N+1)
     *
     * @param array<int, array>     $rows
     * @param array<int, int>|null  $received 已知的「券模板ID => 本人已领数」;为 null 时自行查询
     */
    private function templateViews(array $rows, int $userId, ?array $received = null): array
    {
        if ($rows === []) {
            return [];
        }
        if ($received === null) {
            $ids = array_map(static fn ($r) => (int) $r['id'], $rows);
            $received = Db::table('marketing_coupon_receive')
                ->where('user_id', $userId)
                ->whereIn('coupon_id', $ids)
                ->whereNull('deleted_at')
                ->select('coupon_id', Db::raw('COUNT(*) as c'))
                ->groupBy('coupon_id')->pluck('c', 'coupon_id')->all();
        }
        $views = array_map(
            function (array $row) use ($received) {
                $eligible = CampaignCouponEligibility::apply($row);
                $eligible = $eligible === null ? null : VoucherEligibility::apply($eligible, UserContext::userId());
                if ($eligible === null) $row['status'] = 2;
                return $this->couponView->template($eligible ?? $row, (int) ($received[$row['id']] ?? 0));
            },
            $rows
        );
        $this->couponView->attachApplicable($views);
        return $views;
    }

    /** 生成券码并写领券记录 + 累加已领数;返回 { receiveId, couponCode, validStart, validEnd } */
    private function issueCoupon(int $siteId, int $userId, array $c, int $campaignId = 0): array
    {
        $version = CouponVersion::ensure($c);
        $c = CampaignCouponEligibility::apply($c, true, $campaignId);
        $c = $c === null ? null : VoucherEligibility::apply($c, $userId, true);
        if ($c === null) {
            throw new BusinessException($campaignId > 0 ? ErrorCode::PROMO_CODE_INELIGIBLE : ErrorCode::DATA_CONFLICT,
                'Campaign participation is no longer eligible.');
        }
        $now = time();
        // 有效期:领后N天型从当前算,固定型取模板区间
        if ((int) $c['valid_type'] === 2) {
            $validStart = date('Y-m-d H:i:s', $now);
            $validEnd = date('Y-m-d H:i:s', $now + max(0, (int) $c['valid_days']) * 86400);
        } else {
            $validStart = $c['valid_start'];
            $validEnd = $c['valid_end'];
        }
        if (! empty($c['voucher_end'])) {
            $voucherEnd = $c['voucher_end'] . ' 23:59:59';
            $validEnd = $validEnd ? min($validEnd, $voucherEnd) : $voucherEnd;
        }
        $code = 'CP' . date('ymd') . strtoupper(bin2hex(random_bytes(6)));
        $receiveId = Db::table('marketing_coupon_receive')->insertGetId([
            'site_id' => $siteId,
            'coupon_id' => (int) $c['id'],
            'coupon_version_id' => $version,
            'voucher_id' => $c['voucher_id'] ?? 0,
            'campaign_id' => $c['campaign_id'] ?? 0,
            'rules_snapshot' => json_encode($c, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
            'user_id' => $userId,
            'coupon_code' => $code,
            'status' => 0,
            'valid_start' => $validStart,
            'valid_end' => $validEnd,
        ]);
        Db::table('marketing_coupon')->where('id', $c['id'])->increment('received_count');
        if (! empty($c['voucher_id'])) {
            Db::table('marketing_voucher')->where('id', $c['voucher_id'])->increment('claimed');
        }
        return [
            'receiveId' => (int) $receiveId,
            'couponCode' => $code,
            'validStart' => $validStart,
            'validEnd' => $validEnd,
        ];
    }

    /** 领券侧校验:返回中文提示(null = 可领),供 claim 抛 DATA_CONFLICT */
    private function assertClaimable(array $c, int $mine): ?string
    {
        return match ($this->claimBlocker($c, $mine)) {
            CouponView::REASON_OFFLINE => '活动未进行或已结束',
            CouponView::REASON_NOT_STARTED => '优惠券尚未开始发放',
            CouponView::REASON_EXPIRED => '优惠券已过期',
            CouponView::REASON_SOLD_OUT => '优惠券已领完',
            CouponView::REASON_LIMIT_REACHED => '已达个人限领数量',
            default => null,
        };
    }

    /** 兑换侧校验:同一套判定,但映射到促销码的细分错误码 */
    private function assertCouponIssuable(array $c, int $mine, int $campaignId): void
    {
        $blocker = $this->claimBlocker($c, $mine, $campaignId);
        match ($blocker) {
            CouponView::REASON_SOLD_OUT => throw new BusinessException(ErrorCode::PROMO_CODE_EXHAUSTED),
            CouponView::REASON_LIMIT_REACHED => throw new BusinessException(ErrorCode::PROMO_CODE_DUPLICATED),
            CouponView::REASON_EXPIRED, CouponView::REASON_NOT_STARTED => throw new BusinessException(ErrorCode::PROMO_CODE_EXPIRED),
            CouponView::REASON_OFFLINE => throw new BusinessException(ErrorCode::PROMO_CODE_INELIGIBLE, '促销码关联的优惠券未在发放中'),
            default => null,
        };
    }

    /** 券模板可领判定:复用 CouponView 的口径,保证「能不能领」与「列表上显示能不能领」一致 */
    private function claimBlocker(array $c, int $mine, int $campaignId = 0): ?string
    {
        if (Db::table('marketing_welcome_reward')->where('coupon_id', $c['id'])->exists()) {
            return CouponView::REASON_OFFLINE;
        }
        $c = CampaignCouponEligibility::apply($c, campaignId: $campaignId);
        $c = $c === null ? null : VoucherEligibility::apply($c, UserContext::userId());
        return $c === null ? CouponView::REASON_OFFLINE : $this->couponView->template($c, $mine)['unusableReason'];
    }

    /** 促销码本身的状态与有效期校验 */
    private function assertPromoUsable(array $promo): void
    {
        $status = (int) $promo['status'];
        if ($status === 3) {
            throw new BusinessException(ErrorCode::PROMO_CODE_EXPIRED);
        }
        if ($status === 4) {
            throw new BusinessException(ErrorCode::PROMO_CODE_EXPIRED, '促销码尚未生效');
        }
        if ($status !== 1) {
            // 2 暂停 / 5 草稿
            throw new BusinessException(ErrorCode::PROMO_CODE_INELIGIBLE, '促销码当前不可用');
        }
        $today = date('Y-m-d');
        if (! empty($promo['start_date']) && $today < (string) $promo['start_date']) {
            throw new BusinessException(ErrorCode::PROMO_CODE_EXPIRED, '促销码尚未生效');
        }
        if (! empty($promo['end_date']) && $today > (string) $promo['end_date']) {
            throw new BusinessException(ErrorCode::PROMO_CODE_EXPIRED);
        }
        $limit = (int) $promo['usage_limit'];
        if ($limit > 0 && (int) $promo['usage_count'] >= $limit) {
            throw new BusinessException(ErrorCode::PROMO_CODE_EXHAUSTED);
        }
    }
    /**
     * 结账选券的整单上下文(可选):`items` 为 JSON 字符串(GET 查询串里放对象数组易被序列化坏)或数组。
     * 每行 {propertyId, roomTypeId, quantity, nights, checkIn, checkOut, amount(该行净额)};最多 10 行,
     * 非法字段按缺省处理(日期不合法视为未给,对应的日期类条件不判)。不传返回空数组 → 退回单项判定。
     */
    private function couponItems(): array
    {
        $raw = $this->input('items');
        if (is_string($raw)) {
            $raw = json_decode($raw, true);
        }
        if (! is_array($raw)) {
            return [];
        }
        $date = static fn ($v) => is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? $v : null;
        $items = [];
        foreach (array_slice(array_values($raw), 0, 10) as $item) {
            if (! is_array($item)) {
                continue;
            }
            $items[] = [
                'propertyId' => (int) ($item['propertyId'] ?? 0),
                'roomTypeId' => (int) ($item['roomTypeId'] ?? 0),
                'goodsId' => (int) ($item['goodsId'] ?? 0),
                'skuId' => (int) ($item['skuId'] ?? 0),
                'quantity' => max(1, (int) ($item['quantity'] ?? 1)),
                'nights' => isset($item['nights']) ? max(0, (int) $item['nights']) : null,
                'checkIn' => $date($item['checkIn'] ?? null),
                'checkOut' => $date($item['checkOut'] ?? null),
                'amount' => round(max(0.0, (float) ($item['amount'] ?? 0)), 2),
            ];
        }
        return $items;
    }
}

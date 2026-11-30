/**
 * 营销接口(marketing-service /api/v1/app/marketing/*)
 *
 * 全部要登录(路由挂 UserAuthMiddleware),未登录时不要调用 —— 页面自行走示例数据/登录引导。
 * 券字段口径由后端 `App\Service\CouponView` 统一产出,活动详情 / 领券中心 / 券详情 /
 * 我的券 / 结账择优拿到的是同一套字段,见 types/models.ts 的 CouponView。
 */

import { get, post } from '@/api/request';
import type { PageData, PageParams } from '@/api/types';
import type {
  CampaignDetail,
  CampaignItem,
  CouponView,
  MyCouponType,
  PromoBanner,
  PromoRedeemResult,
} from '@/types/models';

/* ---- 活动 ---- */

export function fetchCampaigns(): Promise<CampaignItem[]> {
  return get<CampaignItem[]>('/api/v1/app/marketing/campaigns');
}

export function fetchCampaignDetail(id: number): Promise<CampaignDetail> {
  return get<CampaignDetail>('/api/v1/app/marketing/campaign/detail', { id });
}

export function fetchPromotionBanners(): Promise<PromoBanner[]> {
  return get<PromoBanner[]>('/api/v1/app/marketing/promotion/banners');
}

/* ---- 领券中心 / 我的券 ---- */

/** 领券中心:进行中的券模板,带 canClaim 与不可领原因 */
export function fetchAvailableCoupons(params?: PageParams): Promise<PageData<CouponView>> {
  return get('/api/v1/app/marketing/coupon/available', { ...params });
}

/** 我的券:available 可用 / used 已用 / expired 已失效 */
export function fetchMyCoupons(
  type: MyCouponType,
  params?: PageParams,
): Promise<PageData<CouponView>> {
  return get('/api/v1/app/marketing/coupon/my', { type, ...params });
}

/**
 * 券详情:传 receiveId = 我的券(带券码),传 couponId = 未领取的券模板。
 * 两者返回同一套字段,页面不必分支。
 */
export function fetchCouponDetail(params: {
  receiveId?: number;
  couponId?: number;
}): Promise<CouponView> {
  return get<CouponView>('/api/v1/app/marketing/coupon/detail', { ...params });
}

export interface ClaimResult {
  receiveId: number;
  couponCode: string;
  validStart: string | null;
  validEnd: string | null;
}

export function claimCoupon(couponId: number): Promise<ClaimResult> {
  return post<ClaimResult>('/api/v1/app/marketing/coupon/claim', { couponId });
}

/**
 * 促销码兑换:成功即把绑定的券写进「我的优惠券」。
 * 失败按 API_CODE.PROMO_* 区分「不存在 / 过期 / 兑完 / 重复 / 资格不符」,
 * 调用方应捕获 ApiError 后按 code 取文案(request.ts 已经把后端中文 message 弹过一次 Toast)。
 */
export function redeemPromoCode(code: string): Promise<PromoRedeemResult> {
  return post<PromoRedeemResult>('/api/v1/app/marketing/coupon/redeem', { code });
}

/* ---- 结账择优(C-M6 第2周结账接入时使用) ---- */

export interface BestCouponParams {
  orderType?: number;
  propertyId?: number;
  roomTypeId?: number;
  goodsId?: number;
  skuId?: number;
  amount: number;
  /**
   * 整单上下文(多房间 / 单房型带日期):按行判定资格与分摊,与下单同一实现(shared CouponEligibility)。
   * 传了就以它为准;不传退回 propertyId/roomTypeId/amount 的单项判定(且不判日期类条件)。
   */
  items?: CouponMatchItem[];
}

/** 选券上下文的一行:amount 为该行净额(长住后、券前),有试算就用试算值 */
export interface CouponMatchItem {
  propertyId: number;
  roomTypeId: number;
  quantity: number;
  nights: number;
  checkIn: string;
  checkOut: string;
  amount: number;
}

/** GET 查询串里放对象数组容易被序列化坏,items 统一以 JSON 字符串传(后端两种都认) */
function couponQuery(params: BestCouponParams): Record<string, unknown> {
  const { items, ...rest } = params;
  return items && items.length > 0 ? { ...rest, items: JSON.stringify(items) } : { ...rest };
}

export interface BestCoupon {
  /** 领券记录ID(下单时提交的 couponId) */
  couponId: number;
  couponName: string;
  discount: number;
}

/** 无可用券时后端返回 null */
export function fetchBestCoupon(params: BestCouponParams): Promise<BestCoupon | null> {
  return get<BestCoupon | null>('/api/v1/app/marketing/coupon/best-match', couponQuery(params));
}

export interface CouponMatchList {
  /** 本人未使用券:推荐券及可用券排前面,不可用的带 unusableReason */
  list: CouponView[];
  /** 服务端按活动优先级及抵扣额推荐的一张;无可用券时为 null */
  best: BestCoupon | null;
}

/**
 * 结账选券列表:每张券带**本单实际抵扣额** `discount` 与不可用原因。
 * 抵扣额一律由服务端算(与下单时 `PricingService::resolveCoupon` 同一公式),
 * 前端不要自己算,否则复核页显示的优惠会与实际扣款对不上。
 */
export function fetchCouponMatchList(params: BestCouponParams): Promise<CouponMatchList> {
  return get<CouponMatchList>('/api/v1/app/marketing/coupon/match-list', couponQuery(params));
}

/* ---- 曝光上报(M8 促销效果分析) ---- */

/** 单条曝光:给券模板(couponId)或平台活动(campaignId)记一次曝光 */
export interface ImpressionItem {
  couponId?: number;
  campaignId?: number;
  event?: 'impression' | 'click';
  /** 来源口径:app_list / app_detail / campaign_page,与后端 marketing_promotion_impression.source 一致 */
  source: string;
  count?: number;
}

/**
 * 促销曝光上报。后端按「券 + 活动 + 日期 + 来源」按日累加,不存行级流水。
 *
 * ⚠ 只在卡片**真正渲染出来**时调用一次(不要放在每次组件重渲染里),否则会把同一屏重复计数。
 * 埋点失败必须静默:`silent` 让它既不弹 Toast 也不影响领券主流程。
 */
export function reportImpressions(items: ImpressionItem[]): Promise<{ accepted: number }> {
  return post<{ accepted: number }>('/api/v1/app/marketing/impression', { items }, { silent: true });
}

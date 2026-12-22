/**
 * 领域模型类型(与模块09 后端返回结构对齐)
 * 注意:user 模块返回 camelCase;goods/order/site 返回数据库 snake_case 原始行
 */

/** 站点(system-service /api/v1/app/site/list) */
export interface SiteInfo {
  id: number;
  parent_id: number;
  site_name: string;
  site_type: number;
  site_domain: string;
  country_code: string;
  timezone: string;
  currency: string;
  language: string;
  sort: number;
}

/** 站点公开配置 */
export interface SiteConfigData {
  site: Omit<SiteInfo, 'parent_id' | 'sort'>;
  configs: Record<string, string>;
}

/** C端用户资料(user-service,camelCase 脱敏) */
export interface UserProfile {
  id: number;
  siteId: number;
  nickname: string;
  avatar: string;
  mobile: string;
  email: string;
  mobileBound?: boolean;
  /** 邮箱经验证码验证过(关联邮箱流程写入);Apple 登录带回的历史邮箱为 false */
  emailVerified?: boolean;
  hasPassword?: boolean;
  memberLevelId: number;
  memberLevelName: string;
  balance: string;
  points: number;
  /** 实名状态:0未认证 1已认证 2认证失败 3审核中 */
  realNameStatus: number;
  registerTime: string | null;
  /** 性别:0未填 1男 2女 3其他 */
  gender?: number;
  /** yyyy-mm-dd */
  birthday?: string | null;
  city?: string;
  /**
   * 是否已完成资料向导第 1 步(Set Up Profile)。false 时注册/登录后弹「Set Up Profile Now?」。
   * 可选:老版本本地缓存里没有这个字段,按 undefined 处理(不弹,等 refreshProfile 拿到真值)
   */
  profileCompleted?: boolean;
}

/** 登录/注册返回 */
export interface AuthResult {
  token: string;
  expiresIn: number;
  user: UserProfile;
}

/** 商品列表行(goods-service,含起价) */
export interface LongStayQuote {
  nights: number;
  rate: number;
  original: number;
  discount: number;
  total: number;
  currency: string;
}

export interface GoodsItem {
  currency?: string;
  available?: boolean;
  longStay?: LongStayQuote | null;
  id: number;
  property_id?: number;
  property_name?: string;
  goods_type: number;
  category_id: number;
  goods_name: string;
  goods_brief: string;
  cover_image: string;
  address: string;
  longitude: string | null;
  latitude: string | null;
  star_level: number;
  is_recommend: number;
  is_hot: number;
  sales_count: number;
  minPrice: number;
  /** 缅甸公民起价(后端 rowWithPrice 一并下发,无公民价时等于 minPrice) */
  minPriceCitizen?: number;
  minPriceCitizenCurrency?: string;
  /**
   * 评分与评价数:设计稿搜索结果卡有「Rating: 9.3 (1,230 Review)」一行,
   * 酒店市场列表从真实已显示评价聚合；其他商品/旧响应没有时不渲染。
   */
  rating?: number;
  reviewCount?: number;
  /** 物业是否支持到店付款(商户端政策开关);本期 App 只做筛选与「即将开放」提示,不能到店付下单 */
  payAtHotel?: boolean;
  /** 酒店列表带日期搜索时:实际可订的入住/离店日(弹性日期下可能与所选不同) */
  availableCheckIn?: string;
  availableCheckOut?: string;
}

/**
 * 收藏列表行。不可售物业及旧版响应可能缺少报价和评分。
 */
export interface FavoriteItem {
  minPrice?: number | null;
  currency?: string | null;
  rating?: number | null;
  reviewCount?: number;
  is_recommend?: number;
  available?: boolean;
  id: number;
  property_id: number;
  created_at: string;
  property_name: string;
  cover_image: string;
  address: string;
  star_level: number;
  status: number;
}

/**
 * 常旅客(user-service `/api/v1/app/user/traveler/list`,列表行 snake_case 直出)
 *
 * `id_no` 是**脱敏值**(后端 MaskHelper::idCard,形如 12****3456),不是原文 ——
 * 编辑时留空即保持原值,不要把它当默认值提交回去。
 */
export interface TravelerItem {
  birth_date?: string | null;
  gender?: string | null;
  nrc_name?: string | null;
  issue_country?: string | null;
  id: number;
  site_id: number;
  user_id: number;
  nationality: string;
  first_name: string;
  last_name: string;
  /** 1 NRC 2 护照 3 其他 */
  id_type: number;
  /** 已脱敏 */
  id_no: string;
  /** YYYY-MM-DD,可为空 */
  id_expire_date: string | null;
  is_default: number;
  created_at: string;
  updated_at: string;
}

/** 商品分类(两级树) */
export interface GoodsCategory {
  id: number;
  parent_id: number;
  category_name: string;
  goods_type: number;
  icon: string;
  sort: number;
  children: GoodsCategory[];
}

/** SKU:酒店房型/门票票种(字段并集,按 goods_type 取用) */
export interface GoodsSku {
  id: number;
  goods_id: number;
  base_price: string;
  /** 同一酒店的存量房型可能使用不同币种。 */
  currency?: string | null;
  stay_nightly_price?: number;
  /** 每间折扣前的逐晚报价和准确合计。无日期或旧服务端不返回。 */
  stay_total_price?: number;
  stay_rates?: { date: string; price: number }[];
  base_stock: number;
  status: number;
  sort: number;
  /* 房型字段 */
  /** 详情带日期查询时才有:所选日期内每晚余量的最小值,即最多可订间数 */
  available?: number;
  room_name?: string;
  bed_type?: string;
  area?: string;
  area_unit?: 'sqm' | 'sqft';
  bed_count?: number;
  max_guests?: number;
  breakfast?: number;
  images?: string[];
  facilities?: string[];
  /* 票种字段 */
  ticket_name?: string;
  ticket_kind?: number;
  time_slots?: unknown[];
  valid_days?: number;
  book_limit?: number;
  advance_hours?: number;
  verify_times?: number;
}

/** 退改规则 */
export interface RefundRule {
  id: number;
  sku_type: number;
  sku_id: number;
  rule_type: number;
  rules: Array<{ hours_before: number; refund_rate: number }>;
  remark: string;
}

/** 酒店附加服务(详情只下发已发布且启用的项);金额 = price × 选中计价维度的乘积 */
export interface HotelAddon {
  key: string;
  enabled: boolean;
  price: number;
  /** person 按人 / night 按晚 / room 按间,可多选;为空 = 按次 */
  units: Array<'person' | 'night' | 'room'>;
  description: string;
}

/** 商品详情 */
export interface HotelAmenity {
  icon?: string;
  name: string;
  category?: string;
  description?: string;
  enabled?: boolean;
  highlighted?: boolean;
}

interface AttractionStop {
  icon?: string;
  name?: string;
  distance?: string;
  travelTime?: string;
  travelMode?: string;
}

interface HotelPolicyRow {
  icon?: string;
  name: string;
  description?: string;
  status?: boolean;
  amount?: string;
  currency?: string;
  unit?: string;
}

export interface GoodsDetail extends GoodsItem {
  amenities?: HotelAmenity[];
  nearbyAttractions?: Array<AttractionStop & { image?: string; status?: boolean; stops?: AttractionStop[] }>;
  hotelPolicies?: {
    booking?: { cancellation?: string; prepayment?: string; taxesFees?: string };
    checkIn?: { time?: string; description?: string; documents?: string[] };
    checkOut?: { time?: string; description?: string };
    pet?: { description?: string; status?: boolean };
    children?: HotelPolicyRow[];
    rules?: HotelPolicyRow[];
  };
  longStayTiers?: { minNights: number; rate: number }[];
  /** 酒店附加服务(Enhance Your Stay);非酒店或未配置为空 */
  addons?: HotelAddon[];
  merchant_id: number;
  goods_detail: string | null;
  images: string[];
  facilities: string[];
  open_time: string;
  close_time: string;
  skus: GoodsSku[];
  refundRules: RefundRule[];
  /**
   * 评价聚合(`/app/hotels/detail` 下发,普通 `/app/goods/detail` 没有)。
   * `rating` 是 **1-5** 分制 —— 页面按 ×2 换算成设计稿的 10 分制,与搜索结果页同一口径。
   */
  reviewSummary?: {
    rating: number;
    count: number;
    /** 分项平均分(1-5):清洁度 / 位置 / 服务 / 设施;没人评的项是 null */
    dimensions?: Partial<Record<'cleanliness' | 'location' | 'service' | 'amenities', number | null>>;
  };
}

/** 价格库存日历项 */
export interface CalendarDay {
  date: string;
  price: number;
  stock: number;
  closed: boolean;
}

/** 订单列表行(order-service) */
export interface OrderItemData {
  reviewed?: boolean;
  id: number;
  order_no: string;
  order_type: number;
  /** 所属 Trip(多房间 / 多酒店一次结账);0 = 独立单。「我的预订」按它归并成一张卡 */
  trip_id: number;
  property_id: number;
  /** 房型 id;订单详情页要拿它去 `/hotels/detail` 匹配房型属性 */
  room_type_id: number;
  goods_id: number;
  goods_name: string;
  goods_image: string;
  sku_name: string;
  quantity: number;
  pay_amount: string;
  pay_at_hotel?: number;
  hotel_balance?: string;
  hotel_commission?: string;
  hotel_deposit?: string;
  hotel_transaction_fee?: string;
  order_status: number;
  refund_status: number;
  use_date: string | null;
  end_date: string | null;
  /** 支付截止时间(待支付单才有值);到点由后端超时任务自动取消并释放库存 */
  payment_expires_at?: string | null;
  created_at: string;
}

/** 订单详情 */
export interface OrderDetail extends OrderItemData {
  longstay_discount?: string | number;
  site_id: number;
  user_id: number;
  unit_price: string;
  original_price: string;
  total_amount: string;
  discount_amount: string;
  pay_method: number;
  pay_trade_no: string;
  pay_time: string | null;
  contact_name: string;
  contact_phone: string;
  verify_code: string;
  cancel_reason: string;
  remark: string;
  /** 下单时第 1 步填的特殊要求(商户端预订详情同一字段);没填为空串 */
  special_requests?: string;
  /**
   * 仅已取消/退款中/已退款的单会带:谁取消的 + 退款单号与金额。
   * `operatorType` 取自 `order_booking_event` 最后一条 `cancelled` 事件
   * (0系统 1住客 **2商户** 3平台)—— `order_main` 上没有这个字段。
   */
  cancelInfo?: {
    needsDestination?: boolean;
    refundChannel?: number | null;
    refundStatus?: number | null;
    operatorType: number;
    refundNo: string;
    refundAmount: number;
  };
}

/** 核销码展示数据 */
export interface VerifyCodeData {
  orderNo: string;
  verifyCode: string;
  orderStatus: number;
  goodsName: string;
  skuName: string;
  quantity: number;
  useDate: string | null;
}

/* ============================================================
 * 营销(marketing-service /api/v1/app/marketing/*)
 * ============================================================ */

/** 促销中心活动(列表) */
export interface CampaignItem {
  id: number;
  title: string;
  subtitle: string;
  /** 活动类型:0 常规 1 季节 2 每周 3 每月 4 节日/特别活动(后台「促销活动」里选) */
  campaign_type: number;
  banner: string;
  landing_url: string;
  start_time: string | null;
  end_time: string | null;
}

/** 促销中心活动详情:附本活动可领的券(统一券口径) */
export interface CampaignDetail extends CampaignItem {
  coupon_ids: number[];
  coupons: CouponView[];
  sort: number;
  status: number;
}

/** 专题位 Banner(marketing_banner position=3) */
export interface PromoBanner {
  id: number;
  title: string;
  image: string;
  link_type: number;
  link_value: string;
}

/** 券状态(后端 CouponView::STATUS_*,文案由前端 i18n 决定) */
export type CouponStatus =
  | 'claimable'
  | 'unclaimable'
  | 'available'
  | 'unusable'
  | 'used'
  | 'expired'
  | 'void';

/** 不可领 / 不可用原因(后端 CouponView::REASON_*) */
export type CouponReason =
  | 'sold_out'
  | 'limit_reached'
  | 'not_started'
  | 'expired'
  | 'used'
  | 'void'
  | 'min_amount'
  | 'scope'
  | 'offline'
  /* PRD §17.5 资格条件(shared CouponEligibility::REASON_*) */
  | 'nights'
  | 'advance'
  | 'stay_date'
  | 'min_rooms'
  | 'min_hotels'
  | 'protected_minimum'
  | 'long_stay_exclusive';

/**
 * 统一优惠券视图:领券中心 / 活动详情 / 券详情 / 我的券 / 结账共用同一套字段。
 * 未领取的券 `receive_id=0`、`coupon_code=''`;已领取的券带券码与状态。
 */
export interface CouponView {
  /** 券模板ID(领取时提交) */
  coupon_id: number;
  /** 领券记录ID(未领取=0;下单提交的 couponId 是这个) */
  receive_id: number;
  coupon_code: string;
  coupon_name: string;
  /** 1 满减 2 折扣 3 无门槛 */
  coupon_type: number;
  /** 满减/无门槛=金额,折扣=10 分制折扣率(如 8.5) */
  discount_value: number;
  /** 使用门槛,0=无门槛 */
  min_amount: number;
  /** 折扣券封顶,0=不限 */
  max_discount: number;
  /** 0 全部 1 酒店 2 门票 3 指定商品 */
  goods_scope: number;
  goods_ids: number[];
  property_ids: number[];
  sku_ids: number[];
  room_type_ids: number[];
  applicable_hotels: { property_id: number; property_name: string }[];
  applicable_rooms: { room_type_id: number; property_id: number; room_name: string }[];
  applicable_goods: { goods_id: number; goods_name: string }[];
  applicable_ticket_types: { sku_id: number; goods_id: number; ticket_name: string }[];
  /** 0 不可与其他优惠叠加 1 可叠加 */
  stackable: number;
  valid_start: string | null;
  valid_end: string | null;
  remark: string;
  status: CouponStatus;
  /** null = 可领 / 可用 */
  unusableReason: CouponReason | null;
  /* ---- 券模板侧特有(领券中心 / 活动详情) ---- */
  total_count?: number;
  received_count?: number;
  per_user_limit?: number;
  myReceived?: number;
  canClaim?: boolean;
  /** 1 固定日期 2 领取后N天 */
  valid_type?: number;
  valid_days?: number;
  /* ---- 领券记录侧特有(我的券 / 结账) ---- */
  order_id?: number;
  /** 传了下单上下文时才有值 */
  discount?: number;
}

/** 我的优惠券分类 */
export type MyCouponType = 'available' | 'used' | 'expired';

/** 促销码兑换结果 */
export interface PromoRedeemResult {
  receiveId: number;
  couponCode: string;
  couponName: string;
  validStart: string | null;
  validEnd: string | null;
}

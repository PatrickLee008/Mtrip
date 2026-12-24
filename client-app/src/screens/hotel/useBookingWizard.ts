/**
 * 订房向导的数据层(完整模式 `HotelBookingScreen` 与关怀模式 `HotelBookingLiteScreen` 共用)
 *
 * 两个模式的版式完全不同,但**下单口径必须是同一份** —— 否则同一个账号在两种模式下
 * 算出来的实付金额、能不能用券、余额够不够会对不上。抽在这里的只有状态 / 取数 / 下单,
 * 不含任何排版(与「我的精选」的 `useMyPickData` 同一做法)。
 *
 * 约定沿用原页面(改动前写在 `HotelBookingScreen` 头部):
 *   - **两种模式**:带 `propertyId` + `roomTypeId` 是真实模式,真的调 `/app/order/create` +
 *     `/app/order/pay` 落单;不带参数是演示模式,数值来自 `bookingDemo.ts`,不发任何请求。
 *   - 真实模式下**不提交**加购项(后端没有加购价目表)与多住宿(一次 `create` 只收一个 sku)。
 *   - 渠道:mTrip 钱包余额(`payMethod=3`)+ KBZPay MMQR(`payMethod=5`,由 `getPayMethods`
 *     按站点绑定决定是否可用;接口失败时退化为只有余额可用)。其余置灰 + Coming soon。
 *     选 MMQR 下单后进 `MmqrPayScreen` 扫码,支付结果在那一页轮询。
 *   - **钱包部分抵扣**(Super Admin PRD v1.0.14 模块 25,2026-11-11):钱包不再是与 MMQR 互斥的「一种渠道」,
 *     而是一枚开关 `walletOn`(默认取渠道表钱包行的 `autoApply`,用户付款前可关)。
 *     抵扣额 `walletApplied` = min(余额, 酒店单笔限额 `maxUse.hotel`, 应付),剩余 `remainingDue` 由
 *     `method`(实际只有 MMQR 可选)付清:钱包够付全额 → `payMethod=3`;不够 → MMQR + `useWallet=1`(码只收剩余);
 *     关掉钱包 → 整单 MMQR。`method` 从此只表示「补差额 / 整单」的那个渠道,不再取 `'wallet'`。
 *   - 优惠券抵扣额一律由服务端 `/marketing/coupon/match-list` 给出,前端不自己算。
 *
 * 关怀模式传 `enableMultiStay: false`:步骤序列恒为 dates → guests → review → payment,
 * 不出现 `trip` 与 Add More Stay —— 真实下单本来就不支持多住宿,关怀版不给死路。
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { fetchHotelDetail } from '@/api/goods';
import { fetchCouponMatchList, type BestCoupon } from '@/api/marketing';
import { createOrder, payOrder } from '@/api/order';
import {
  PAY_METHOD,
  getPayMethods,
  isBalanceEnabled,
  isMethodEnabled,
  walletRule,
  walletSplit,
  type PayMethodOption,
} from '@/api/pay';
import { ApiError } from '@/api/request';
import { apiTripCreate, apiTripPay } from '@/api/trip';
import { API_CODE, type PriceChangeDetail } from '@/api/types';
import { fetchTravelerList } from '@/api/user';
import {
  estimatedNightlyPrice,
  formatDayMonth,
  nightsBetween,
  nightsLabel,
  normalizeDates,
} from '@/components/hotel/booking/bookingFormat';
import type { RootStackParamList } from '@/navigation/types';
import {
  BOOKING_DEMO,
  BOOKING_SECOND_STAY,
  scaleStay,
  type BookingAddonKey,
  type BookingStay,
  type BookingStepKey,
  type LeadGuestForm,
  type PaymentMethodKey,
} from '@/screens/hotel/bookingDemo';
import { cartTripItems, useTripQuote } from '@/screens/hotel/useTripQuote';
import { useCheckoutWindow } from '@/screens/hotel/useCheckoutWindow';
import { useCommonStore } from '@/store/commonStore';
import { useRoomCartStore, type TripStay } from '@/store/roomCartStore';
import { useSiteStore } from '@/store/siteStore';
import { useUserStore } from '@/store/userStore';
import { isWalletPaid, mmqrRouteParams, requestMmqr } from '@/screens/pay/mmqrPay';
import type { CouponView, RefundRule } from '@/types/models';
import { formatMoney } from '@/utils/format';
import { isContactMobile, isEmail } from '@/utils/validate';
import { addonsEstimate } from '@/screens/hotel/addonPricing';
import type { GoodsSku, HotelAddon } from '@/types/models';

/** 多酒店行程里「正在挑的那一家」(车)的住宿 key;其余住宿的 key 来自 `tripStays` */
export const ACTIVE_STAY_KEY = 'active';

/** 设计稿写死「还能再加 2 位同行人」 */
export const ADDITIONAL_QUOTA = 2;

/** 向导入参(两个模式的路由参数同形) */
export type BookingWizardParams = RootStackParamList['HotelBooking'];

interface Options {
  params: BookingWizardParams;
  /** 支付成功后 replace 的目标路由(完整模式 / 关怀模式各一页) */
  successRoute: 'BookingSuccess' | 'BookingSuccessLite';
  /** 是否允许多住宿(trip 步骤 + Add More Stay);关怀模式传 false */
  enableMultiStay?: boolean;
  /**
   * 步骤序列覆盖。关怀模式新稿(`2540:19101`)把四步收成两步,传 `['guests', 'payment']` ——
   * **刻意复用原有的 step key**,这样 `goNext` 里那两段校验(姓名/手机、渠道/登录/余额/下单)
   * 原样生效,不用为 Lite 再写一份。不传就是完整模式的原序列。
   */
  steps?: BookingStepKey[];
  /**
   * 未登录时是先弹「Account Login Required」浮层再跳登录页(关怀模式新稿 `2540:20959`),
   * 还是直接跳。完整模式的稿子里没有这张浮层,默认 false 保持原行为。
   */
  confirmLogin?: boolean;
  /**
   * 是否使用房型购物车(多房间预订走 `trip/create`)。
   * 关怀模式传 false —— 它的详情页不加购,但车里可能还留着完整模式挑的房,
   * 不关掉的话会在关怀模式下悄悄按车里的内容下单。
   */
  useCart?: boolean;
  /**
   * 邮箱是否选填。完整模式表单把邮箱标了必填(确认函发往该邮箱);
   * 关怀模式新稿把邮箱收成可展开的选填项,传 true。填了的话两边都校验格式。
   */
  emailOptional?: boolean;
}

/**
 * 演示数据 → 一段住宿。设计稿那组金额本来就是「1 晚 1 间」的,直接当作 `units` 基数,
 * 再由 `scaleStay` 按实际晚数与间数摊开(默认 1 晚 1 间时与设计稿完全一致)。
 * `dates` 是搜索页带进来的入离日期,没有才用设计稿那组。
 */
function makeStay(
  source: typeof BOOKING_DEMO | typeof BOOKING_SECOND_STAY,
  key: string,
  dates?: { checkIn: string; checkOut: string },
): BookingStay {
  return scaleStay({
    key,
    demo: true,
    hotelKey: source.hotelKey,
    roomKey: source.roomKey,
    checkIn: dates?.checkIn ?? source.checkIn,
    checkOut: dates?.checkOut ?? source.checkOut,
    adults: source.adults,
    childCount: source.children,
    rooms: source.rooms,
    addons: [],
    units: {
      originalPrice: source.originalPrice,
      roomPrice: source.roomPrice,
      taxes: source.taxes,
      total: source.total,
      points: source.points,
    },
    taxPercent: source.taxPercent,
    originalPrice: 0,
    roomPrice: 0,
    taxes: 0,
    total: 0,
    points: 0,
  });
}

export function useBookingWizard({
  params,
  successRoute,
  enableMultiStay = true,
  steps,
  confirmLogin = false,
  emailOptional = false,
  useCart = true,
}: Options) {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const isLogin = useUserStore((s) => s.isLogin);
  const profile = useUserStore((s) => s.profile);
  const refreshProfile = useUserStore((s) => s.refreshProfile);
  const currency = useSiteStore((s) => s.currency);
  const showToast = useCommonStore((s) => s.showToast);

  const comingSoon = () => showToast(t('home.comingSoon'));
  /** 钱包可用余额:登录后取 `/app/user/me` 的 balance(字符串),演示模式回落设计稿数值 */
  const liveBalance = isLogin ? Number(profile?.balance ?? 0) : BOOKING_DEMO.walletBalance;
  /**
   * 提交那一刻的余额。扣款成功后会刷新资料(「更多」页要看到新余额),但成功弹窗背后的钱包卡与抵扣小卡
   * 仍应显示付款前的数(否则会闪成「可用 86,000 / 抵扣后 71,000」);建单失败 / 价格变动时清掉,回到实时余额。
   */
  const [balanceAtSubmit, setBalanceAtSubmit] = useState<number | null>(null);
  const walletBalance = balanceAtSubmit ?? liveBalance;

  /**
   * 从「Add Hotel and Homestay」挑完下一家回来:向导是新挂载的,**从第 1 步开始** ——
   * 每家酒店要各自选附加服务、可以换主要入住人。主要入住人默认沿用上一家(暂存的表单),
   * 特殊要求与附加服务清空(各家服务与价格不同)。上一家第 1 步的内容已随那段住宿存进 TripStay。
   */
  const draftRef = useRef(useRoomCartStore.getState().tripDraft);
  const resumeTrip = enableMultiStay && useRoomCartStore.getState().tripStays.length > 0;
  const [step, setStep] = useState<BookingStepKey>(steps?.[0] ?? (resumeTrip ? 'details' : 'dates'));
  /** 未登录时的确认浮层(只有 `confirmLogin` 打开时才会被置起) */
  const [loginPrompt, setLoginPrompt] = useState(false);
  /**
   * 入离日期优先用搜索页选好的那组(`HotelResults → HotelDetail → 这里` 透传);
   * 没带或已经过期时，按搜索页默认区间从今天入住。
   */
  const initialDates = useMemo(() => normalizeDates(params?.checkIn, params?.checkOut), [
    params?.checkIn,
    params?.checkOut,
  ]);
  const [stays, setStays] = useState<BookingStay[]>([
    makeStay(BOOKING_DEMO, 'stay1', initialDates),
  ]);
  const [request, setRequest] = useState(draftRef.current?.request ?? '');
  const [agreed, setAgreed] = useState(false);
  const [form, setForm] = useState<LeadGuestForm>(
    draftRef.current?.form ?? {
      firstName: '',
      lastName: '',
      phone: '',
      email: '',
      saveInfo: false,
    },
  );
  /**
   * 补差额 / 整单的渠道(钱包是独立开关 `walletOn`,见文件头)。初始未选;渠道表回来后 MMQR 可用就默认预选它,
   * 其余渠道点了只弹 Coming soon。
   */
  const [method, setMethod] = useState<PaymentMethodKey | null>(null);
  /** 用户动过渠道之后不再自动预选 */
  const methodTouched = useRef(false);
  /** 钱包开关:null = 用户没动过,跟随后台的 `autoApply` */
  const [walletPick, setWalletPick] = useState<boolean | null>(null);
  /**
   * 站点可用渠道(`/app/order/pay/methods`)。null = 未登录 / 请求失败 → 退化为原写死逻辑:
   * 只有余额可用,MMQR 灰显。
   */
  const [payMethods, setPayMethods] = useState<PayMethodOption[] | null>(null);
  useEffect(() => {
    if (!isLogin) {
      setPayMethods(null);
      return;
    }
    let alive = true;
    void getPayMethods(currency || undefined)
      .then((rows) => {
        if (alive) setPayMethods(Array.isArray(rows) ? rows : null);
      })
      .catch(() => {
        if (alive) setPayMethods(null);
      });
    return () => {
      alive = false;
    };
  }, [isLogin, currency]);
  const mmqrEnabled = isMethodEnabled(payMethods, PAY_METHOD.MMQR, currency || undefined);
  const walletEnabled = isBalanceEnabled(payMethods);
  /** 后台钱包规则:是否默认自动抵扣、酒店单笔限额 */
  const { autoApply: walletAutoApply, maxUseHotel: walletCap } = walletRule(payMethods);
  /** 钱包开关的实际值:站点关掉余额时恒为关 */
  const walletOn = walletEnabled && (walletPick ?? walletAutoApply);
  const setWalletOn = (on: boolean) => {
    if (on && !walletEnabled) {
      comingSoon();
      return;
    }
    setWalletPick(on);
  };
  /* 渠道表回来后纠正预选:MMQR 可用且用户没动过 → 默认选 MMQR;MMQR 不可用时不能停在 MMQR 上 */
  useEffect(() => {
    if (method === 'mmqr' && !mmqrEnabled) setMethod(null);
    else if (method === null && mmqrEnabled && !methodTouched.current) setMethod('mmqr');
  }, [method, mmqrEnabled]);
  /**
   * 渠道选择:`'wallet'` 切换钱包开关(关怀模式与旧版支付页的钱包行仍按「行」点);
   * MMQR 可用时单选(再点一次取消);其余弹 Coming soon。
   */
  const selectMethod = (key: PaymentMethodKey | null) => {
    if (key === 'wallet') {
      setWalletOn(!walletOn);
      return;
    }
    if (key === null || (key === 'mmqr' && mmqrEnabled) || (key === 'hotel' && cartQuote?.payAtHotelAvailable)) {
      methodTouched.current = true;
      setMethod((prev) => (key !== null && prev === key ? null : key));
      return;
    }
    comingSoon();
  };
  const [expanded, setExpanded] = useState<'card' | 'mobileBanking' | null>(null);
  const [payResult, setPayResult] = useState<'success' | 'error' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** 房型购物车:有内容就走 Trip 多房间下单,支付成功后清空 */
  const cartRooms = useRoomCartStore((s) => s.items);
  const cartPropertyId = useRoomCartStore((s) => s.propertyId);
  const cartCitizen = useRoomCartStore((s) => s.citizen);
  const cartHotelName = useRoomCartStore((s) => s.hotelName);
  const checkoutCart = useRoomCartStore((s) => s.checkout);
  const clearCart = useRoomCartStore((s) => s.clear);
  const storedTripStays = useRoomCartStore((s) => s.tripStays);
  const removeTripStay = useRoomCartStore((s) => s.removeTripStay);
  const stashStay = useRoomCartStore((s) => s.stashStay);
  const clearTripDraft = useRoomCartStore((s) => s.clearTripDraft);
  /* 暂存已恢复,清掉(再去挑下一家时会重新暂存) */
  useEffect(() => {
    if (draftRef.current) clearTripDraft();
  }, [clearTripDraft]);
  const [failReason, setFailReason] = useState('');
  /**
   * 真实下单成功后的订单主键 / 单号 / 实付金额 / 核销码(二维码),传给成功页。
   * `orderId` 是给成功页的「View Booking」跳 `OrderDetail` 用的(那个路由收的是数字主键,不是单号)。
   */
  const [paid, setPaid] = useState<{
    orderId: number;
    orderNo: string;
    payAmount: number;
    verifyCode: string;
    /** 多房间链路的 Trip 主键;单房型为 0。结果页要靠它读整车明细与重付 */
    tripId: number;
  } | null>(null);
  /**
   * 多房间建单成功那一刻的金额快照。建单后立刻 `checkoutCart()` 清空车(防重复下单),
   * 页面若还按车算会退回单房型金额 —— 支付成功弹窗背后曾闪成「应付 39,000」而实扣 157,000。
   * 有快照时向页面输出快照值。
   */
  const [priceSnapshot, setPriceSnapshot] = useState<{
    payable: number;
    roomTotal?: number;
    longstay: number;
    /** 建单时是否由钱包全额覆盖(决定步骤数,建单后余额变了也不跳) */
    walletCovers: boolean;
    /** 建单时的钱包抵扣额(扣款后余额变了,页面仍按这个数显示) */
    walletApplied: number;
    /** 建单时的各段住宿与小计(第 2 步 Stay 卡片;车清空后仍按它显示) */
    stays: TripStay[];
    stayPrices: { original: number; longstayDiscount: number; addonAmount: number; total: number }[];
  } | null>(null);

  /**
   * 主要入住人的姓名有两个来源,都**只填姓名**:
   *   1) 进页面时自动读**默认常旅客**(`is_default=1`);没设默认就不填 —— 拿最新一条会让人莫名其妙。
   *   2) 从常旅客页选回来(`params.leadGuest`,见 TravelersScreen 的 pick 模式)。
   * 电话与邮箱填不了:`user_traveler` 没有联系方式列,`/app/user/me` 的手机号与邮箱又都是脱敏的
   * (`AuthService::profile` 走 MaskHelper),拿脱敏值占位会被用户直接提交上去。
   */
  const autoFilled = useRef(false);
  useEffect(() => {
    if (!isLogin || autoFilled.current) return;
    autoFilled.current = true;
    void fetchTravelerList()
      .then((rows) => {
        const preset = rows.find((r) => r.is_default === 1);
        if (!preset) return;
        /* 只在用户还没动过姓名两栏时填,不覆盖已输入的内容 */
        setForm((prev) =>
          prev.firstName || prev.lastName
            ? prev
            : { ...prev, firstName: preset.first_name, lastName: preset.last_name, noLastName: !preset.last_name },
        );
      })
      .catch(() => undefined);
  }, [isLogin]);

  /* 进支付步(多房间钱包在复核步)先把余额刷新一次:本地资料可能是上次启动时缓存的,拿旧余额会误判「余额不足」 */
  useEffect(() => {
    if ((step !== 'payment' && step !== 'review') || !isLogin) return;
    void refreshProfile().catch(() => undefined);
  }, [step, isLogin, refreshProfile]);

  /**
   * 从常旅客页选回来。依赖用的是 `picked` 的**对象身份**:React Navigation 只在 params 真的变化时
   * 才换一个新对象,普通重渲染拿到的是同一个引用,所以这个副作用每次「选择并返回」只跑一次,
   * 不会反复盖掉用户之后手改的姓名 —— 也就不需要再 `setParams` 去清参数
   * (那个 API 在联合类型的路由参数上还有类型坑)。
   */
  const picked = params?.leadGuest;
  useEffect(() => {
    if (!picked) return;
    setForm((prev) => ({ ...prev, firstName: picked.firstName, lastName: picked.lastName, noLastName: !picked.lastName }));
  }, [picked]);

  /**
   * 真实模式:房型卡带 `propertyId` / `roomTypeId` 进来时,拉一次 `/hotels/detail`,
   * 用真实酒店名、房型名与 `base_price` 覆盖演示数据。
   *
   * 价格口径按后端来:房费按入住区间逐晚合计，缺少报价时回退基础价;**不加税费、不加加购**
   *   —— 后端 `OrderController::create` 的价钱来自锁库存的日历价,再减长住折扣与优惠券,
   *      没有税费概念;加购(早餐/接送/保险)后端也没有价目表,本次只在页面内展示、不提交。
   * 最终实付以 `create` 返回的 `priceDetail.payAmount` 为准。
   */
  const propertyId = params?.propertyId;
  const isCitizen = cartPropertyId === propertyId && cartCitizen ? 1 : undefined;
  const roomTypeId = params?.roomTypeId;
  const realMode = Boolean(propertyId && roomTypeId);
  const [loadingGoods, setLoadingGoods] = useState(realMode);
  /** 真实商品的退改规则,给关怀模式 Step 1 的 Cancellation Policy 卡用(演示模式为空) */
  const [bookingRoom, setBookingRoom] = useState<GoodsSku>();
  const [refundRules, setRefundRules] = useState<RefundRule[]>([]);
  /** 物业支持到店付款(本期只用于核对页/支付页的「即将开放」提示) */
  const [payAtHotel, setPayAtHotel] = useState(false);
  /** 物业已发布的附加服务(Enhance Your Stay 的真实选项);演示模式为空,继续用设计稿三张卡 */
  const [addonOptions, setAddonOptions] = useState<HotelAddon[]>([]);

  useEffect(() => {
    if (!propertyId || !roomTypeId) return;
    let alive = true;
    setLoadingGoods(true);
    void fetchHotelDetail(propertyId, { ...initialDates, citizen: isCitizen })
      .then((detail) => {
        if (!alive) return;
        setPayAtHotel(Boolean(detail.payAtHotel));
        setAddonOptions(detail.addons ?? []);
        const sku = (detail.skus ?? []).find((r) => r.id === roomTypeId);
        setBookingRoom(sku);
        if (!sku) return;
        setRefundRules(detail.refundRules ?? []);
        const unit = estimatedNightlyPrice(sku) || 0;
        setStays([
          scaleStay({
            key: `property-${propertyId}-room-${roomTypeId}`,
            demo: false,
            propertyId,
            roomTypeId,
            hotelName: detail.goods_name,
            roomName: sku.room_name ?? '',
            address: detail.address ?? '',
            hotelImage: detail.cover_image || detail.images?.[0],
            bedType: sku.bed_type ?? undefined,
            hotelKey: BOOKING_DEMO.hotelKey,
            roomKey: BOOKING_DEMO.roomKey,
            checkIn: initialDates.checkIn,
            checkOut: initialDates.checkOut,
            adults: Math.max(1, Number(sku.max_guests) || 2),
            childCount: 0,
            rooms: 1,
            addons: draftRef.current?.addons ?? [],
            /* 真实商品没有税费与积分,只有房费(见 goNext 的说明) */
            units: { originalPrice: unit, roomPrice: unit, taxes: 0, total: unit, points: 0 },
            taxPercent: 0,
            originalPrice: 0,
            roomPrice: 0,
            taxes: 0,
            total: 0,
            points: 0,
          }),
        ]);
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) setLoadingGoods(false);
      });
    return () => {
      alive = false;
    };
  }, [propertyId, roomTypeId, initialDates, isCitizen]);

  const multi = stays.length > 1;
  const current = stays[0];

  /* ------------------------------------------------------------ 房型购物车(多房间预订) */
  /**
   * 车里**能落单**的房型:有真实 `sku` 且车属于某个物业(演示房型没有 sku,进不了真实下单)。
   * 这个判定必须与 `submit` 里组 `tripItems` 的条件**完全一致** ——
   * 否则页面显示/校验的金额会与实际提交的内容错开。
   */
  const activeRooms = useMemo(
    () =>
      useCart && cartPropertyId && cartPropertyId === propertyId
        ? cartRooms.filter((room) => room.sku)
        : [],
    [useCart, cartRooms, cartPropertyId, propertyId],
  );
  /**
   * 多酒店行程(Figma 1675:9406):已加入行程的住宿(`tripStays`,第 2 步「Add Hotel and Homestay」转存的)
   * + 正在挑的这一家(车)。每段各自的物业与入离日期,一次 `trip/create` 下单。
   * 关怀模式不开多酒店(`enableMultiStay=false`),只看车。
   */
  const hotelStays = useMemo<TripStay[]>(
    () => [
      ...(useCart && enableMultiStay ? storedTripStays : []),
      ...(activeRooms.length > 0
        ? [
            {
              key: ACTIVE_STAY_KEY,
              propertyId: cartPropertyId as number,
              hotelName: cartHotelName || current.hotelName || '',
              checkIn: current.checkIn,
              checkOut: current.checkOut,
              citizen: Boolean(isCitizen),
              items: activeRooms,
            },
          ]
        : []),
    ],
    [useCart, enableMultiStay, storedTripStays, activeRooms, cartPropertyId, cartHotelName, current.hotelName, current.checkIn, current.checkOut, isCitizen],
  );
  /** 所有住宿里能落单的房型,顺序与 `tripBaseItems` 一一对应(选券的行净额预估按下标取单价) */
  const tripRooms = useMemo(() => hotelStays.flatMap((stay) => stay.items), [hotelStays]);
  /** 多房间模式:金额与间数一律以车(及已加入的住宿)为准,不再是路由带进来的那一个 `roomTypeId` */
  const cartMode = tripRooms.length > 0;
  /**
   * 各段住宿对应的 Trip 行(不含联系人),每段带自己的物业与入离日期。`trip/quote` 试算与 `submit` 的
   * `trip/create` **共用这一份**,保证试算的就是将要提交的内容。
   */
  const tripBaseItems = useMemo(
    () =>
      hotelStays.flatMap((stay) => cartTripItems(stay.propertyId, stay.items, stay.checkIn, stay.checkOut, stay.citizen)),
    [hotelStays],
  );
  /**
   * 房费预估 = Σ 各段(单价 × 间数 × 该段晚数),与详情页底栏、购物车页同一公式;
   * 实付以 `trip/quote` / `trip/create` 为准。
   */
  const cartTotal = useMemo(
    () =>
      hotelStays.reduce((sum, stay) => {
        const nights = Math.max(1, nightsBetween(stay.checkIn, stay.checkOut));
        return sum + stay.items.reduce((acc, room) => acc + room.price * room.quantity * nights, 0);
      }, 0),
    [hotelStays],
  );
  const roomCount = cartMode
    ? tripRooms.reduce((sum, room) => sum + room.quantity, 0)
    : current.rooms;

  /* ------------------------------------------------------------ 结账优惠券(C-M6) */
  /**
   * 进入复核步时**自动应用最优券**,用户可在弹窗里换一张 / 不用券 / 恢复最优券。
   * 每张券对本单的抵扣额一律由服务端 `/marketing/coupon/match-list` 给出
   * (与下单时 `PricingService::resolveCoupon` 同一公式),前端不自己算 —— 否则这里显示的
   * 优惠会和实际扣款对不上。改日期/间数后房费变了会重新拉一次,即「切换后重新试算」。
   *
   * 只在**真实模式且已登录**时启用:演示模式没有 propertyId,券接口也要登录态。
   */
  const [couponList, setCouponList] = useState<CouponView[]>([]);
  const [bestCoupon, setBestCoupon] = useState<BestCoupon | null>(null);
  /** 当前选用的领券记录 id;0 = 不使用优惠券 */
  const [couponId, setCouponId] = useState(0);
  /** 用户手动动过券之后就不再被自动最优券覆盖 */
  const [couponTouched, setCouponTouched] = useState(false);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponOpen, setCouponOpen] = useState(false);

  /**
   * 试算入参:多房间 = 整车(与 `trip/create` 同一份);单房型 = 一项(与 `createOrder` 同参:
   * 物业 / 房型 / 间数 / 日期)。单房型也走 `trip/quote` —— 一项的 Trip 与 `order/create`
   * 计价完全一致(同一套日历价 / 长住 / 券,且券按该物业与房型校验,2026-09-28 实测三种券型逐项相等)。
   * 演示模式(没有真实房型)不试算。
   */
  /**
   * 附加服务(真实酒店):只认当前物业已发布的项;按「住宿」收一次,带在当前住宿的第一行上
   * (后端按同物业同日期合并间数)。人数 = 成人 + 儿童,给「按人」计价用。
   */
  const selectedAddons = useMemo(
    () => current.addons.filter((key) => addonOptions.some((option) => option.key === key)),
    [current.addons, addonOptions],
  );
  const guestCount = Math.max(1, current.adults + current.childCount);
  /**
   * 每段住宿的 Trip 行 + 这一段自己的第 1 步内容:附加服务与人数带在该段第一行上,
   * 联系人与特殊要求按段取 —— 车里正在挑的这一家(active)取向导当前表单,已加入的住宿取它存下的那份。
   * `trip/quote` 与 `trip/create` 共用,保证试算的就是将要提交的内容。
   */
  const stayLines = useMemo(
    () =>
      hotelStays.map((stay) => {
        const active = stay.key === ACTIVE_STAY_KEY;
        const addons = active ? selectedAddons : (stay.addons ?? []);
        const guests = active ? guestCount : (stay.guestCount ?? 1);
        const items = cartTripItems(stay.propertyId, stay.items, stay.checkIn, stay.checkOut, stay.citizen).map((item, i) =>
          i === 0 && addons.length > 0 ? { ...item, addons, guestCount: guests } : item,
        );
        return {
          items,
          lead: active ? form : (stay.lead ?? form),
          request: active ? request : (stay.request ?? ''),
        };
      }),
    [hotelStays, selectedAddons, guestCount, form, request],
  );
  const tripItemsWithAddons = useMemo(() => stayLines.flatMap((line) => line.items), [stayLines]);

  const quoteItems = useMemo(
    () =>
      cartMode
        ? tripItemsWithAddons
        : realMode && current.propertyId && current.roomTypeId
          ? [
              {
                propertyId: current.propertyId,
                roomTypeId: current.roomTypeId,
                quantity: current.rooms,
                useDate: current.checkIn,
                endDate: current.checkOut,
                isCitizen,
                ...(selectedAddons.length > 0 ? { addons: selectedAddons, guestCount } : {}),
              },
            ]
          : [],
    [cartMode, tripItemsWithAddons, realMode, current.propertyId, current.roomTypeId, current.rooms, current.checkIn, current.checkOut, isCitizen, selectedAddons, guestCount],
  );
  /**
   * 试算(`trip/quote`,与下单同一套后端计价),见 `useTripQuote`:
   *   `cartQuote` 房型/日期一致即有效 —— 原价、长住优惠、券门槛基数用它;
   *   `tripQuote` 连券也一致才有效 —— 券额、应付、余额校验用它。
   * 为空(未登录 / 演示 / 日期没选全 / 请求中 / 失败)时退回预估值(多房间 `cartTotal`,单房型 `current.total`)。
   * 传原始 `couponId`(而不是 appliedCoupon):券不适用时正好由试算的 couponError 报出来。
   */
  const { itemsQuote: cartQuote, quote: tripQuote, refresh: refreshQuote } = useTripQuote(
    quoteItems,
    couponId,
    isLogin && Boolean(current.checkIn && current.checkOut),
    method === 'hotel',
  );
  /**
   * 各段住宿的小计(第 2 步 Stay 卡片的 TOTAL AMOUNT):试算行按下标对上各段(日历价 − 长住优惠,不含券),
   * 没有试算时按 单价 × 间数 × 该段晚数 预估。
   */
  const stayPrices = useMemo(() => {
    let offset = 0;
    return hotelStays.map((stay) => {
      const nights = nightsBetween(stay.checkIn, stay.checkOut);
      let original = 0, longstayDiscount = 0, addonAmount = 0;
      for (const room of stay.items) {
        const line = cartQuote?.items[offset++];
        original += line?.original ?? room.price * room.quantity * nights;
        longstayDiscount += line?.longstayDiscount ?? 0;
        addonAmount += line?.addonAmount ?? 0;
      }
      const total = Math.round((original - longstayDiscount + addonAmount) * 100) / 100;
      return { original, longstayDiscount, addonAmount, total };
    });
  }, [hotelStays, cartQuote]);
  /** 向导各处要用的房费口径:试算有值取日历价合计;否则多房间看车、单房型看当前住宿的预估 */
  const roomsTotal = cartQuote?.original ?? (cartMode ? cartTotal : current.total);
  /** 复核页房费/合计的覆盖值:多房间恒传整车;单房型只在试算到了才传,否则 ReviewBody 按这一段住宿自己算 */
  const reviewRoomTotal = cartMode || cartQuote ? roomsTotal : undefined;

  const couponEnabled = realMode && isLogin && !multi;
  /**
   * 试算基数:多房间要按整车净额算,否则券的抵扣额会按单间去匹配门槛,与后端整单口径对不上。
   * 试算回来后取「日历价合计 − 长住优惠」,与后端 resolveCoupon 的门槛基数一致;
   * 这个值与选哪张券无关,所以券列表 ↔ 试算只会互相触发一轮,不会来回震荡。
   */
  const couponBase = cartQuote
    ? cartQuote.original - cartQuote.longstayDiscount
    : cartMode
      ? cartTotal
      : current.roomPrice;

  /**
   * 选券列表的整单上下文(PRD §17.5):按行带间数 / 晚数 / 入离日期 / 该行净额,后端用与下单同一实现
   * 判定资格(指定房型、最少间数、长住、早鸟、入住日期段),券一开始就判对,不再「先显示可用、试算后撤回」。
   * 行净额有试算取试算(原价 − 长住),否则按底价预估;这个值与选哪张券无关,不会引起券列表 ↔ 试算来回触发。
   * 日期没选全时不带(后端退回单项判定)。
   */
  const couponItems = useMemo(() => {
    if (!current.checkIn || !current.checkOut) return [];
    return quoteItems.map((item, i) => {
      const nights = Math.max(1, nightsBetween(item.useDate, item.endDate));
      const line = cartQuote?.items[i];
      const estimate = cartMode ? (tripRooms[i]?.price ?? 0) * item.quantity * nights : current.total;
      return {
        propertyId: item.propertyId,
        roomTypeId: item.roomTypeId,
        quantity: item.quantity,
        nights,
        checkIn: item.useDate,
        checkOut: item.endDate,
        amount: line ? line.original - line.longstayDiscount : estimate,
      };
    });
  }, [quoteItems, cartQuote, cartMode, tripRooms, current.checkIn, current.checkOut, current.total]);
  const couponItemsKey = JSON.stringify(couponItems);

  useEffect(() => {
    if (!couponEnabled || !propertyId || !roomTypeId || couponBase <= 0) {
      setCouponList([]);
      setBestCoupon(null);
      return;
    }
    let alive = true;
    setCouponLoading(true);
    void fetchCouponMatchList({
      orderType: 1,
      propertyId,
      roomTypeId,
      amount: couponBase,
      items: couponItems.length > 0 ? couponItems : undefined,
    })
      .then((data) => {
        if (!alive) return;
        setCouponList(data.list);
        setBestCoupon(data.best);
        setCouponId((prev) => {
          /* 没动过 → 自动应用最优券 */
          if (!couponTouched) return data.best?.couponId ?? 0;
          /* 动过 → 原来那张若因金额变化而失效,退回最优券(没有就退回不使用) */
          if (prev === 0) return 0;
          const still = data.list.find((c) => c.receive_id === prev && c.unusableReason === null);
          return still ? prev : (data.best?.couponId ?? 0);
        });
      })
      .catch(() => {
        if (!alive) return;
        setCouponList([]);
        setBestCoupon(null);
      })
      .finally(() => {
        if (alive) setCouponLoading(false);
      });
    return () => {
      alive = false;
    };
    // couponItemsKey 是 couponItems 的内容序列化
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [couponEnabled, propertyId, roomTypeId, couponBase, couponTouched, couponItemsKey]);

  /** 真正生效的券:选中的那张必须仍在可用列表里,否则当作没有券 */
  const appliedCoupon = useMemo(() => {
    if (couponId <= 0) return null;
    const found = couponList.find((c) => c.receive_id === couponId);
    if (!found || found.unusableReason !== null) return null;
    /* 抵扣额以试算为准(多房间时 match-list 只带了一个房型,算出来的是单房型口径) */
    const discount =
      tripQuote && tripQuote.couponId === found.receive_id
        ? tripQuote.couponDiscount
        : (found.discount ?? 0);
    return { receiveId: found.receive_id, name: found.coupon_name, discount };
  }, [couponId, couponList, tripQuote]);

  const hasUsableCoupon = couponList.some((c) => c.unusableReason === null);
  const couponDiscount = appliedCoupon?.discount ?? 0;

  /**
   * 券对整车不适用(例如指定房型券,而车里还有别的房型)时,试算给 `couponError` 而不是报错:
   * 把券去掉并提示原因,同时置 `couponTouched`,免得「自动最优券」又把它套回来来回震荡。
   */
  useEffect(() => {
    if (couponId > 0 && tripQuote?.couponError) {
      setCouponTouched(true);
      setCouponId(0);
      showToast(tripQuote.couponError);
    }
    // 只在新试算结果到达时判断一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripQuote]);

  const tripTotal = stays.reduce((sum, stay) => sum + stay.total, 0);
  /**
   * 吸底栏与支付页汇总卡的金额:多住宿(演示)走 Trip 合计,其余用 `roomsTotal` 扣掉已应用的券。
   * `roomsTotal` 在多房间模式下是**整车**合计 —— 这里若还按单间算,余额校验会放过余额不足的账号,
   * 到 `trip/pay` 才被后端打回,用户看到的也会是比实扣少的数字。
   */
  /** 长住优惠(复核页价格明细一行);只有试算给得出,没试算(演示/未登录)时为 0 */
  const longstayDiscount = cartQuote?.longstayDiscount ?? 0;
  /**
   * 附加服务金额:试算给出的为准(已含在 payAmount 里);没有试算时按同公式预估。
   * 间数按当前住宿(车里这一家)的总间数,与后端按同物业同日期合并的口径一致。
   */
  const activeRoomCount = cartMode
    ? activeRooms.reduce((sum, room) => sum + room.quantity, 0)
    : current.rooms;
  const addonTotal =
    cartQuote?.addonAmount ??
    addonsEstimate(addonOptions, selectedAddons, guestCount, nightsBetween(current.checkIn, current.checkOut), activeRoomCount);
  const payableTotal = tripQuote
    ? tripQuote.payAmount
    : multi ? tripTotal : Math.max(0, roomsTotal - longstayDiscount - couponDiscount) + addonTotal;

  /**
   * 钱包部分抵扣(PRD 模块 25):开关开着时抵扣 min(余额, 酒店单笔限额, 应付),剩余 `remainingDue` 用其他渠道付。
   * 未登录(演示余额)同样按这个公式算,点支付时才跳登录。
   */
  const split = walletSplit(walletOn ? walletBalance : 0, walletCap, payableTotal, tripQuote?.items.map((line) => line.payAmount));
  const walletApplied = priceSnapshot ? priceSnapshot.walletApplied : split.wallet;
  const remainingDue = priceSnapshot
    ? Math.max(0, Math.round((priceSnapshot.payable - priceSnapshot.walletApplied) * 100) / 100)
    : split.due;
  /**
   * 钱包付清全额(开着钱包且余额与单笔限额都够)。多房间新稿(2659:13152)钱包在第 2 步:
   * 付清 → 第 2 步直接 Pay Now,流程只有两步;付不清(或关了钱包)才进第 3 步选补差额的渠道。
   * 建单后余额已扣、车已清空,改读快照里当时的判定,序列不在成功弹窗背后跳变。
   */
  const walletCovers = priceSnapshot
    ? priceSnapshot.walletCovers
    : walletOn && split.covers && (split.wallet > 0 || payableTotal <= 0);

  /** 步骤序列:调用方给了 `steps` 就用它;否则多住宿才插入 trip */
  const sequence = useMemo<BookingStepKey[]>(
    () =>
      steps ??
      (multi && enableMultiStay
        ? ['dates', 'guests', 'review', 'trip', 'payment']
        : /* 多房间新稿(2659:12508)四步收成三步:日期与住客信息合并为 details。
             建单后车已清空,靠金额快照认出这仍是多房间单,序列不跟着变回四步 */
          cartMode || priceSnapshot !== null
          ? walletCovers && !cartQuote?.payAtHotelAvailable
            ? ['details', 'review']
            : ['details', 'review', 'payment']
          : ['dates', 'guests', 'review', 'payment']),
    [steps, multi, enableMultiStay, cartMode, priceSnapshot, walletCovers, cartQuote?.payAtHotelAvailable],
  );
  /**
   * 初始步骤在 useState 里只能按默认序列给(`dates`),此时购物车模式还没算出来;
   * 序列变了而当前步骤不在其中时,落到新序列的第一步。
   */
  useEffect(() => {
    if (!sequence.includes(step)) setStep(sequence[0]);
  }, [sequence, step]);
  const index = Math.max(sequence.indexOf(step), 0);
  /** 序列最后一步就是付款步:常规是 payment,多房间钱包全额覆盖时是 review */
  const isPayStep = index === sequence.length - 1;

  const reviewStep = sequence.includes('review') ? 'review' : 'guests';
  const checkout = useCheckoutWindow({
    enabled: cartMode && !current.demo && isLogin,
    active: isPayStep && priceSnapshot === null,
    userId: profile?.id ?? 0,
    siteId: useSiteStore((s) => s.siteId),
    items: quoteItems, couponId: appliedCoupon?.receiveId ?? 0, payAtHotel: method === 'hotel',
    onExpired: () => {
      if (priceSnapshot !== null || (step !== 'payment' && !isPayStep)) return;
      setStep(reviewStep); setPriceChange(null);
      showToast(t('hotels.booking.payment.sessionExpired'));
      void refreshQuote().catch(() => undefined);
    },
  });
  useEffect(() => {
    if (checkout.window?.tripId) navigation.replace('TripDetail', { tripId: checkout.window.tripId });
  }, [checkout.window?.tripId, navigation]);

  /** 改一段住宿。金额一律由 `scaleStay` 按新的晚数 × 间数重算,不会停在进来时那一晚的价上 */
  const patchStay = (patch: Partial<BookingStay>) =>
    setStays((prev) => [scaleStay({ ...prev[0], ...patch }), ...prev.slice(1)]);

  const toggleAddon = (key: BookingAddonKey) =>
    patchStay({
      addons: current.addons.includes(key)
        ? current.addons.filter((k) => k !== key)
        : [...current.addons, key],
    });

  const addSecondStay = () => {
    /* 关怀模式整条路都不开 */
    if (!enableMultiStay) {
      comingSoon();
      return;
    }
    /**
     * 多酒店行程:这一家(车)连同入离日期转存为一段住宿,暂存已填的住客资料,回酒店搜索页挑下一家;
     * 挑完点 Continue 回到向导第 2 步,各段合成一次 `trip/create`。
     */
    if (cartMode) {
      stashStay(
        /* 下一家的初始表单:主要入住人沿用,特殊要求与附加服务清空(各家服务与价格不同) */
        { form, request: '', addons: [] },
        { checkIn: current.checkIn, checkOut: current.checkOut },
        /* 这一家第 1 步填的内容跟着这段住宿走,下单时用它 */
        { lead: { ...form }, request, addons: selectedAddons, guestCount },
      );
      navigation.navigate('Hotels');
      return;
    }
    if (!current.demo) {
      comingSoon();
      return;
    }
    if (multi) return;
    setStays((prev) => [...prev, makeStay(BOOKING_SECOND_STAY, 'stay2')]);
    setStep('trip');
    showToast(t('hotels.booking.trip.added'));
  };

  /** 第 2 步 Stay 卡片的删除:正在挑的那一家清空车,已加入的住宿从行程里移除 */
  const removeStay = (key: string) => {
    if (key === ACTIVE_STAY_KEY) clearCart();
    else removeTripStay(key);
  };

  const goBack = () => {
    if (index <= 0) {
      navigation.goBack();
      return;
    }
    setStep(sequence[index - 1]);
  };


  /**
   * 真实下单:`create` 建单 → `pay` 支付。
   *
   * 后端 `pay` 目前就是 mock(直接置为已支付并发核销码),所以「点击支付直接成功」
   * 不需要前端伪造,照常调即可 —— 接真实渠道时只换 `pay` 的实现,这里不用改。
   *
   * 联系人手机号后端必填,而向导第 2 步的手机按设计稿是选填,所以真实下单前补校验一次。
   * **不拿账号手机号兜底**:`/app/user/me` 与登录返回的 `mobile` 都经过 `MaskHelper` 脱敏
   * (形如 `09****1234`),提交上去就是一条联系不上的假号码。
   */
  /**
   * 金额确认(PRICE_CHANGED):后端按提交时的 expectedPayAmount 比对实际计价,不一致就不建单并返回
   * 最新明细。这里存下来弹「价格已变动」确认框,用户确认后按**服务端金额**重提;取消则留在当前步。
   */
  const [priceChange, setPriceChange] = useState<PriceChangeDetail | null>(null);

  /** 按某个应付金额(建单 / 价格变动后的服务端金额)重新分一次钱包与剩余 */
  const payPlan = (amount: number, lines?: number[]) =>
    walletSplit(walletOn ? walletBalance : 0, walletCap, amount, lines);

  /**
   * MMQR:单已建好 → 调 pay(payMethod=5)拿二维码 → reset 到扫码页(栈底垫「我的预订」,
   * 返回不会回到向导再建一单)。拿码失败(请求层已 Toast 原因)→ 进这张单的预订详情,
   * 在那里可以重新选 MMQR 或余额支付同一张单。
   */
  const startMmqr = async (target: { orderId: number; tripId?: number; orderNo: string; useWallet: boolean }) => {
    const base = { name: 'MainTabs' as const, params: { screen: 'MyPickTab' as const } };
    try {
      const res = await requestMmqr({ orderId: target.orderId, tripId: target.tripId, useWallet: target.useWallet });
      /* 钱包已扣了抵扣额(或此间够付全额、后端直接改走钱包付清),本地余额刷一次 */
      void refreshProfile().catch(() => undefined);
      if (isWalletPaid(res)) {
        /* 进成功结果页(那一页会按单号重读金额与核销码) */
        goResult('confirmed', { orderId: target.orderId, orderNo: target.orderNo, tripId: target.tripId });
        return;
      }
      navigation.reset({
        index: 1,
        routes: [
          base,
          {
            name: 'MmqrPay',
            params: mmqrRouteParams(res, {
              orderId: target.orderId || undefined,
              tripId: target.tripId,
              useWallet: target.useWallet,
              successRoute: successRoute === 'BookingSuccessLite' ? 'BookingSuccessLite' : 'BookingSuccess',
              result: {
                orderNo: target.orderNo,
                hotelName: current.demo ? undefined : hotelNameOf(current),
                address: current.address || undefined,
                checkIn: current.checkIn,
                checkOut: current.checkOut,
                adults: current.adults + current.childCount,
                rooms: roomCount,
              },
            }),
          },
        ],
      });
    } catch {
      if (!target.orderId) {
        navigation.reset({ index: 0, routes: [base] });
        return;
      }
      navigation.reset({
        index: 1,
        routes: [base, { name: 'BookingDetail', params: { orderId: target.orderId, tripId: target.tripId } }],
      });
    }
  };

  /**
   * @param confirmedAmount 用户在「价格已变动」框里确认过的新金额;首次提交不传,取页面显示的 `payableTotal`。
   *   无论哪种,提交的都是**用户看到并同意的那个数**,后端不一致就再拦一次。
   */
  const submit = async (confirmedAmount?: number) => {
    if (cartMode && !checkout.ready && !checkout.error) {
      showToast(t('hotels.booking.payment.sessionLoading'));
      return;
    }
    /* 多房间模式下房型来自购物车,路由不一定带 roomTypeId,所以只在单房型链路上拦 */
    if (!cartMode && (!current.propertyId || !current.roomTypeId)) {
      comingSoon();
      return;
    }
    const contactName = `${form.firstName.trim()} ${form.lastName.trim()}`.trim();
    /* 用户可能按占位符「9 123 4567」带空格输入,入库前去掉 */
    const contactPhone = form.phone.replace(/[\s-]/g, '');
    if (!contactPhone) {
      showToast(t('hotels.booking.guests.phoneRequired'));
      return;
    }
    setSubmitting(true);
    /* 上一次失败的原因不能留到这一次(本来一直没清,失败弹窗会显示过期信息) */
    setFailReason('');
    const expectedPayAmount = Math.round((confirmedAmount ?? payableTotal) * 100) / 100;
    try {
      let checkoutWindow = checkout.window;
      if (cartMode && !checkout.ready) {
        checkoutWindow = await checkout.begin(false, showToast);
        if (!checkoutWindow || checkoutWindow.expired || checkoutWindow.tripId) return;
      }
      setBalanceAtSubmit(walletBalance);
      /**
       * 多房间预订走 Trip:购物车里有房型(且拿得到真实房型 id)时,
       * 整车一次 `trip/create` + `trip/pay`(券只消耗一次、各预订各自出核销码)。
       * 车是空的(单房型旧链路 / 演示模式)仍走 `order/create` + `order/pay`。
       *
       * ⚠️ **建单与支付必须分两段 catch**(2026-09-22 修的缺陷):
       * 以前两者包在同一个 try 里,建单成功、支付失败时 `orderId` 根本没被记下来,
       * 那张 `order_status=0` 的待支付单在 App 里再也走不到,用户只能重新建一单。
       * 现在:建单失败 → 留在第 4 步弹窗(无单可重付,重建是对的);
       *      支付失败 → 带着单号进结果页的失败态,在那里对**同一张单**重新发起支付。
       */
      const tripItems = stayLines.flatMap((line) => {
        const name = `${line.lead.firstName.trim()} ${line.lead.lastName.trim()}`.trim() || contactName;
        const phone = line.lead.phone.replace(/[\s-]/g, '') || contactPhone;
        return line.items.map((item) => ({
          ...item,
          contactName: name,
          contactPhone: phone,
          remark: line.request.trim() || undefined,
        }));
      });

      if (tripItems.length > 0) {
        const trip = await apiTripCreate({
          items: tripItems,
          checkoutKey: checkoutWindow?.checkoutKey,
          checkoutRevision: checkoutWindow?.revision,
          couponId: appliedCoupon?.receiveId,
          expectedPayAmount,
          payAtHotel: method === 'hotel' ? 1 : 0,
        });
        void checkout.complete();
        /* 单已落库:先冻结页面金额,再把房型转存为快照并清空购物车,免得留在车里诱发重复下单 */
        /* 钱包怎么分以服务端建单金额为准(与页面显示的应付一致,价格变动已在建单时拦过) */
        const tripSplit = payPlan(trip.payAmount, trip.bookings.map((booking) => booking.payAmount));
        setPriceSnapshot({
          payable: trip.payAmount,
          roomTotal: reviewRoomTotal,
          longstay: longstayDiscount,
          walletCovers,
          walletApplied: tripSplit.wallet,
          stays: hotelStays,
          stayPrices,
        });
        checkoutCart();
        const first = trip.bookings[0];
        if (!tripSplit.covers) {
          /* 钱包付不清 / 关了钱包:MMQR 付剩余或整单(开着钱包带 useWallet=1,后端先扣抵扣额,码只收剩余) */
          await startMmqr({
            orderId: first?.orderId ?? 0,
            tripId: trip.tripId,
            orderNo: trip.tripNo,
            useWallet: walletOn,
          });
          return;
        }
        try {
          /** 钱包付清全额 → 3(后端真扣 `user_info.balance`,整单扣一次) */
          const paidTrip = await apiTripPay({ tripId: trip.tripId, payMethod: PAY_METHOD.BALANCE });
          void refreshProfile().catch(() => undefined);
          setPaid({
            orderId: first?.orderId ?? 0,
            orderNo: trip.tripNo,
            payAmount: trip.payAmount,
            verifyCode: paidTrip.codes?.[0]?.verifyCode ?? '',
            tripId: trip.tripId,
          });
          setPayResult('success');
        } catch (e) {
          /* 单已经建好了 —— 去结果页的失败态,在那里重付这张 Trip,不再建新单 */
          goResult('failed', {
            orderId: first?.orderId ?? 0,
            orderNo: trip.tripNo,
            tripId: trip.tripId,
            failReason: e instanceof Error ? e.message : '',
          });
        }
        return;
      }

      const order = await createOrder({
        propertyId: current.propertyId,
        roomTypeId: current.roomTypeId,
        quantity: current.rooms,
        useDate: current.checkIn,
        endDate: current.checkOut,
        contactName,
        isCitizen,
        contactPhone,
        remark: request.trim() || undefined,
        /* 复核页应用的券。后端 create 会用同一张券再算一次并以它为准,
           所以这里提交的是领券记录 id,不是前端算好的金额 */
        couponId: appliedCoupon?.receiveId,
        expectedPayAmount,
        payAtHotel: method === 'hotel' ? 1 : 0,
        ...(selectedAddons.length > 0 ? { addons: selectedAddons, guestCount } : {}),
        travelers: [
          {
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            phone: form.phone.trim() || undefined,
            email: form.email.trim() || undefined,
          },
        ],
      });
      /* 单房型链路车本就是空的;仍要走一次,把上一单的快照清掉,成功页不会串到上次的房型 */
      checkoutCart();
      if (!payPlan(order.priceDetail.payAmount).covers) {
        /* 钱包付不清 / 关了钱包:MMQR 付剩余或整单 */
        await startMmqr({ orderId: order.orderId, orderNo: order.orderNo, useWallet: walletOn });
        return;
      }
      try {
        /* 钱包付清全额(payOrder 默认 PAY_METHOD.BALANCE):后端真扣 user_info.balance 并落流水 */
        const paidResult = await payOrder(order.orderId);
        /* 余额变了,把本地资料刷一次,钱包卡与「我的」页不至于还显示扣款前的数 */
        void refreshProfile().catch(() => undefined);
        setPaid({
          orderId: order.orderId,
          orderNo: order.orderNo,
          payAmount: order.priceDetail.payAmount,
          verifyCode: paidResult.verifyCode,
          tripId: 0,
        });
        setPayResult('success');
      } catch (e) {
        /* 单已经建好了 —— 去结果页的失败态重付这张单,不再建新单 */
        goResult('failed', {
          orderId: order.orderId,
          orderNo: order.orderNo,
          failReason: e instanceof Error ? e.message : '',
        });
      }
    } catch (e) {
      /**
       * 走到这里只剩**建单**失败(库存不足 / 日期不可售 / 券失效等,后端给中文原因)。
       * 此时数据库里没有任何单,没得读也没得重付 —— 留在第 4 步弹稿面那个失败弹窗,
       * 用户改完(换券 / 改日期 / 减房)再点 Pay Now,这种情况下重新建单才是对的。
       */
      /* 价格变了:没建单,弹确认框而不是失败弹窗 */
      if (e instanceof ApiError && (e.data as { checkoutExpired?: boolean } | undefined)?.checkoutExpired) {
        setStep(reviewStep); setPayResult(null); setBalanceAtSubmit(null);
        showToast(t('hotels.booking.payment.sessionExpired'));
        void checkout.begin(); void refreshQuote().catch(() => undefined);
        return;
      }
      if (e instanceof ApiError && e.code === API_CODE.PRICE_CHANGED && e.data) {
        setBalanceAtSubmit(null);
        setPriceChange(e.data as PriceChangeDetail);
        return;
      }
      setFailReason(e instanceof Error ? e.message : '');
      setBalanceAtSubmit(null);
      setPayResult('error');
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * 「价格已变动」确认:按服务端最新金额重提。新金额钱包付不清、又没选补差额的渠道时先拦下,
   * 免得建出一张付不了的单。
   */
  const confirmPriceChange = () => {
    if (!priceChange) return;
    const next = priceChange.payAmount;
    setPriceChange(null);
    if (!payPlan(next, tripQuote?.items.map((line) => line.payAmount)).covers && !(method === 'mmqr' && mmqrEnabled)) {
      showToast(t('hotels.booking.payment.remainingMethodRequired'));
      return;
    }
    void submit(next);
  };
  const cancelPriceChange = () => setPriceChange(null);

  const goNext = () => {
    if (submitting || loadingGoods || checkout.loading) return;
    if (cartMode && checkout.expired && (step === 'review' || step === 'payment')) {
      void checkout.begin(true).then(async (result) => {
        if (!result || result.expired) return;
        await refreshQuote().catch(() => undefined);
        if (!isPayStep) setStep('payment');
      });
      return;
    }
    /**
     * 日历是「点一下起头、再点一下收尾」,中间那一下之后 `checkOut` 是空的。
     * 这个半选状态会一直留在页面上,必须拦 —— 否则真实模式会带着空的 `endDate` 去下单,
     * 被后端以「入住/离店日期不正确」打回。
     *
     * **无条件判**(不再限定 `step === 'dates'`):关怀模式新稿没有 dates 这一步,
     * 限定步骤的话这条护栏会整个失效。完整模式第一步就是 dates,后面几步 `checkOut` 必非空,
     * 所以放开步骤限制对它没有实际影响。
     */
    if (!current.checkOut) {
      showToast(t('hotels.booking.dates.checkOutRequired'));
      return;
    }
    /**
     * 旅客信息:名、姓、手机、邮箱在表单上都标了 *,这里逐项拦(QA CA_TC_084 —— 原先只要名/姓填一个、
     * 且只在真实模式查手机是否为空,不填手机和邮箱也能继续)。手机与注册页同一套宽校验
     * (多国号码),邮箱在关怀模式是选填,填了才校验格式。
     */
    if (step === 'guests' || step === 'details') {
      if (!form.firstName.trim() || (!form.noLastName && !form.lastName.trim())) {
        showToast(t('hotels.booking.guests.nameRequired'));
        return;
      }
      if (!form.phone.trim()) {
        showToast(t('hotels.booking.guests.phoneRequired'));
        return;
      }
      if (!isContactMobile(form.phone)) {
        showToast(t('hotels.booking.guests.phoneInvalid'));
        return;
      }
      if (!emailOptional && !form.email.trim()) {
        showToast(t('hotels.booking.guests.emailRequired'));
        return;
      }
      if (form.email.trim() && !isEmail(form.email)) {
        showToast(t('hotels.booking.guests.emailInvalid'));
        return;
      }
    }
    /**
     * 复核步不再有「同意条款」勾选框(新稿 2659:13281 把它改成了 Continue 下方的一行说明文字,
     * 继续即视为同意),所以这里不再拦截。`agreed` 仍保留导出给关怀模式等旧调用方。
     */
    if (isPayStep) {
      if (method === 'hotel' && (!tripQuote || !tripQuote.payAtHotelAvailable)) {
        showToast(t('hotels.booking.payment.hotelUnavailable'));
        return;
      }
      /* 钱包付清全额时不需要再选渠道;付不清(或关了钱包)必须选一个补差额 / 整单的渠道 */
      if (!walletCovers && !method) {
        showToast(
          walletApplied > 0
            ? t('hotels.booking.payment.remainingMethodRequired')
            : t('hotels.booking.payment.methodRequired'),
        );
        return;
      }
      if (current.demo) {
        /* 演示模式:不发请求,直接给设计稿的成功浮层,关闭后进成功页 */
        setPayResult('success');
        return;
      }
      if (!isLogin) {
        /* 关怀模式新稿先弹「Account Login Required」确认;完整模式保持直接跳 */
        if (confirmLogin) setLoginPrompt(true);
        else navigation.navigate('Login');
        return;
      }
      /* 钱包付不清时只有(站点已开通的)MMQR 能补;其余渠道后端仍是 mock,不能放行建单 */
      if (!walletCovers && (!mmqrEnabled || (method !== 'mmqr' && method !== 'hotel'))) {
        comingSoon();
        return;
      }
      void submit();
      return;
    }
    // Lite 没有独立复核页。超时后回到住客确认页，用户再次继续时才重新核价。
    if (cartMode && checkout.expired && step === 'guests' && reviewStep === 'guests') {
      void checkout.begin(true, showToast).then(async result => {
        if (!result || result.expired || result.tripId) return;
        await refreshQuote().catch(() => undefined);
        setStep('payment');
      });
      return;
    }
    setStep(sequence[index + 1]);
  };

  /** 真实商品用接口给的名称,演示数据走 i18n 键 */
  const hotelNameOf = (stay: BookingStay) =>
    stay.hotelName ?? t(`hotels.results.demo.${stay.hotelKey}.name`);
  const roomNameOf = (stay: BookingStay) =>
    stay.roomName || t(`hotels.detail.rooms.names.${stay.roomKey}`);

  /**
   * 多酒店一段住宿的卡片文案(第 2 步 Stay 卡片 / 第 3 步首卡):日期行与「间数 × 房型, 人数」行,
   * 口径与 `summaryFor` 相同,只是数据来自这段住宿自己的日期与房型。
   */
  const stayCardFor = (stay: TripStay) => {
    const rooms = stay.items.reduce((sum, room) => sum + room.quantity, 0);
    const guests = stay.guestCount ?? current.adults + current.childCount;
    return {
      dateLabel: t('hotels.booking.payment.summaryRange', {
        checkIn: formatDayMonth(stay.checkIn, i18n.language),
        checkOut: formatDayMonth(stay.checkOut, i18n.language),
        nights: nightsLabel(t, nightsBetween(stay.checkIn, stay.checkOut)),
      }),
      roomLabel:
        stay.items.length > 1
          ? t('hotels.booking.payment.roomLineMulti', {
              rooms,
              list: stay.items
                .map((room) => t('hotels.booking.payment.roomItem', { room: room.name, count: room.quantity }))
                .join(t('hotels.booking.payment.roomListSep')),
              guests,
            })
          : t('hotels.booking.payment.roomLine', {
              rooms,
              room: stay.items[0]?.name ?? '',
              guests,
            }),
    };
  };

  /** 支付页 / Trip 页的汇总卡文案 */
  const summaryFor = (stay: BookingStay) => ({
    dateLabel: t('hotels.booking.payment.summaryRange', {
      checkIn: formatDayMonth(stay.checkIn, i18n.language),
      checkOut: formatDayMonth(stay.checkOut, i18n.language),
      nights: nightsLabel(t, nightsBetween(stay.checkIn, stay.checkOut)),
    }),
    /**
     * 多房间:间数是整车总间数;车里不止一种房型时逐个列出「房型 ×间数」,
     * 不能只写路由带进来的那一种(之前「3 间 标准间」实际是标准间 1 + 豪华客房 2)。
     */
    roomLabel:
      cartMode && tripRooms.length > 1
        ? t('hotels.booking.payment.roomLineMulti', {
            rooms: roomCount,
            list: tripRooms
              .map((room) => t('hotels.booking.payment.roomItem', { room: room.name, count: room.quantity }))
              .join(t('hotels.booking.payment.roomListSep')),
            guests: stay.adults + stay.childCount,
          })
        : t('hotels.booking.payment.roomLine', {
            rooms: cartMode ? roomCount : stay.rooms,
            room: cartMode ? (tripRooms[0]?.name ?? roomNameOf(stay)) : roomNameOf(stay),
            guests: stay.adults + stay.childCount,
          }),
    pointsLabel: t('hotels.booking.review.earnPoints', {
      points: stay.points.toLocaleString(i18n.language),
    }),
  });

  const primaryLabel = (() => {
    if (isPayStep && submitting) return t('common.loading');
    /**
     * 复核步一律叫 Continue(稿面 `718:3351` 就是 Continue + 右箭头)——
     * 以前多住宿态叫「Add To Trip」,但那一步并不真的把住宿加进 Trip,只是往下走一步,
     * 名字反而让人以为点了会新增一段住宿。
     */
    if (step === 'trip') return t('hotels.booking.checkOut');
    /* 支付步是流程终点,稿面 `718:3366` 写的是 Pay Now,不是 Continue */
    if (isPayStep) return t('hotels.booking.payNow');
    return t('hotels.booking.continue');
  })();

  /**
   * 支付成功浮层关闭后进成功页。两个模式各有一页、参数同形 ——
   * 这里按目标路由分开写,不给 `navigation.replace` 传联合类型的路由名(TS 展不开对应的参数)。
   */
  /**
   * 进预订结果页。`status` 决定那一屏是成功态还是**支付失败态**。
   *
   * **用 `reset` 不用 `replace`**:向导第 4 步不该留在历史里 ——
   * 支付失败页返回若能回到第 4 步,用户再点一次 Pay Now 就又建一单,
   * 正是本次要修的缺陷(与之前「成功页 ⇄ 订单详情」死循环同一类问题)。
   * 栈底垫「我的预订」Tab,结果页返回落到预订列表,那张待支付单在列表里点得到。
   */
  const goResult = (
    status: 'confirmed' | 'failed',
    over?: { orderId?: number; orderNo?: string; tripId?: number; failReason?: string },
  ) => {
    const payload = {
      orderId: over?.orderId ?? paid?.orderId,
      orderNo: over?.orderNo ?? paid?.orderNo,
      tripId: over?.tripId ?? paid?.tripId,
      verifyCode: paid?.verifyCode,
      hotelName: current.demo ? undefined : hotelNameOf(current),
      address: current.address || undefined,
      checkIn: current.checkIn,
      checkOut: current.checkOut,
      adults: current.adults + current.childCount,
      rooms: roomCount,
      paidTotal: paid?.payAmount,
      status,
      failReason: over?.failReason,
    };
    const route = successRoute === 'BookingSuccessLite' ? 'BookingSuccessLite' : 'BookingSuccess';
    navigation.reset({
      index: 1,
      routes: [
        { name: 'MainTabs', params: { screen: 'MyPickTab' } },
        { name: route, params: payload },
      ],
    });
  };

  const goSuccess = () => goResult('confirmed');

  return {
    checkoutTime: checkout.time,
    checkoutCountdown: cartMode && checkout.window && !checkout.window.tripId && !checkout.error
      ? checkout.time : null,
    payAtHotel,
    payAtHotelAvailable: Boolean(cartQuote?.payAtHotelAvailable),
    hotelBalance: tripQuote?.hotelBalance ?? 0,
    addonOptions,
    addonTotal,
    /* 环境 */
    t,
    i18n,
    currency,
    isLogin,
    navigation,
    comingSoon,

    /* 步骤 */
    step,
    sequence,
    index,
    isPayStep,
    walletCovers,
    /* 多酒店行程:各段住宿与小计(建单后读快照) */
    hotelStays: priceSnapshot?.stays ?? hotelStays,
    stayPrices: priceSnapshot?.stayPrices ?? stayPrices,
    hasStayQuote: Boolean(cartQuote || priceSnapshot),
    removeStay,
    stayCardFor,
    primaryLabel,

    /* 住宿与表单 */
    stays,
    current,
    multi,
    loadingGoods,
    refundRules,
    bookingRoom,
    /* 多房间(购物车)模式:页面据此把房费与间数换成整车口径 */
    cartMode,
    tripRooms,
    roomsTotal,
    roomCount,
    activeRoomCount,
    request,
    setRequest,
    agreed,
    setAgreed,
    form,
    setForm,
    patchStay,
    toggleAddon,
    addSecondStay,

    /* 支付 */
    method,
    setMethod,
    selectMethod,
    mmqrEnabled,
    walletEnabled,
    /* 钱包部分抵扣:开关、单笔限额、抵扣额与剩余应付 */
    walletOn,
    setWalletOn,
    walletCap,
    walletApplied,
    remainingDue,
    expanded,
    setExpanded,
    walletBalance,
    /* 多房间建单后车已清空,页面金额改读建单那一刻的快照 */
    payableTotal: priceSnapshot?.payable ?? payableTotal,
    longstayDiscount: priceSnapshot ? priceSnapshot.longstay : longstayDiscount,
    reviewRoomTotal: priceSnapshot ? priceSnapshot.roomTotal : reviewRoomTotal,
    priceChange,
    confirmPriceChange,
    cancelPriceChange,
    tripTotal,
    submitting,
    payResult,
    setPayResult,
    failReason,
    goSuccess,
    loginPrompt,
    setLoginPrompt,

    /* 优惠券 */
    couponEnabled,
    couponList,
    couponId,
    couponLoading,
    couponOpen,
    setCouponOpen,
    setCouponId,
    setCouponTouched,
    bestCoupon,
    appliedCoupon,
    hasUsableCoupon,
    couponDiscount,

    /* 文案助手 */
    hotelNameOf,
    roomNameOf,
    summaryFor,

    /* 动作 */
    goBack,
    goNext,
  };
}

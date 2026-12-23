/**
 * 酒店详情页 · 六个页签(Figma M-Trip / `Hotel Details` 759:9776)
 *
 * 设计稿是六张独立的稿,共用同一套壳(图库 / 顶部栏 / 标题卡 / 二级导航 / 底部价格栏),
 * 只有 Main 里的内容列不同 —— 这里做成**一个页面 + 六个页签内容组件**:
 *   Overview   94:438   → components/hotel/HotelOverviewTab
 *   Rooms      222:1428 → components/hotel/HotelRoomsTab
 *   Amenities  222:2539 → components/hotel/HotelAmenitiesTab
 *   Nearby     222:2758 → components/hotel/HotelNearbyTab(设计稿名 Hotel Details Location)
 *   Reviews    222:2978 → components/hotel/HotelReviewsTab(薄容器,内容为共享的
 *              components/hotel/HotelReviewDashboard;与评价整页 1133:2998 共用同一份总览)
 *   Policies   222:3189 → components/hotel/HotelPoliciesTab
 *
 * 有真实商品 id 时接 `/goods/detail` 渲染酒店与房型;无 id 时仍回落到设计稿演示数据。
 *
 * 页面壳的实现要点:
 *   状态栏黑条(760:10037)不随内容滚动;二级导航吸顶用 `ScrollView` 的 `stickyHeaderIndices`,
 *   因此它必须是 ScrollView 的直接子节点 —— 设计稿 Main 的 24 间距改由各块自己的 paddingTop 承担。
 *   **Rooms 页签的底栏是购物车栏**(新稿 222:1428 / 2659:11490):其余页签仍是「起价 + Choose my room」,
 *   Rooms 页签则在选中任一房型后换成「合计 + 购物车角标 + Continue」;一间没选时不显示底栏。
 *
 * 设计稿有、当前没有对应实现的交互一律走 comingSoon:See Map / Get Directions / 提醒 / 分享 /
 * 客服 / 房型卡的收藏 / 面积单位切换。
 * (「Choose my room」已改为切到 Rooms 页签,房型卡改为 Choose 加购、由底栏 Continue 进订房流程 1675:5776,
 *  Reviews 页签的「Read All Reviews」已接上评价整页 1133:2998)
 * 设计稿里另有几张二级页(Rooms Details 281:1041、Map Location 864:1775、
 * Property Preview / VR View / 3d View)不属于页签,本次未实现。
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ImageSourcePropType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import HotelReferralActions from '@/components/hotel/HotelReferralActions';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { fetchHotelDetail } from '@/api/goods';
import { TEMP_HOTEL_GALLERY } from '@/assets/tempImages';
import { ErrorView, LoadingView } from '@/components/common/StateViews';
import HomeIcon, { type HomeIconName } from '@/components/home/HomeIcon';
import PublishedHotelInfo from '@/components/hotel/PublishedHotelInfo';
import HotelAmenitiesTab from '@/components/hotel/HotelAmenitiesTab';
import LongStayPrice from '@/components/hotel/LongStayPrice';
import SaveHotelButton from '@/components/hotel/SaveHotelButton';
import HotelDetailTabs from '@/components/hotel/HotelDetailTabs';
import HotelGallery from '@/components/hotel/HotelGallery';
import HotelNearbyTab from '@/components/hotel/HotelNearbyTab';
import HotelOverviewTab from '@/components/hotel/HotelOverviewTab';
import PayAtHotelNotice from '@/components/hotel/PayAtHotelNotice';
import HotelPoliciesTab from '@/components/hotel/HotelPoliciesTab';
import HotelReviewsTab from '@/components/hotel/HotelReviewsTab';
import HotelRoomsTab from '@/components/hotel/HotelRoomsTab';
import { PAGE_PADDING, SECTION_GAP, colors, radius, shadows } from '@/config/theme';
import { fonts } from '@/config/typography';
import type { RootStackParamList } from '@/navigation/types';
import { DETAIL_DEMO, DETAIL_REVIEW_SUMMARY, DETAIL_TABS, type DetailTabKey } from '@/screens/hotel/detailDemo';
import { useCommonStore } from '@/store/commonStore';
import { cartTripItems, useTripQuote } from '@/screens/hotel/useTripQuote';
import { nightsBetween, useRoomCartStore } from '@/store/roomCartStore';
import { startingCurrency, useRoomCurrencyCheck } from '@/components/hotel/hotelPricing';
import { useSiteStore } from '@/store/siteStore';
import { useUserStore } from '@/store/userStore';
import type { GoodsDetail, GoodsSku } from '@/types/models';
import { formatMoney } from '@/utils/format';
import { resolveMediaUri } from '@/utils/media';
import { recordRecentHotel } from '@/utils/recentHotels';

/** 设计稿图库 402x300 */
const GALLERY_HEIGHT = 300;
/** 底部价格栏:pt17 + 内容 55(12/16 + 16/24 + 10/15)+ pb16 */
const BOTTOM_BAR_HEIGHT = 88;

export default function HotelDetailScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'HotelDetail'>>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const checkCurrency = useRoomCurrencyCheck();
  const currency = useSiteStore((s) => s.currency);
  const showToast = useCommonStore((s) => s.showToast);

  /* 默认落在第一个页签「房型」 */
  const [tab, setTab] = useState<DetailTabKey>('rooms');
  /**
   * 房型购物车(新稿 222:1428 / Room Cart 2659:11842)。
   * 放在 `roomCartStore` 而不是本页 state —— 购物车页要读同一份,两份状态必然对不上。
   */
  const cartItems = useRoomCartStore((s) => s.items);
  const isLogin = useUserStore((s) => s.isLogin);
  const cartToggle = useRoomCartStore((s) => s.toggle);
  /** 房型卡加减器:0 会被 store 当作移出(与购物车页同一个 action,行为不会走偏) */
  const cartSetQuantity = useRoomCartStore((s) => s.setQuantity);
  const setCartContext = useRoomCartStore((s) => s.setContext);
  const propertyId = route.params?.propertyId;
  const [detail, setDetail] = useState<GoodsDetail | null>(null);
  const [loading, setLoading] = useState(Boolean(propertyId));
  const [error, setError] = useState('');

  const detailCheckIn = route.params?.checkIn;
  const { citizen, rooms, adults, children } = route.params ?? {};
  const detailCheckOut = route.params?.checkOut;
  const loadDetail = useCallback(async () => {
    if (!propertyId) return;
    setLoading(true);
    try {
      /* 带上日期:房型下发 available,加减器据此封顶(QA CA_TC_067) */
      setDetail(await fetchHotelDetail(propertyId, { checkIn: detailCheckIn, checkOut: detailCheckOut,
        citizen: citizen ? 1 : undefined, rooms, adults, children }));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setLoading(false);
    }
  }, [propertyId, detailCheckIn, detailCheckOut, citizen, rooms, adults, children]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  /* 最近浏览(平台客服聊天里快速参考) */
  useEffect(() => {
    if (!propertyId || !detail?.goods_name) return;
    void recordRecentHotel({ propertyId, name: detail.goods_name, image: detail.cover_image || detail.images?.[0] || '', address: detail.address || '' });
  }, [propertyId, detail?.goods_name, detail?.cover_image, detail?.images, detail?.address]);

  /**
   * 评价整页底栏的「Choose my room」会带 `tab: 'rooms'` 回跳本页。
   * 本页在栈里是**已挂载**的,`navigate` 只改 params 不重挂 —— 只在 useState 初值里读一次
   * `route.params.tab` 会让这次回跳看起来没生效,所以跟着 params 同步。
   */
  useEffect(() => {
    const next = route.params?.tab;
    if (next) setTab(next);
  }, [route.params?.tab]);

  /**
   * 同步购物车上下文:换了酒店 `setContext` 会清空车(跨物业没法下一单),
   * 同一家则保留已选。购物车页的酒店名与日期也从这里来。
   */
  useEffect(() => {
    setCartContext({
      propertyId,
      hotelName: detail?.goods_name ?? '',
      checkIn: route.params?.checkIn,
      checkOut: route.params?.checkOut,
      citizen,
    });
  }, [propertyId, detail?.goods_name, route.params?.checkIn, route.params?.checkOut, citizen, setCartContext]);

  const comingSoon = () => showToast(t('home.comingSoon'));
  /**
   * 选房一律进设计稿那套 4 步订房向导(Figma section 1675:5776)。
   * 曾被改成「有真实 sku 时跳旧的通用 `OrderConfirm`」,那是门票时代的下单页,
   * 没有房型/加购/多住宿概念,与设计稿的流程对不上,已恢复。
   * 有真实商品与房型时一并带过去,向导据此进入「真实模式」并真的下单。
   */
  const selectRoom = (roomKey: string, sku?: GoodsSku) =>
    navigation.navigate('HotelBooking', {
      roomKey,
      /* 搜索页选好的日期原样透传,向导不再自己挑默认日期 */
      checkIn: route.params?.checkIn,
      checkOut: route.params?.checkOut,
      propertyId: sku && detail ? detail.id : undefined,
      roomTypeId: sku?.id,
    });

  /**
   * Choose:把房型加进车并置 1 间(只在间数为 0 时出现,所以 `toggle` 在这里等同于「加入」)。
   * 一并把卡片上要复用的封面与属性带进车里 —— 购物车页不再重新请求详情。
   */
  const chooseRoom = (
    roomKey: string,
    price: number,
    sku?: GoodsSku,
    extra?: { name: string; cover?: ImageSourcePropType; attrs: { key: string; icon: HomeIconName; label: string }[] },
  ) => {
    if (!checkCurrency(sku)) return;
    cartToggle({
      roomKey,
      name: extra?.name ?? roomKey,
      price,
      cover: extra?.cover,
      attrs: extra?.attrs ?? [],
      sku,
    });
  };

  const pickedKeys = cartItems.map((item) => item.roomKey);
  /** 房型卡的加减器要按 roomKey 取间数;未选的不在表里(卡片按 0 处理,显示 Choose) */
  const cartQuantities = Object.fromEntries(
    cartItems.map((item) => [item.roomKey, item.quantity]),
  );
  /** 角标与购物车页「Selected Rooms (n)」同口径:总间数(不是房型数) */
  const cartRoomCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  /**
   * 底栏合计与购物车页同口径:已登录、日期选全、车里都是真实房型时取 `trip/quote` 试算
   * (日历价 − 长住优惠,不含券 —— 券在结账第 4 步才选),否则退回 Σ 单价 × 间数 × 晚数 的预估。
   */
  const cartNights = nightsBetween(route.params?.checkIn, route.params?.checkOut);
  const cartEstimate = cartItems.reduce(
    (sum, item) => sum + item.price * item.quantity * cartNights,
    0,
  );
  const cartCheckIn = route.params?.checkIn;
  const cartCheckOut = route.params?.checkOut;
  const cartAllReal = cartItems.length > 0 && cartItems.every((item) => item.sku);
  const cartQuoteItems = useMemo(
    () =>
      cartAllReal && propertyId && cartCheckIn && cartCheckOut
        ? cartTripItems(propertyId, cartItems, cartCheckIn, cartCheckOut, citizen)
        : [],
    [cartAllReal, propertyId, cartItems, cartCheckIn, cartCheckOut, citizen],
  );
  const { quote: cartQuote } = useTripQuote(cartQuoteItems, 0, isLogin && cartQuoteItems.length > 0);
  const cartTotal = cartQuote?.payAmount ?? cartEstimate;

  /**
   * Continue:整车进订房向导(与购物车页 Check Out 同一入口)。
   * 多选走 `trip/create`(1~10 个预订一次下单、券只消耗一次),所以这里不再只带第一个房型 ——
   * 传给向导的 `propertyId` / `roomTypeId` 只是让它进「真实模式」拉商品详情,
   * 真正下单的房型与间数由向导读同一份购物车决定。
   */
  const continueBooking = () => {
    const real = cartItems.find((item) => item.sku);
    const first = cartItems[0];
    if (!first) return;
    selectRoom(first.roomKey, real?.sku);
  };

  if (loading) return <LoadingView />;
  if (error) {
    return (
      <View style={styles.root}>
        <ErrorView message={error} onRetry={() => void loadDetail()} />
        {propertyId && route.params?.invitationCode ? (
          <View style={styles.titleWrap}>
            <HotelReferralActions propertyId={propertyId} invitationCode={route.params.invitationCode} />
          </View>
        ) : null}
      </View>
    );
  }

  /** Rooms 页签显示购物车栏(选中任一房型才出现),其余页签仍是起价栏 */
  const showCartBar = tab === 'rooms' && pickedKeys.length > 0;
  const showBottomBar = tab !== 'rooms';
  const bottomInset =
    showBottomBar || showCartBar ? BOTTOM_BAR_HEIGHT + insets.bottom : insets.bottom;
  /**
   * 顶部图库:只收**可用**的图片地址(`resolveMediaUri` 会把相对路径补全、把脏值判掉 ——
   * 实际遇到过后台把 `cover_image` 填成 `'111'`,非空却加载不出来,只按「非空」判断会留白块)。
   * 一张可用的都没有时整套回落到设计稿临时图,不显示空白。
   */
  const remoteGallery = detail
    ? [detail.cover_image, ...detail.images]
        .map((uri) => resolveMediaUri(uri))
        .filter((uri): uri is string => uri !== null)
        .map((uri) => ({ uri }) as ImageSourcePropType)
    : [];
  const gallery = remoteGallery.length > 0 ? remoteGallery : TEMP_HOTEL_GALLERY;
  const title = detail?.goods_name ?? t('hotels.results.demo.heritageBagan.name');
  const address = detail?.address ?? t('hotels.results.demo.heritageBagan.address');
  const priceFrom = (citizen ? detail?.minPriceCitizen : undefined) ?? detail?.minPrice ?? DETAIL_DEMO.priceFrom;

  /**
   * 评价总览的分数与条数:有真实详情就用 `reviewSummary`(`rating` 是 1-5,×2 换算成设计稿的
   * 10 分制,与搜索结果页同口径);演示酒店(无 propertyId,detail 为 null)回落到设计稿数值 ——
   * 与本页其余部分的兜底口径一致(图库 / 起价 / 房型都这么做)。
   */
  const reviewRating = detail?.reviewSummary?.rating;
  const reviewCount = detail?.reviewSummary?.count;
  const reviewScore =
    typeof reviewRating === 'number' && Number.isFinite(reviewRating)
      ? reviewRating * 2
      : DETAIL_REVIEW_SUMMARY.score;
  const reviewTotal = typeof reviewCount === 'number' ? reviewCount : DETAIL_REVIEW_SUMMARY.total;

  const renderTab = () => {
    if (detail && tab === 'overview') {
      return <PublishedHotelInfo detail={detail} section={tab} />;
    }
    switch (tab) {
      case 'rooms':
        return (
          <HotelRoomsTab
            onComingSoon={comingSoon}
            onChooseRoom={chooseRoom}
            onChangeQuantity={cartSetQuantity}
            quantities={cartQuantities}
            rooms={detail?.skus}
            amenities={detail?.amenities}
            onSeeDetails={
              detail
                ? (room) =>
                    navigation.navigate('RoomDetail', {
                      goodsId: detail.id,
                      skuId: room.id,
                      citizen,
                      checkIn: route.params?.checkIn,
                      checkOut: route.params?.checkOut,
                    })
                : undefined
            }
          />
        );
      case 'amenities':
        return <HotelAmenitiesTab detail={detail ?? undefined} tiers={detail?.longStayTiers} activeRate={detail?.longStay?.rate} />;
      case 'nearby':
        return <HotelNearbyTab detail={detail ?? undefined} onComingSoon={comingSoon} />;
      case 'reviews':
        return (
          <HotelReviewsTab
            score={reviewScore}
            total={reviewTotal}
            dimensions={detail ? (detail.reviewSummary?.dimensions ?? {}) : undefined}
            propertyId={propertyId}
            checkIn={route.params?.checkIn}
            checkOut={route.params?.checkOut}
          />
        );
      case 'policies':
        return <HotelPoliciesTab detail={detail ?? undefined} />;
      default:
        return <HotelOverviewTab onComingSoon={comingSoon} />;
    }
  };

  return (
    <View style={styles.root}>
      {/* 状态栏黑条(设计稿导航条),不随内容滚动 */}
      <View style={[styles.statusBar, { height: insets.top }]} />

      <ScrollView
        style={styles.flex}
        contentContainerStyle={{ paddingBottom: bottomInset + SECTION_GAP }}
        showsVerticalScrollIndicator={false}
        /* 二级导航吸顶:必须是 ScrollView 的直接子节点,故下面几块按设计稿的 24 间距各自留边 */
        stickyHeaderIndices={[2]}
      >
        <HotelGallery images={gallery} height={GALLERY_HEIGHT} width={width} />

        {/* 标题卡(六个页签共用) */}
        <View style={styles.titleWrap}>
          <View style={styles.titleCard}>
            <View style={styles.titleActions}>
              <Text style={[styles.title, styles.flex]}>{title}</Text>
              {propertyId ? <SaveHotelButton key={propertyId} propertyId={propertyId} /> : null}
            </View>
            {detail?.longStay ? <LongStayPrice quote={detail.longStay} /> : null}
            {propertyId && (detail || route.params?.invitationCode) ? (
              <HotelReferralActions propertyId={propertyId} hotelName={detail?.goods_name} invitationCode={route.params?.invitationCode} />
            ) : null}
            <View style={styles.addressRow}>
              <HomeIcon name="locationOutline" width={12} height={15} color={colors.textSoft} />
              <Text style={styles.address}>{address}</Text>
            </View>
            {/* 支持到店付款的酒店:标题卡六个页签共用,放这里任何页签都看得到「即将开放」提示 */}
            {detail?.payAtHotel ? (
              <View style={styles.payAtHotel}>
                <PayAtHotelNotice />
              </View>
            ) : null}
          </View>
        </View>

        {/* 二级导航(吸顶;底色取页面底色,滚动时内容不会透出来) */}
        <View style={styles.tabsWrap}>
          <HotelDetailTabs tabs={DETAIL_TABS} value={tab} onChange={setTab} />
        </View>

        <View style={styles.body}>{renderTab()}</View>
      </ScrollView>

      {/* 顶部栏悬浮在图库上,不随内容滚动 */}
      <View style={[styles.topBar, { top: insets.top }]} pointerEvents="box-none">
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <LinearGradient id="hotelDetailTopBar" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.primary} stopOpacity={0.5} />
              <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#hotelDetailTopBar)" />
        </Svg>

        <Pressable
          style={({ pressed }) => [styles.roundBtn, pressed && styles.pressed]}
          onPress={() => navigation.goBack()}
          hitSlop={8}
        >
          <HomeIcon name="arrowLeft" size={20} color="#FFFFFF" />
        </Pressable>

        <View style={styles.topBarRight}>
          <Pressable
            style={({ pressed }) => [styles.roundBtn, pressed && styles.pressed]}
            onPress={comingSoon}
            hitSlop={8}
          >
            <HomeIcon name="bellOutline" size={20} color="#FFFFFF" />
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.roundBtn, pressed && styles.pressed]}
            onPress={comingSoon}
            hitSlop={8}
          >
            <HomeIcon name="share" size={20} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {/**
       * 客服悬浮球:设计稿只在 Overview / Rooms 两张稿上画了它,但它是全局入口,
       * 这里六个页签都保留,位置跟着底栏在不在走。
       */}
      <Pressable
        style={({ pressed }) => [styles.fab, { bottom: bottomInset + 2 }, pressed && styles.pressed]}
        onPress={() => propertyId ? navigation.navigate('Chat', { propertyId }) : comingSoon()}
      >
        <HomeIcon name="chatFilled" size={20} color="#FFFFFF" />
      </Pressable>

      {/* 底部价格栏 */}
      {showBottomBar ? (
        <View style={[styles.bottomBar, { paddingBottom: 16 + insets.bottom }]}>
          <View>
            <Text style={styles.startAt}>{t('hotels.detail.startAt')}</Text>
            <Text style={styles.price}>{formatMoney(priceFrom, startingCurrency(detail, currency, citizen))}</Text>
          </View>
          <Pressable
            style={({ pressed }) => [styles.cta, pressed && styles.pressed]}
            /* 「Choose my room」切到 Rooms 页签(那里每张房型卡自带 Select 进订房流程) */
            onPress={() => setTab('rooms')}
          >
            <Text style={styles.ctaText}>{t('hotels.detail.chooseRoom')}</Text>
          </Pressable>
        </View>
      ) : null}

      {/* 购物车栏(新稿 2659:11490):Rooms 页签选中任一房型后出现 */}
      {showCartBar ? (
        <View style={[styles.bottomBar, { paddingBottom: 16 + insets.bottom }]}>
          <View>
            <Text style={styles.startAt}>{t('hotels.detail.totalPrice')}</Text>
            <Text style={styles.price}>{cartQuote ? formatMoney(cartTotal, currency) : t('hotels.detail.rooms.estimate', { amount: formatMoney(cartTotal, currency) })}</Text>
            {cartQuote && cartQuote.longstayDiscount > 0 ? (
              <Text style={styles.discount}>{t('hotels.booking.review.longStayDiscount')} · {formatMoney(cartQuote.longstayDiscount, currency)}</Text>
            ) : null}
          </View>

          <View style={styles.cartActions}>
            <Pressable
              style={({ pressed }) => [styles.cartBtn, pressed && styles.pressed]}
              onPress={() => navigation.navigate('RoomCart')}
              hitSlop={6}
            >
              <HomeIcon name="cart" size={32} color={colors.primary} />
              <View style={styles.cartBadge}>
                <Text style={styles.cartBadgeText}>{cartRoomCount}</Text>
              </View>
            </Pressable>

            <Pressable
              style={({ pressed }) => [styles.continueBtn, pressed && styles.pressed]}
              onPress={continueBooking}
            >
              <Text style={styles.continueText}>{t('hotels.detail.continue')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.pageBg },
  flex: { flex: 1 },
  statusBar: { backgroundColor: '#000000' },

  /* ---- 顶部栏 ---- */
  topBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  topBarRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  roundBtn: {
    padding: 8,
    borderRadius: 20,
    /* 设计稿还叠了 4px 背景模糊,RN 无原生 backdrop-blur,只保留底色 */
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },

  /* ---- 标题卡 ---- */
  titleWrap: { paddingHorizontal: PAGE_PADDING, paddingTop: SECTION_GAP },
  titleActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  titleCard: {
    padding: 21,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.softBlue,
    backgroundColor: colors.card,
    ...shadows.subtle,
  },
  title: {
    fontFamily: fonts.interSemi,
    fontSize: 24,
    lineHeight: 32,
    color: colors.heading,
  },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  payAtHotel: { marginTop: 12 },
  address: {
    fontFamily: fonts.interMedium,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: colors.textSoft,
  },

  /* ---- 二级导航 ---- */
  tabsWrap: { paddingTop: SECTION_GAP, backgroundColor: colors.pageBg },

  body: { paddingHorizontal: PAGE_PADDING, paddingTop: SECTION_GAP },

  /* ---- 客服悬浮球 ---- */
  fab: {
    position: 'absolute',
    right: 10.4,
    width: 57.6,
    height: 57.6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 28.8,
    borderWidth: 1.2,
    borderColor: colors.softBlue,
    backgroundColor: colors.primary,
    ...shadows.card,
  },

  /* ---- 底部价格栏 ---- */
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 17,
    borderTopWidth: 1,
    borderTopColor: 'rgba(196, 197, 215, 0.3)',
    backgroundColor: colors.card,
  },
  startAt: {
    fontFamily: fonts.interSemi,
    fontSize: 12,
    lineHeight: 16,
    color: colors.heading,
  },
  price: {
    fontFamily: fonts.interSemi,
    fontSize: 16,
    lineHeight: 24,
    color: colors.primary,
  },
  discount: {
    fontFamily: fonts.interBold,
    fontSize: 10,
    lineHeight: 15,
    color: colors.emergencyFg,
  },

  /* ---- 购物车栏(2659:11490);与关怀模式 HotelDetailLiteScreen 的同名块同规格 ---- */
  cartActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cartBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    borderRadius: radius.btn,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  /* 角标压在购物车图标右上角(设计稿 2659:11553:left 31 / top -8) */
  cartBadge: {
    position: 'absolute',
    left: 31,
    top: -8,
    minWidth: 24,
    paddingHorizontal: 4,
    borderRadius: 99,
    backgroundColor: colors.primary,
  },
  cartBadgeText: {
    fontFamily: fonts.interBold,
    fontSize: 12,
    lineHeight: 24,
    textAlign: 'center',
    color: '#FFFFFF',
  },
  continueBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingVertical: 16,
    borderRadius: radius.btn,
    backgroundColor: colors.primary,
  },
  continueText: {
    fontFamily: fonts.interBold,
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
    color: '#FFFFFF',
  },
  cta: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingVertical: 16,
    borderRadius: radius.btn,
    backgroundColor: colors.primary,
  },
  ctaText: {
    fontFamily: fonts.interBold,
    fontSize: 16,
    lineHeight: 24,
    color: '#FFFFFF',
    textAlign: 'center',
  },

  pressed: { opacity: 0.85 },
});

/**
 * 酒店搜索结果页(Figma M-Trip / Long Stay Search Results 1695:6325)
 *
 * 标准版默认显示可展开的搜索摘要。长住和展开编辑时:顶部大图 → 悬浮顶部栏(返回 / 筛选)→ 搜索卡(回显并可改条件)
 *      → 筛选 chips(横滑)→ 结果头(总数 / 含税说明 / View map)→ 酒店卡列表。
 *
 * 设计稿实测:
 *   大图     402x268 顶部对齐;Main 从状态栏下 120 起(与大图重叠 148),同酒店搜索页
 *   搜索卡   --tab 底,圆角 32,padding 24,内部 gap 16,投影 DS_AG(shadows.card)
 *            标题 Inter 700/20 主色;字段 #EFF4FF 圆角 12,搜索框高 64、日期/入住人高 60
 *   chips    px17/py9 圆角 999,Inter 500/14;选中主色底白字,未选中 --tab 底 --secondary 描边
 *   结果头   左「N Properties Found」Outfit 600/24 +「Prices include taxes and fees」Inter 500/14
 *            右「View map」15px 图标 + Inter 600/14 主色
 *   卡片间距 24(Section - Hotel Grid 的 itemSpacing)
 *
 * 数据:`/api/v1/app/hotels/list`。chips 与排序都落到真实查询参数上——
 *   Rating 4+ → reviewScore=4、Free Cancellation → freeCancel=1、Breakfast → breakfast=1、
 *   Free Wifi → amenities=Wifi(按物业 facilities 的 JSON 值匹配),Sort by → sortBy 白名单。
 *   搜索卡里改目的地/公民身份后要点 Search 才生效(设计稿有 CTA);长住日期在选择器里点 Confirm 即生效,
 *   chips 与排序即时生效。日期连同弹性天数进查询,只列这段日期有房的酒店;
 *   弹性日期命中的实际日期与所选不同时,卡片上提示并以它进详情页。
 *
 * 无结果时显示 `EmptyView`,请求失败显示可重试的 `ErrorView`(已接真实数据,不再回落设计稿演示卡)。
 *   点卡片带物业 id 进入酒店详情并渲染接口房型。
 *
 * 未实现的能力(设计稿有、当前没有对应依赖或接口),一律走 comingSoon:
 *   View map(未引入地图)。
 * 顶部栏筛选按钮复用 `HotelFilterSheet`:面板结果经 filterToParams 并入查询,与 chips 取交集
 *   (同一维度两边都选时取更严的一侧,如评分取较高下限、设施两边都要具备)。
 * 从酒店搜索页的筛选面板点 Show Results 进来时,params.filter 带着已选条件。
 */

import { formatCalendarDate } from '@/utils/format';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { LocalizedText as Text, LocalizedTextInput as TextInput } from '@/components/common/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { guestRoomLabel } from '@/components/hotel/booking/bookingFormat';

import { fetchHotelList, type GoodsSortBy } from '@/api/goods';
import { TEMP_HOTEL_COVERS, tempCoverFor } from '@/assets/tempImages';
import { addFavorite, fetchFavoriteList, removeFavorite } from '@/api/user';
import { LoadingView, EmptyView, ErrorView } from '@/components/common/StateViews';
import HomeIcon from '@/components/home/HomeIcon';
import LongStayDeals, { LongStayLabel } from '@/components/hotel/LongStayDeals';
import DatePickerSheet, {
  DateRangeValue,
  defaultDateRange,
} from '@/components/hotel/DatePickerSheet';
import HotelFilterSheet, {
  DEFAULT_HOTEL_FILTER,
  HotelFilterValue,
  filterToParams,
} from '@/components/hotel/HotelFilterSheet';
import HotelGuideOverlay from '@/components/hotel/guide/HotelGuideOverlay';
import { CitizenCheck, GuidePill } from '@/components/hotel/HotelSearchBits';
import GuestRoomSheet, { DEFAULT_GUEST_ROOM } from '@/components/hotel/lite/GuestRoomSheet';
import HotelResultCard from '@/components/hotel/HotelResultCard';
import SortSheet, { sortLabelKey, type SortAnchor } from '@/components/hotel/SortSheet';
import { PAGE_PADDING, colors, radius, shadows } from '@/config/theme';
import { fonts } from '@/config/typography';
import type { RootStackParamList } from '@/navigation/types';
import { useCommonStore } from '@/store/commonStore';
import { useUserStore } from '@/store/userStore';
import type { GoodsItem } from '@/types/models';

const HERO = require('../../../assets/images/hotels/hero.png');

/** 设计稿大图 402x268,搜索卡顶在状态栏下 120,故与大图重叠 148(同酒店搜索页) */
const HERO_HEIGHT = 268;
const MAIN_OVERLAP = HERO_HEIGHT - 120;

const PAGE_SIZE = 10;

/** 设计稿 chips:除 Sort by 外都是开关,各自映射到列表接口的一个筛选参数 */
type ChipKey = 'rating4' | 'freeCancellation' | 'breakfast' | 'freeWifi';
const CHIPS: ChipKey[] = ['rating4', 'freeCancellation', 'breakfast', 'freeWifi'];

/** Free Wifi 对应的设施归一化键(后端把「Free WiFi」「wifi」都归到 wifi) */
const WIFI_AMENITY = 'wifi';

export default function HotelResultsScreen() {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'HotelResults'>>();
  const params = route.params ?? {};
  const showToast = useCommonStore((s) => s.showToast);
  const isLogin = useUserStore((s) => s.isLogin);

  /* ---- 搜索卡草稿:改完点 Search 才落到 applied ---- */
  const [keyword, setKeyword] = useState(params.keyword ?? '');
  const [range, setRange] = useState<DateRangeValue>(() =>
    params.checkIn && params.checkOut
      ? { checkIn: params.checkIn, checkOut: params.checkOut, flexDays: params.flexDays ?? 0 }
      : defaultDateRange(1),
  );
  const [editing, setEditing] = useState(false);
  const [guestOpen, setGuestOpen] = useState(false);
  const [guests, setGuests] = useState({
    rooms: params.rooms ?? DEFAULT_GUEST_ROOM.rooms,
    adults: params.adults ?? DEFAULT_GUEST_ROOM.adults,
    children: params.children ?? DEFAULT_GUEST_ROOM.children,
  });
  const [citizen, setCitizen] = useState(Boolean(params.citizen));

  /** 已提交的查询条件(chips 与排序即时改这里) */
  const [applied, setApplied] = useState(() => ({
    keyword: params.keyword ?? '',
    citizen: Boolean(params.citizen),
    range, guests,
  }));
  const [chips, setChips] = useState<ChipKey[]>([]);
  const [sortBy, setSortBy] = useState<GoodsSortBy>('default');

  const [sortOpen, setSortOpen] = useState(false);
  /** 排序面板锚定在「Sort by」chip 下方(设计稿 901:1673 是一张就地弹出的卡片) */
  const sortChipRef = useRef<View>(null);
  const [sortAnchor, setSortAnchor] = useState<SortAnchor | null>(null);
  const [dateOpen, setDateOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [filter, setFilter] = useState<HotelFilterValue>(params.filter ?? DEFAULT_HOTEL_FILTER);

  /* ---- 列表 ---- */
  const [items, setItems] = useState<GoodsItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const pageRef = useRef(1);
  const busyRef = useRef(false);
  const loadVersion = useRef(0);

  const [favorites, setFavorites] = useState<number[]>([]);

  const comingSoon = () => showToast(t('home.comingSoon'));

  /** 列表范围(筛选面板的计数与实时结果数也按它圈定) */
  const scope = useMemo(
    () => ({
      countryCode: params?.countryCode,
      cityKey: params?.cityKey,
      keyword: applied.keyword || undefined,
      citizen: applied.citizen ? 1 : undefined,
      checkIn: applied.range.checkIn,
      checkOut: applied.range.checkOut,
      flexDays: applied.range.flexDays || undefined,
      ...applied.guests,
    }),
    [applied, params?.countryCode, params?.cityKey],
  );

  const query = useMemo(() => {
    const panel = filterToParams(filter);
    const amenities = [panel.amenities, chips.includes('freeWifi') ? WIFI_AMENITY : undefined]
      .filter(Boolean)
      .join(',');
    return {
      ...scope,
      ...panel,
      sortBy,
      reviewScore: Math.max(panel.reviewScore ?? 0, chips.includes('rating4') ? 4 : 0) || undefined,
      freeCancel: chips.includes('freeCancellation') ? 1 : panel.freeCancel,
      breakfast: chips.includes('breakfast') ? 1 : panel.breakfast,
      amenities: amenities || undefined,
    };
  }, [scope, filter, chips, sortBy]);

  const load = useCallback(
    async (page: number, mode: 'init' | 'refresh' | 'more') => {
      if (busyRef.current) return;
      const version = loadVersion.current;
      busyRef.current = true;
      if (mode === 'init') setLoading(true);
      if (mode === 'refresh') setRefreshing(true);
      if (mode === 'more') setLoadingMore(true);
      try {
        const data = await fetchHotelList({ ...query, page, pageSize: PAGE_SIZE });
        if (version !== loadVersion.current) return;
        pageRef.current = page;
        setItems((prev) => (page === 1 ? data.list : [...prev, ...data.list]));
        setTotal(data.total);
        setHasMore(page * data.pageSize < data.total);
        setError('');
      } catch (e) {
        if (version !== loadVersion.current) return;
        if (page === 1) {
          setItems([]);
          setTotal(0);
        }
        setError(e instanceof Error ? e.message : 'Error');
      } finally {
        if (version === loadVersion.current) {
          busyRef.current = false;
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [query],
  );

  useEffect(() => {
    loadVersion.current++;
    busyRef.current = false;
    setItems([]);
    void load(1, 'init');
    return () => { loadVersion.current++; };
  }, [load]);

  /* 收藏态:登录后拉一次,未登录时点心跳登录页 */
  useEffect(() => {
    if (!isLogin) {
      setFavorites([]);
      return;
    }
    fetchFavoriteList({ page: 1, pageSize: 100 })
      .then((data) => setFavorites(data.list.map((f) => f.property_id)))
      .catch(() => setFavorites([]));
  }, [isLogin]);

  const toggleFavorite = (goods: GoodsItem) => {
    if (!isLogin) {
      navigation.navigate('Login');
      return;
    }
    const has = favorites.includes(goods.id);
    /* 先改本地再发请求,失败回滚(列表页收藏是高频轻操作) */
    setFavorites((prev) => (has ? prev.filter((id) => id !== goods.id) : [...prev, goods.id]));
    const req = has ? removeFavorite(goods.id) : addFavorite(goods.id);
    req.catch(() => {
      setFavorites((prev) => (has ? [...prev, goods.id] : prev.filter((id) => id !== goods.id)));
      showToast(t('hotels.results.favoriteFailed'));
    });
  };

  /** 先量一次 chip 的窗口坐标,面板据此贴着它下方弹出 */
  const openSort = () => {
    if (!sortChipRef.current) {
      setSortAnchor(null);
      setSortOpen(true);
      return;
    }
    sortChipRef.current.measureInWindow((x, y, _w, h) => {
      setSortAnchor({ x, y: y + h });
      setSortOpen(true);
    });
  };

  const toggleChip = (key: ChipKey) =>
    setChips((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));

  const submit = () => {
    setApplied({ keyword: keyword.trim(), citizen, range, guests });
    setEditing(false);
  };

  const editSearch = () => {
    setKeyword(applied.keyword);
    setCitizen(applied.citizen);
    setRange(applied.range);
    setGuests(applied.guests);
    setEditing(true);
  };

  /* 设计稿的日期形如 Wed, Jun 3;跟随当前语言 */
  const formatDay = (key: string, compact = false) => {
    const [y, m, d] = key.split('-').map(Number);
    return formatCalendarDate(new Date(y, m - 1, d), i18n.language, {
      weekday: compact ? undefined : 'short',
      month: 'short',
      day: 'numeric',
    });
  };

  /** 弹性日期命中的日期与所选不同时,卡片上提示「可订 10月18日 – 10月20日」 */
  const availableLabel = (g: GoodsItem) => {
    const { availableCheckIn: from, availableCheckOut: to } = g;
    if (!from || !to || (from === applied.range.checkIn && to === applied.range.checkOut)) return undefined;
    const short = (key: string) => {
      const [y, m, d] = key.split('-').map(Number);
      return formatCalendarDate(new Date(y, m - 1, d), i18n.language, { month: 'short', day: 'numeric' });
    };
    return t('hotels.results.availableDates', { from: short(from), to: short(to) });
  };

  const data = loading ? [] : items;

  const guestCount = applied.guests.adults + applied.guests.children;
  const header = (
    <View>
      {editing && <Image source={HERO} style={styles.hero} resizeMode="cover" />}

      <View style={[styles.main, !editing && styles.compactMain]}>
        {/* 01 搜索卡(回显当前条件,可改后重查) */}
        {editing && (
          <View style={styles.searchCard}>
            <Text style={styles.searchTitle}>{t('hotels.title')}</Text>
            <LongStayLabel range={range} />

            <View style={[styles.field, styles.searchField]}>
              <HomeIcon name="search" size={18} color={colors.primary} />
              <TextInput
                style={styles.searchInput}
                value={keyword}
                onChangeText={setKeyword}
                placeholder={t('hotels.searchPlaceholder')}
                placeholderTextColor={colors.textSoft}
                returnKeyType="search"
                onSubmitEditing={submit}
              />
            </View>

            <View style={[styles.dateRow, i18n.language === 'my-MM' && styles.wrapDates]}>
              {(['checkIn', 'checkOut'] as const).map((field) => (
                <Pressable
                  key={field}
                  style={({ pressed }) => [styles.field, styles.dateField, i18n.language === 'my-MM' && styles.myanmarDate, pressed && styles.pressed]}
                  onPress={() => setDateOpen(true)}
                >
                  <HomeIcon name="calendar" size={20} color={colors.primary} />
                  <View style={styles.fieldCopy}>
                    <Text style={styles.fieldLabel}>
                      {t(field === 'checkIn' ? 'hotels.checkIn' : 'hotels.checkOut')}
                    </Text>
                    <Text style={styles.fieldValue}>{formatDay(range[field])}</Text>
                  </View>
                </Pressable>
              ))}
            </View>

            <Pressable
              style={({ pressed }) => [styles.field, styles.guestField, pressed && styles.pressed]}
              onPress={() => setGuestOpen(true)}
            >
              <HomeIcon name="travelers" size={22} color={colors.primary} />
              <View style={styles.fieldCopy}>
                <Text style={styles.fieldLabel}>{t('hotels.guests')}</Text>
                <Text style={styles.fieldValue}>
                  {guestRoomLabel(t, guests)}
                </Text>
              </View>
            </Pressable>

            <CitizenCheck value={citizen} onChange={setCitizen} />

            <Pressable style={({ pressed }) => [styles.cta, pressed && styles.pressed]} onPress={submit}>
              <Text style={styles.ctaText}>{t('hotels.search')}</Text>
            </Pressable>
          </View>
        )}

        {editing && <LongStayDeals range={range} />}

        {/* 02 筛选 chips(设计稿一排排满,窄屏可横滑) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          style={styles.chipScroll}
        >
          {/* 非默认排序时 chip 高亮并显示排序名,再点面板里同一项即恢复默认 */}
          <Pressable
            ref={sortChipRef}
            style={({ pressed }) => [
              styles.chip,
              sortBy === 'default' ? styles.chipPlain : styles.chipActive,
              pressed && styles.pressed,
            ]}
            onPress={openSort}
          >
            {/* 设计稿是 fluent:arrow-sort-down-lines-16-filled,项目图标表里暂用同体系的 filter 字形 */}
            <HomeIcon name="filter" size={16} color={sortBy === 'default' ? colors.textSoft : '#FFFFFF'} />
            <Text style={[styles.chipText, sortBy !== 'default' && styles.chipTextActive]}>
              {sortBy === 'default'
                ? t('hotels.results.sortBy')
                : t(`hotels.results.sort.${sortLabelKey(sortBy)}`)}
            </Text>
          </Pressable>

          {CHIPS.map((key) => {
            const active = chips.includes(key);
            return (
              <Pressable
                key={key}
                style={({ pressed }) => [
                  styles.chip,
                  active ? styles.chipActive : styles.chipIdle,
                  pressed && styles.pressed,
                ]}
                onPress={() => toggleChip(key)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {t(`hotels.results.chips.${key}`)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* 03 结果头 */}
        <View style={styles.resultHeader}>
          <View style={styles.resultHeaderLeft}>
            <Text style={styles.resultCount}>
              {t(total === 1 ? 'hotels.results.foundOne' : 'hotels.results.found', { total })}
            </Text>
            <Text style={styles.resultNote}>{t('hotels.results.taxNote')}</Text>
          </View>
          <Pressable
            style={({ pressed }) => [styles.mapBtn, pressed && styles.pressed]}
            onPress={comingSoon}
            hitSlop={8}
          >
            {/* 设计稿 15x15 地图图标;项目图标表里的 map 仍是同体系顶替字形 */}
            <HomeIcon name="map" size={15} color={colors.primary} />
            <Text style={styles.mapText}>{t('hotels.results.viewMap')}</Text>
          </Pressable>
        </View>

      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <SafeAreaView style={styles.flex} edges={['top', 'bottom']}>
        {!editing && (
          <View style={styles.summaryBar}>
            <Pressable onPress={() => navigation.goBack()} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('hotels.booking.back')}>
              <HomeIcon name="arrowLeft" size={24} color={colors.heading} />
            </Pressable>
            <Pressable accessibilityRole="button" onPress={editSearch} style={styles.summary}>
              <HomeIcon name="search" size={18} color={colors.primary} />
              <View style={styles.fieldCopy}>
                <Text style={styles.fieldValue} numberOfLines={1}>
                  {applied.keyword || params.cityKey || t('hotels.title')}
                </Text>
                <Text style={styles.summaryMeta}>
                  {formatDay(applied.range.checkIn, true)} – {formatDay(applied.range.checkOut, true)}
                  {' · '}{t(guestCount === 1 ? 'hotels.results.guestOne' : 'hotels.results.guests', { guests: guestCount })}
                </Text>
              </View>
            </Pressable>
            <Pressable onPress={() => setFilterOpen(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('hotels.filter.title')}>
              <HomeIcon name="filter" size={24} color={colors.heading} />
            </Pressable>
          </View>
        )}
        <FlatList
          key={editing ? 'edit' : 'results'}
          data={data}
          keyExtractor={(item) => String(item.id)}
          ListHeaderComponent={header}
          renderItem={({ item, index }) => (
            <HotelResultCard
              goods={item}
              rooms={applied.guests.rooms}
              /* 接口暂时没有可用封面,轮流用设计稿临时图兜底(与我的精选同一套,见 tempCoverFor) */
              coverSource={tempCoverFor(index)}
              favorite={favorites.includes(item.id)}
              citizen={applied.citizen}
              availableLabel={availableLabel(item)}
              /* 带上日期一路透传到订房向导 —— 否则选完房日期会跳回默认值;弹性日期取实际可订那段 */
              onPress={(g) =>
                navigation.navigate('HotelDetail', {
                  propertyId: g.id,
                  checkIn: g.availableCheckIn ?? applied.range.checkIn,
                  checkOut: g.availableCheckOut ?? applied.range.checkOut,
                  citizen: applied.citizen,
                  ...applied.guests,
                })
              }
              onToggleFavorite={toggleFavorite}
            />
          )}
          ListEmptyComponent={loading ? <LoadingView /> : error ? <ErrorView message={error} onRetry={() => void load(1, 'init')} /> : <EmptyView />}
          ListFooterComponent={
            items.length > 0 ? (
              <Text style={styles.footerText}>
                {loadingMore ? t('common.loadMore') : hasMore ? '' : t('common.noMore')}
              </Text>
            ) : null
          }
          contentContainerStyle={styles.listContent}
          ItemSeparatorComponent={() => <View style={styles.cardGap} />}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshing={refreshing}
          onRefresh={() => void load(1, 'refresh')}
          onEndReached={() => {
            if (hasMore && !loadingMore) void load(pageRef.current + 1, 'more');
          }}
          onEndReachedThreshold={0.3}
        />

        {/* 顶部栏悬浮在大图上,不随内容滚动 */}
        {editing && (
          <View style={styles.topBar} pointerEvents="box-none">
            <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
              <Defs>
                <LinearGradient id="hotelResultsTopBar" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={colors.primary} stopOpacity={0.5} />
                  <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#hotelResultsTopBar)" />
            </Svg>

            <Pressable
              style={({ pressed }) => [styles.roundBtn, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={t('common.cancel')}
              onPress={() => setEditing(false)}
              hitSlop={8}
            >
              <HomeIcon name="arrowLeft" size={20} color="#FFFFFF" />
            </Pressable>
            <View style={styles.topRight}>
              {/* 用户指引:「how do I book ?」胶囊(Coach mark 2150:4865) */}
              <GuidePill onPress={() => setGuideOpen(true)} />
              <Pressable
                style={({ pressed }) => [styles.roundBtn, styles.filterBtn, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={t('hotels.filter.title')}
                onPress={() => setFilterOpen(true)}
                hitSlop={8}
              >
                <HomeIcon name="filter" size={20} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        )}
      </SafeAreaView>

      <HotelGuideOverlay visible={guideOpen} onClose={() => setGuideOpen(false)} />

      <SortSheet
        visible={sortOpen}
        value={sortBy}
        anchor={sortAnchor}
        onClose={() => setSortOpen(false)}
        onSelect={(next) => {
          setSortBy(next);
          setSortOpen(false);
        }}
        onUnavailable={comingSoon}
      />

      <GuestRoomSheet
        visible={guestOpen}
        value={guests}
        onClose={() => setGuestOpen(false)}
        onConfirm={(next) => {
          setGuests(next);
          setGuestOpen(false);
        }}
      />
      <DatePickerSheet
        visible={dateOpen}
        value={range}
        onClose={() => setDateOpen(false)}
        onConfirm={(next) => {
          setRange(next);
          setDateOpen(false);
        }}
      />

      <HotelFilterSheet
        visible={filterOpen}
        value={filter}
        scope={scope}
        onClose={() => setFilterOpen(false)}
        onApply={(next) => {
          setFilter(next);
          setFilterOpen(false);
        }}
        onComingSoon={comingSoon}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.pageBg },
  flex: { flex: 1 },

  listContent: { paddingHorizontal: PAGE_PADDING, paddingBottom: 32 },
  /* 卡片间距 24;头部自己带内边距,故左右负一个页面内边距还原整宽大图 */
  cardGap: { height: 24 },
  footerText: {
    paddingVertical: 16,
    textAlign: 'center',
    fontFamily: fonts.inter,
    fontSize: 12,
    color: colors.textSoft,
  },

  hero: {
    height: HERO_HEIGHT,
    /**
     * 列表内容有 16 的横向内边距,大图要铺满整宽:
     * 负外边距 + alignSelf:'stretch' 让它按「父宽 + 32」拉伸(不能再写 width:'100%',
     * 那样只会整体左移、右边空出 16)
     */
    marginHorizontal: -PAGE_PADDING,
    alignSelf: 'stretch',
  },
  main: { marginTop: -MAIN_OVERLAP, paddingBottom: 24, gap: 24 },

  compactMain: { marginTop: 0 },
  summaryBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: PAGE_PADDING, paddingVertical: 16,
  },
  summary: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: colors.surface, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 10,
    ...shadows.subtle,
  },
  summaryMeta: { fontFamily: fonts.inter, fontSize: 12, lineHeight: 18, color: colors.muted },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  roundBtn: {
    padding: 8,
    borderRadius: 20,
    /* 设计稿还叠了 4px 背景模糊,RN 无原生 backdrop-blur,只保留底色 */
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  filterBtn: { borderRadius: 999 },
  /** 顶栏右侧:指引胶囊 + 筛选,间距 10 */
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },

  searchCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: 24,
    gap: 16,
    ...shadows.card,
  },
  searchTitle: {
    fontFamily: fonts.interBold,
    fontSize: 20,
    color: colors.primary,
    textAlign: 'center',
  },

  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.btn,
    backgroundColor: colors.tintBg,
  },
  searchField: { height: 64 },
  searchInput: {
    flex: 1,
    /* 同酒店页:web 端 <input> 的 min-width:auto 会把圆角框撑破 */
    minWidth: 0,
    fontFamily: fonts.interSemi,
    fontSize: 20,
    color: colors.heading,
  },
  fieldCopy: { flex: 1, minWidth: 0 },
  dateRow: { flexDirection: 'row', gap: 12 },
  wrapDates: { flexWrap: 'wrap' },
  myanmarDate: { flexBasis: 140, flexGrow: 1 },
  dateField: { flex: 1, minHeight: 60 },
  guestField: { minHeight: 60 },
  fieldLabel: {
    fontFamily: fonts.interSemi,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSoft,
  },
  fieldValue: {
    fontFamily: fonts.interSemi,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: colors.heading,
  },


  cta: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: radius.btn,
    backgroundColor: colors.primary,
  },
  ctaText: {
    fontFamily: fonts.outfit,
    fontSize: 16,
    lineHeight: 28,
    color: '#FFFFFF',
    textAlign: 'center',
  },

  chipScroll: { marginHorizontal: -PAGE_PADDING },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: PAGE_PADDING },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 17,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  /* Sort by 与 Free Wifi 在设计稿里是纯白底 + --divider 描边 */
  chipPlain: { backgroundColor: '#FFFFFF', borderColor: colors.divider },
  chipIdle: { backgroundColor: colors.surface, borderColor: colors.softBlue },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.divider },
  chipText: {
    fontFamily: fonts.interMedium,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: colors.textSoft,
    textAlign: 'center',
  },
  chipTextActive: { color: '#FFFFFF' },

  resultHeader: { gap: 8, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  resultHeaderLeft: { flex: 1, minWidth: 0 },
  resultCount: {
    fontFamily: fonts.outfitSemi,
    fontSize: 24,
    lineHeight: 32,
    color: colors.heading,
  },
  resultNote: {
    fontFamily: fonts.interMedium,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: colors.textSoft,
  },
  mapBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  mapText: {
    fontFamily: fonts.interSemi,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: colors.primary,
  },

  pressed: { opacity: 0.85 },
});

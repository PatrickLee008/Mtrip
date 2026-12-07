import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { fetchFavoriteList, removeFavorite } from '@/api/user';
import HotelResultCard from '@/components/hotel/HotelResultCard';
import { LocalizedText as Text } from '@/components/common/LocalizedText';
import TabBarIcon from '@/components/common/TabBarIcon';
import { SafeAreaView } from 'react-native-safe-area-context';
import HomeIcon from '@/components/home/HomeIcon';
import MorePageLayout from '@/components/more/MorePageLayout';
import { colors } from '@/config/theme';
import { fonts } from '@/config/typography';
import type { RootStackParamList } from '@/navigation/types';
import { useCommonStore } from '@/store/commonStore';
import type { FavoriteItem } from '@/types/models';

const PAGE_SIZE = 20;
const tabs = { HomeTab: 'home', MyPickTab: 'myPick', PromotionsTab: 'promotions', MoreTab: 'more' } as const;
const DELETE_WIDTH = 64;

export default function SavedHotelsScreen() {
  const { t } = useTranslation();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const showToast = useCommonStore((state) => state.showToast);
  const lite = useCommonStore((state) => state.liteMode);
  const [items, setItems] = useState<FavoriteItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [stars, setStars] = useState(0);
  const [filterOpen, setFilterOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [removing, setRemoving] = useState(false);
  const request = useRef(0);
  const deletePending = useRef(false);

  const load = useCallback(async (next = 1) => {
    const id = ++request.current;
    setLoading(true);
    setFailed(false);
    try {
      const result = await fetchFavoriteList({ page: next, pageSize: PAGE_SIZE, stars: stars || undefined });
      if (request.current !== id) return;
      setItems((current) => next === 1 ? result.list : [...current, ...result.list.filter((item) => !current.some((old) => old.id === item.id))]);
      setPage(next);
      setTotal(result.total);
    } catch {
      if (request.current === id) setFailed(true);
    } finally {
      if (request.current === id) setLoading(false);
    }
  }, [stars]);

  useFocusEffect(useCallback(() => {
    setOpenId(null);
    void load();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !deletePending.current) void load();
    });
    return () => {
      ++request.current;
      subscription.remove();
    };
  }, [load]));

  const remove = async (item: FavoriteItem) => {
    if (deletePending.current) return;
    deletePending.current = true;
    setRemoving(true);
    try {
      await removeFavorite(item.property_id);
      setItems((current) => current.filter((row) => row.id !== item.id));
      setOpenId(null);
      showToast(t('myPick.savedHotels.removed'));
      // Re-read from page one because removing a row shifts subsequent pages.
      await load();
    } catch {
      showToast(t('myPick.savedHotels.removeFailed'));
    } finally {
      deletePending.current = false;
      setRemoving(false);
    }
  };

  const empty = !loading && !failed && items.length === 0 && stars === 0;
  return (
    <View style={styles.screen}>
    <MorePageLayout centerContent={empty} title={t(empty ? 'myPick.savedHotels.emptyPageTitle' : 'myPick.savedHotels.title')} headerRight={!empty && (
      <Pressable accessibilityRole="button" accessibilityLabel={t('hotels.filter.title')} hitSlop={8}
        accessibilityState={{ expanded: filterOpen }} disabled={removing} onPress={() => setFilterOpen(!filterOpen)}>
        <HomeIcon name="filter" size={20} color={colors.primary} />
      </Pressable>
    )}>
      {filterOpen && !empty && <View style={styles.filter}>
        <Text style={styles.filterLabel}>{t('hotels.filter.starRating')}</Text>
        <View style={styles.options}>{[0, 1, 2, 3, 4, 5].map(value => (
          <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: value === stars }}
            disabled={removing} style={[styles.option, stars === value && styles.selected]} onPress={() => {
              if (value !== stars) {
                setLoading(true);
                setItems([]);
                setStars(value);
              }
              setFilterOpen(false);
            }}>
            <Text style={stars === value ? styles.selectedText : styles.filterLabel}>{value ? value + ' ★' : t('myPick.savedHotels.all')}</Text>
          </Pressable>
        ))}</View>
      </View>}
      <View style={styles.list}>
        {items.map((item) => (
          <SavedHotelRow
            key={item.id}
            item={item}
            lite={lite}
            open={openId === item.id}
            removing={removing}
            setOpen={(open) => setOpenId(open ? item.id : null)}
            onRemove={() => void remove(item)}
            onOpen={() => lite
              ? nav.navigate('HotelDetailLite', { id: item.property_id })
              : nav.navigate('HotelDetail', { propertyId: item.property_id })}
          />
        ))}
        {loading ? <ActivityIndicator color={colors.primary} /> : null}
        {failed ? (
          <Pressable accessibilityRole="button" onPress={() => void load()}>
            <Text style={styles.action}>{t('myPick.savedHotels.retry')}</Text>
          </Pressable>
        ) : null}
        {empty && <View style={styles.empty}>
          <Image source={require('../../../assets/images/saved-hotels-empty.png')} resizeMode="contain"
            style={styles.illustration} accessible={false} />
          <Text style={styles.emptyTitle}>{t('myPick.savedHotels.emptyTitle')}</Text>
          <Text style={styles.description}>{t('myPick.savedHotels.emptyDescription')}</Text>
          <Pressable accessibilityRole="button" style={styles.explore} onPress={() => nav.navigate(lite ? 'HotelsLite' : 'Hotels')}>
            <Text style={styles.exploreLabel}>{t('myPick.savedHotels.explore')}</Text>
          </Pressable>
        </View>}
        {!loading && !failed && stars > 0 && items.length === 0 && <Pressable accessibilityRole="button"
          onPress={() => { setLoading(true); setStars(0); }}>
          <Text style={styles.action}>{t('myPick.savedHotels.clearFilter')}</Text>
        </Pressable>}
        {!loading && !failed && page * PAGE_SIZE < total ? (
          <Pressable accessibilityRole="button" disabled={removing} onPress={() => void load(page + 1)}>
            <Text style={styles.action}>{t('myPick.savedHotels.loadMore')}</Text>
          </Pressable>
        ) : null}
      </View>
    </MorePageLayout>
    <SafeAreaView edges={['bottom']} style={styles.footer}>
      <View style={styles.tabs}>{(Object.keys(tabs) as (keyof typeof tabs)[]).map(screen => {
        const active = screen === 'HomeTab';
        const color = active ? '#FFFFFF' : colors.textSoft;
        return <Pressable key={screen} accessibilityRole="tab" accessibilityState={{ selected: active }}
          style={[styles.tab, active && styles.selected]} onPress={() => nav.navigate('MainTabs', { screen })}>
          <TabBarIcon name={screen} color={color} />
          <Text style={[styles.tabLabel, { color }]}>{t('tab.' + tabs[screen])}</Text>
        </Pressable>;
      })}</View>
    </SafeAreaView>
    </View>
  );
}

interface SavedHotelRowProps {
  item: FavoriteItem;
  lite: boolean;
  open: boolean;
  removing: boolean;
  setOpen: (open: boolean) => void;
  onRemove: () => void;
  onOpen: () => void;
}

function SavedHotelRow({ item, lite, open, removing, setOpen, onRemove, onOpen }: SavedHotelRowProps) {
  const { t } = useTranslation();
  const gestures = useRef({ setOpen, open, removing });
  gestures.current = { setOpen, open, removing };
  const responder = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => {
      const state = gestures.current;
      return !state.removing && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.5
        && (dx < 0 || state.open);
    },
    onPanResponderRelease: (_, { dx }) => {
      if (dx < -22) gestures.current.setOpen(true);
      if (dx > 22) gestures.current.setOpen(false);
    },
  })).current;

  return (
    <View style={styles.row}>
      {open ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('myPick.savedHotels.remove')}
          disabled={removing} onPress={onRemove} style={styles.remove}>
          <HomeIcon name="delete" size={22} color="#FFFFFF" />
        </Pressable>
      ) : null}
      <View {...responder.panHandlers} style={[styles.content, open && styles.open]}>
        <HotelResultCard goods={{
          id: item.property_id, goods_name: item.property_name, cover_image: item.cover_image,
          address: item.address, star_level: item.star_level, minPrice: item.minPrice ?? 0,
          rating: item.rating ?? undefined, reviewCount: item.reviewCount,
          is_recommend: item.is_recommend ?? 0, is_hot: 0,
        }} favorite unavailable={item.available === false} largeTitle={lite}
          priceCurrency={item.currency ?? undefined} hidePrice={item.minPrice == null}
          onPress={open ? () => setOpen(false) : onOpen} onToggleFavorite={onRemove} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.pageBg },
  list: { gap: 24 },
  row: { position: 'relative', overflow: 'hidden', borderRadius: 20 },
  content: { width: '100%' },
  open: { transform: [{ translateX: -DELETE_WIDTH }] },
  remove: { position: 'absolute', right: 0, top: 0, bottom: 0, width: DELETE_WIDTH,
    backgroundColor: colors.hot, alignItems: 'center', justifyContent: 'center' },
  action: { textAlign: 'center', padding: 8, fontFamily: fonts.interSemi, color: colors.primary },
  filter: { padding: 16, gap: 12, backgroundColor: colors.surface, borderRadius: 16 },
  filterLabel: { fontFamily: fonts.interSemi, color: colors.body },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: { borderRadius: 16, backgroundColor: colors.pageBg, paddingHorizontal: 12, paddingVertical: 8 },
  selected: { backgroundColor: colors.primary },
  selectedText: { color: '#fff', fontFamily: fonts.interSemi },
  empty: { alignItems: 'center', paddingHorizontal: 16 },
  illustration: { width: 240, maxWidth: '100%', height: 220 },
  emptyTitle: { marginTop: 28, textAlign: 'center', fontFamily: fonts.interSemi, fontSize: 22, lineHeight: 30, color: colors.text },
  description: { marginTop: 12, textAlign: 'center', fontFamily: fonts.inter, fontSize: 14, lineHeight: 24, color: colors.text, opacity: 0.68 },
  explore: { width: 240, maxWidth: '100%', minHeight: 52, marginTop: 28, borderRadius: 12, padding: 12,
    backgroundColor: colors.primary, justifyContent: 'center', alignItems: 'center' },
  exploreLabel: { color: '#fff', fontFamily: fonts.interSemi, fontSize: 16 },
  footer: { backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  tabs: { flexDirection: 'row', padding: 16 },
  tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 20, gap: 4 },
  tabLabel: { textAlign: 'center', fontFamily: fonts.interSemi, fontSize: 12, lineHeight: 16 },
});

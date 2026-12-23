/** 关怀模式酒店详情。按 Lite 2492:9075 展示照片、位置、设施与周边地点。 */
import React, { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LocalizedText as Text } from '@/components/common/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { fetchHotelDetail } from '@/api/goods';
import { ErrorView, LoadingView } from '@/components/common/StateViews';
import HomeIcon from '@/components/home/HomeIcon';
import HotelGallery from '@/components/hotel/HotelGallery';
import { nearbyCards } from '@/components/hotel/HotelNearbyTab';
import { liteRoomAmenities } from '@/components/hotel/hotelInfoIcons';
import { resolveMediaUri } from '@/utils/media';
import LiteAiSummary from '@/components/hotel/lite/LiteAiSummary';
import LiteDetailBottomBar, {
  LITE_DETAIL_BAR_HEIGHT,
} from '@/components/hotel/lite/LiteDetailBottomBar';
import { liteShared } from '@/components/hotel/lite/liteShared';
import { colors } from '@/config/theme';
import { fonts } from '@/config/typography';
import type { RootStackParamList } from '@/navigation/types';
import {
  DETAIL_REVIEW_SUMMARY,
} from '@/screens/hotel/detailDemo';
import { dimensionRows } from '@/screens/hotel/reviewDimensions';
import { useCommonStore } from '@/store/commonStore';
import type { GoodsDetail } from '@/types/models';

export default function HotelInfoLiteScreen() {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const params = useRoute<RouteProp<RootStackParamList, 'HotelInfoLite'>>().params;
  const { width } = useWindowDimensions();
  const showToast = useCommonStore((s) => s.showToast);

  const [detail, setDetail] = useState<GoodsDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const comingSoon = () => showToast(t('home.comingSoon'));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setDetail(await fetchHotelDetail(params.id));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <LoadingView />;
  if (error || !detail) return <ErrorView message={error} onRetry={() => void load()} />;

  /**
   * 评价摘要的分数与条数:与完整模式 `HotelDetailScreen` 同口径 —— 取 `reviewSummary`
   * (`rating` 1-5,×2 换算成 10 分制),字段缺失才回落设计稿数值。维度条后端没有数据,仍是设计稿值。
   */
  const reviewRating = detail.reviewSummary?.rating;
  const reviewCount = detail.reviewSummary?.count;
  const reviewScore =
    typeof reviewRating === 'number' && Number.isFinite(reviewRating)
      ? (reviewRating * 2).toFixed(1)
      : String(DETAIL_REVIEW_SUMMARY.score);
  const reviewTotal = typeof reviewCount === 'number' ? reviewCount : DETAIL_REVIEW_SUMMARY.total;

  const photos = (detail.images ?? []).map(resolveMediaUri).filter((uri): uri is string => !!uri);
  const cover = resolveMediaUri(detail.cover_image);
  if (!photos.length && cover) photos.push(cover);
  const { groups } = liteRoomAmenities(detail, undefined, t);
  const nearby = nearbyCards(detail, t);

  return (
    <View style={liteShared.root}>
      <SafeAreaView style={liteShared.safe} edges={['top']}>
        <ScrollView
          style={liteShared.flex}
          contentContainerStyle={styles.mainWithBar}
          showsVerticalScrollIndicator={false}
        >
          <View>
            {photos.length ? (
              <HotelGallery width={width} images={photos.map(uri => ({ uri }))} />
            ) : <View style={styles.noPhoto} />}
            <Pressable style={styles.back} onPress={() => navigation.goBack()} accessibilityRole="button"
              accessibilityLabel={t('hotels.booking.back')} hitSlop={8}>
              <HomeIcon name="arrowLeft" size={28} color="#FFFFFF" />
            </Pressable>
            <View style={styles.stars}>
              {Array.from({ length: detail.star_level }, (_, i) => (
                <HomeIcon key={i} name="star" size={24} color={colors.star} />
              ))}
            </View>
          </View>
          <View style={liteShared.main}>
            <View style={liteShared.card}>
              <View style={[liteShared.rowBetween, styles.location]}>
                <Text style={[liteShared.sectionTitle, styles.locationTitle]}>{t('hotels.detail.location.title')}</Text>
                <Pressable style={liteShared.row} onPress={comingSoon} hitSlop={6}>
                  <Text style={liteShared.link}>{t('hotels.lite.seeMap')}</Text>
                  <HomeIcon name="map" size={20} color={colors.primary} />
                </Pressable>
              </View>
              <Text style={liteShared.body}>{detail.address || t('common.empty')}</Text>
            </View>

            <View style={liteShared.card}>
              <Text style={liteShared.sectionTitle}>{t('hotels.detail.tabs.amenities')}</Text>
              {Array.from(groups, ([category, items]) => (
                <View key={category} style={styles.group}>
                  <Text style={liteShared.groupTitle}>
                    {t('hotels.detail.amenityGroups.' + category, { defaultValue: category })}
                  </Text>
                  {items.map((item, index) => (
                    <View key={index} style={liteShared.row}>
                      <HomeIcon name={item.icon} size={20} color={colors.primary} />
                      <View style={liteShared.flexCol}>
                        <Text style={liteShared.bodyLarge}>{item.name}</Text>
                        {!!item.description && item.description !== item.name && (
                          <Text style={liteShared.body}>{item.description}</Text>
                        )}
                      </View>
                    </View>
                  ))}
                </View>
              ))}
              {!groups.size && <Text style={liteShared.body}>{t('common.empty')}</Text>}
            </View>

            <Text style={liteShared.sectionTitle}>{t('hotels.detail.nearby.title')}</Text>
            {nearby.map(({ stops, image }, index) => (
              <View key={index} style={liteShared.card}>
                {image && stops.length !== 1 && <Image source={image} style={styles.nearbyCover} />}
                {stops.map((stop, i) => (
                  <View key={i} style={liteShared.row}>
                    {image && stops.length === 1 ? <Image source={image} style={styles.photo} /> : (
                      <View style={styles.pin}><HomeIcon name={stop.icon} size={24} color={colors.primary} /></View>
                    )}
                    <View style={liteShared.flexCol}>
                      {!!stop.name && <Text style={liteShared.itemTitle}>{stop.name}</Text>}
                      {!!stop.meta && <Text style={liteShared.body}>{stop.meta}</Text>}
                    </View>
                  </View>
                ))}
              </View>
            ))}
            {!nearby.length && <Text style={liteShared.body}>{t('common.empty')}</Text>}

            {/* 评价摘要:整块点进 Reviews 页 */}
            <View style={liteShared.card}>
              <Text style={liteShared.sectionTitle}>{t('hotels.detail.tabs.reviews')}</Text>

              <View style={liteShared.row}>
                <Text style={styles.score}>{reviewScore}</Text>
                <Text style={liteShared.body}>
                  {t('hotels.detail.reviews.basedOn', {
                    reviews: reviewTotal.toLocaleString(i18n.language),
                  })}
                </Text>
              </View>

              {dimensionRows(detail.reviewSummary?.dimensions ?? {}).map((row) => (
                <View key={row.key} style={styles.scoreRow}>
                  <Text style={[liteShared.body, styles.scoreLabel]}>
                    {t(`hotels.detail.reviews.dimensions.${row.key}`)}
                  </Text>
                  <View style={styles.bar}>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${(row.score / DETAIL_REVIEW_SUMMARY.scoreMax) * 100}%` },
                      ]}
                    />
                  </View>
                  <Text style={styles.scoreValue}>{row.score.toFixed(1)}</Text>
                </View>
              ))}

              <Pressable
                style={({ pressed }) => [styles.reviewCta, pressed && liteShared.pressed]}
                onPress={() => navigation.navigate('HotelReviewsLite', { id: detail.id })}
              >
                <Text style={styles.reviewCtaText}>{t('hotels.detail.reviews.readAll')}</Text>
              </Pressable>

              <LiteAiSummary />
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>

      <LiteDetailBottomBar
        priceFrom={detail.minPrice}
        priceCode={detail.currency}
        onPress={() => navigation.navigate('HotelDetailLite', { id: detail.id })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  /* 底栏是绝对定位的,给滚动区留出它的高度 */
  mainWithBar: { gap: 24, paddingBottom: LITE_DETAIL_BAR_HEIGHT },
  noPhoto: { height: 76, backgroundColor: colors.softBlue },
  back: {
    position: 'absolute', top: 16, left: 16, padding: 8, borderRadius: 24, backgroundColor: 'rgba(0,0,0,0.35)',
  },
  stars: { position: 'absolute', top: 24, right: 16, flexDirection: 'row', gap: 4 },
  location: { flexWrap: 'wrap', gap: 8 },
  locationTitle: { color: colors.primary },
  group: { gap: 16 },
  nearbyCover: { width: '100%', height: 128, borderRadius: 12 },
  photo: { width: 68, height: 68, borderRadius: 12 },
  pin: {
    width: 52, height: 52, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.pageBg, borderRadius: 26,
  },

  score: { fontFamily: fonts.interBold, fontSize: 40, lineHeight: 48, color: colors.primary },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  scoreLabel: { width: 110 },
  bar: { flex: 1, height: 8, borderRadius: 999, backgroundColor: colors.softBlue },
  barFill: { height: 8, borderRadius: 999, backgroundColor: colors.primary },
  scoreValue: {
    width: 40,
    textAlign: 'right',
    fontFamily: fonts.interSemi,
    fontSize: 16,
    lineHeight: 24,
    color: colors.heading,
  },
  reviewCta: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  reviewCtaText: { fontFamily: fonts.interSemi, fontSize: 20, lineHeight: 24, color: colors.primary },
});

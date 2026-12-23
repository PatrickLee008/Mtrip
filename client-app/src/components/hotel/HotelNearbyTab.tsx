/**
 * 酒店详情 · Nearby Attraction 页签(Figma M-Trip / Hotel Details Location 222:2910)
 *
 * 结构:
 *   标题行  Nearby Location(Outfit 600/24)+ 右「Get Directions」Inter 700/16 主色 + 15px 右上箭头
 *   首图    370x256 圆角 32，使用商户发布的第一组图片
 *   交通卡  白底 / `--secondary` 描边 / 圆角 32 / padding 25 / gap 24,每条 48 圆底图标 + 名称 + 耗时
 *   景点卡  横滑,每张 min-width 280、白底描边圆角 32、padding 25,左 64 缩略图 + 名称/距离
 */

import type { TFunction } from 'i18next';
import React from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/common/LocalizedText';
import { useTranslation } from 'react-i18next';

import { TEMP_ATTRACTION_COVERS, TEMP_NEARBY_MAP } from '@/assets/tempImages';
import type { GoodsDetail } from '@/types/models';
import { resolveMediaUri } from '@/utils/media';
import { hotelInfoIcon } from './hotelInfoIcons';
import HomeIcon from '@/components/home/HomeIcon';
import { detailShared } from '@/components/hotel/detailShared';
import { PAGE_PADDING, colors, radius, shadows } from '@/config/theme';
import { fonts } from '@/config/typography';
import { DETAIL_ATTRACTIONS, DETAIL_TRANSPORT } from '@/screens/hotel/detailDemo';

/** 设计稿交通图标底:主色徽章底 #1F4ED3 叠 10% */
const ICON_BG = 'rgba(31, 78, 211, 0.1)';
/** 设计稿景点卡名称/说明用的深色与灰色 */
const CARD_TITLE_COLOR = '#061C34';
const CARD_META_COLOR = '#585F6A';

interface Props {
  detail?: GoodsDetail;
  onComingSoon: () => void;
}

export function nearbyCards(detail: GoodsDetail | undefined, t: TFunction) {
  return (detail?.nearbyAttractions ?? [])
    .filter(card => card.status !== false)
    .map(card => ({
      uri: resolveMediaUri(card.image),
      stops: (card.stops?.length ? card.stops : [card]).filter(stop => stop.name || stop.distance || stop.travelTime),
    }))
    .filter(card => card.uri || card.stops.length)
    .map(({ uri, stops }, index) => ({
      image: uri ? { uri } : null,
      stops: stops.map(stop => {
        const mode = stop.travelMode
          ? t('hotels.detail.nearby.modes.' + stop.travelMode, { defaultValue: stop.travelMode }) : '';
        const time = stop.travelTime && [stop.travelTime, mode].filter(Boolean).join(' ');
        const meta = index === 0 && time && stop.distance
          ? time + ' (' + stop.distance + ')' : [stop.distance, time].filter(Boolean).join(' • ');
        return { name: stop.name, icon: hotelInfoIcon(stop.name ?? '', stop.icon, 'location'), meta };
      }),
    }));
}

export default function HotelNearbyTab({ detail, onComingSoon }: Props) {
  const { t } = useTranslation();

  const [first, ...more] = nearbyCards(detail, t);
  const cover = detail ? first?.image : TEMP_NEARBY_MAP;
  const stops = detail ? first?.stops ?? [] : DETAIL_TRANSPORT.map(item => ({
    icon: item.icon,
    name: t(`hotels.detail.nearby.transport.${item.key}.name`),
    meta: t(`hotels.detail.nearby.transport.${item.key}.time`),
  }));
  const attractions = detail ? more : DETAIL_ATTRACTIONS.map(key => ({
    image: TEMP_ATTRACTION_COVERS[key],
    stops: [{
      name: t(`hotels.detail.nearby.attractions.${key}.name`),
      meta: t(`hotels.detail.nearby.attractions.${key}.meta`),
    }],
  }));
  const destination = detail?.latitude && detail.longitude
    ? [detail.latitude, detail.longitude].join(',') : detail?.address;
  const directions = () => {
    if (!destination) return onComingSoon();
    Linking.openURL('https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(destination))
      .catch(onComingSoon);
  };

  return (
    <View style={styles.root}>
      <View style={styles.head}>
        <Text style={detailShared.sectionTitle}>{t('hotels.detail.nearby.title')}</Text>
        {(!detail || !!destination) && (
          <Pressable style={styles.directions} onPress={directions} accessibilityRole="link" hitSlop={8}>
            <Text style={styles.directionsText}>{t('hotels.detail.nearby.getDirections')}</Text>
            <HomeIcon name="arrowUpRight" size={15} color={colors.primary} />
          </Pressable>
        )}
      </View>
      {detail && !first && <Text style={detailShared.body}>{t('common.empty')}</Text>}
      {!!cover && <Image source={cover} style={styles.map} resizeMode="cover" />}
      {stops.length > 0 && (
        <View style={styles.transportCard}>
          {stops.map((stop, index) => (
            <View key={index} style={styles.transportRow}>
              <View style={styles.transportIcon}>
                <HomeIcon name={stop.icon} size={stop.icon === 'temple' ? 22 : 20} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                {!!stop.name && <Text style={styles.cardTitle}>{stop.name}</Text>}
                {!!stop.meta && <Text style={styles.cardMeta}>{stop.meta}</Text>}
              </View>
            </View>
          ))}
        </View>
      )}
      {attractions.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.attractionScroll}
          contentContainerStyle={styles.attractionRow}
        >
          {attractions.map((card, index) => (
            <View key={index} style={styles.attractionCard}>
              {!!card.image && <Image source={card.image} style={styles.attractionThumb} resizeMode="cover" />}
              <View style={styles.attractionText}>
                {card.stops.map((stop, i) => (
                  <View key={i}>
                    {!!stop.name && <Text style={styles.attractionName}>{stop.name}</Text>}
                    {!!stop.meta && <Text style={styles.cardMeta}>{stop.meta}</Text>}
                  </View>
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 24 },
  head: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' },

  directions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  directionsText: {
    fontFamily: fonts.interBold,
    fontSize: 16,
    lineHeight: 24,
    color: colors.primary,
    textAlign: 'center',
  },

  map: {
    height: 256, borderRadius: 24, overflow: 'hidden',
    ...(Platform.OS === 'web' ? { filter: 'grayscale(100%)' } : {}),
  },

  transportCard: {
    gap: 24,
    padding: 25,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.softBlue,
    backgroundColor: colors.card,
    ...shadows.subtle,
  },
  transportRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  transportIcon: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    backgroundColor: ICON_BG,
  },
  cardTitle: {
    fontFamily: fonts.interBold,
    fontSize: 16,
    lineHeight: 24,
    color: CARD_TITLE_COLOR,
  },
  cardMeta: {
    fontFamily: fonts.interSemi,
    fontSize: 12,
    lineHeight: 16,
    color: CARD_META_COLOR,
  },

  /* 横滑条要铺满整宽:内容有 16 的横向内边距,这里负一个页面内边距再补回去 */
  attractionScroll: { marginHorizontal: -PAGE_PADDING },
  attractionRow: { flexDirection: 'row', gap: 16, paddingHorizontal: PAGE_PADDING },
  attractionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    width: 280,
    minHeight: 130,
    padding: 25,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.softBlue,
    backgroundColor: colors.card,
    ...shadows.subtle,
  },
  attractionThumb: {
    width: 64,
    height: 64,
    borderRadius: 8,
    backgroundColor: '#DDE9FF',
  },
  attractionText: { flex: 1, gap: 8 },
  attractionName: {
    fontFamily: fonts.interBold,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: CARD_TITLE_COLOR,
  },
});

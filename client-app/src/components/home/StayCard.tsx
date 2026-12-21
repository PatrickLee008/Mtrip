/**
 * 酒店特惠卡(设计稿 08):300x290 r32 #FFF
 * 封面 298x176 + 收藏心 + 名称/评分 + 地址 + 起价//晚 + PREFERRED 徽章
 * 数据来自 goods-service 列表行(GoodsItem,snake_case 直出)
 */

import React from 'react';
import { Pressable, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { LocalizedText as Text } from '@/components/common/LocalizedText';
import { useTranslation } from 'react-i18next';

import HomeIcon from '@/components/home/HomeIcon';
import CoverImage from '@/components/home/CoverImage';
import PriceText from '@/components/business/PriceText';
import { colors, radius } from '@/config/theme';
import { fonts, text } from '@/config/typography';
import type { GoodsItem } from '@/types/models';

export const STAY_CARD_WIDTH = 300;
const COVER_WIDTH = STAY_CARD_WIDTH - 2;

interface Props {
  goods: GoodsItem;
  /** goods.cover_image 为空时的本地兜底图(设计稿临时素材) */
  coverSource?: ImageSourcePropType;
  onPress: (goods: GoodsItem) => void;
  /** 已收藏 = 实心心。首页等纯展示位不传,保持设计稿的空心 */
  favorite?: boolean;
  /** 传了心形才可点(「我的精选」的收藏列表用它取消收藏);不传就只是装饰 */
  onToggleFavorite?: () => void;
}

export default function StayCard({
  goods,
  coverSource,
  onPress,
  favorite = false,
  onToggleFavorite,
}: Props) {
  const { t } = useTranslation();
  // 首页 Hotel Promotion 的行来自酒店排行/可搜索酒店(MarketplaceReader),只有 property_name
  const name = goods.goods_name || goods.property_name || '';
  const rating = Number(favorite ? goods.rating : goods.star_level);
  const heartIcon = (
    <HomeIcon name={favorite ? 'heartFilled' : 'heart'} size={14} color="#FFFFFF" />
  );
  return (
    <Pressable
      style={({ pressed }) => [styles.card, goods.available === false && { backgroundColor: '#EBEBEB', opacity: 0.7 }, pressed && styles.pressed]}
      onPress={goods.available === false ? undefined : () => onPress(goods)}
    >
      <View style={styles.coverWrap}>
        <CoverImage
          uri={goods.cover_image}
          fallback={coverSource}
          width={COVER_WIDTH}
          height={176}
          label={name}
        />
        {onToggleFavorite ? (
          <Pressable
            style={({ pressed }) => [styles.heart, pressed && styles.pressed]}
            onPress={onToggleFavorite}
            hitSlop={8}
          >
            {heartIcon}
          </Pressable>
        ) : (
          <View style={styles.heart}>{heartIcon}</View>
        )}
      </View>
      <View style={styles.body}>
        <View style={styles.row}>
          <Text style={[text.cardTitle, styles.name]} numberOfLines={1}>
            {name}
          </Text>
          {rating > 0 ? (
            <View style={styles.rating}>
              <HomeIcon name={favorite ? 'star' : 'diamond'} size={favorite ? 15 : 12} color={favorite ? colors.warning : colors.primary} />
              <Text style={[styles.ratingText, favorite && styles.savedRating]}>{rating.toFixed(1)}</Text>
            </View>
          ) : null}
        </View>
        {goods.available === false && <Text>{t('myPick.savedHotels.unavailable')}</Text>}
        {goods.address ? (
          <View style={styles.row}>
            <HomeIcon name="location" size={14} color={colors.body} />
            <Text style={[text.meta, styles.address]} numberOfLines={1}>
              {goods.address}
            </Text>
          </View>
        ) : null}
        {goods.available !== false && <StayPrice goods={goods} saved={favorite} />}
      </View>
    </Pressable>
  );
}

export function StayPrice({ goods, saved }: { goods: GoodsItem; saved?: boolean }) {
  const { t } = useTranslation();
  if (!(goods.minPrice > 0) && goods.is_recommend !== 1) return null;
  return (
    <View style={[styles.row, styles.priceWrap]}>
      {goods.minPrice > 0 ? (
        <View style={styles.priceRow}>
          <PriceText amount={goods.minPrice} currency={goods.currency} style={saved ? styles.savedPrice : undefined} />
          <Text style={styles.perNight}>{t('home.stays.perNight')}</Text>
        </View>
      ) : (
        <View />
      )}
      {goods.is_recommend === 1 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{t('home.stays.preferred')}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  priceWrap: { flexWrap: 'wrap', gap: 4 },
  card: {
    width: STAY_CARD_WIDTH,
    borderRadius: radius.card,
    /* 设计稿 1px --secondary 描边;coverWrap 的 margin:1 就是给它让位 */
    borderWidth: 1,
    borderColor: colors.softBlue,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  pressed: { opacity: 0.92 },
  coverWrap: { width: COVER_WIDTH, height: 176, margin: 1 },
  heart: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  body: { paddingHorizontal: 16, paddingVertical: 12, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  name: { flex: 1, marginRight: 8 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  savedRating: { fontFamily: fonts.inter, fontSize: 16, lineHeight: 24 },
  savedPrice: { color: colors.primary, fontFamily: fonts.interSemi, fontSize: 16, fontWeight: '600' },
  ratingText: { fontFamily: fonts.interSemi, fontSize: 12, color: colors.cardTitle },
  address: { flex: 1, marginLeft: 4 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline' },
  perNight: { marginLeft: 2, fontFamily: fonts.inter, fontSize: 12, color: colors.muted },
  badge: {
    borderRadius: 999,
    backgroundColor: colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  badgeText: { fontFamily: fonts.interBold, fontSize: 10, lineHeight: 15, color: '#FFFFFF' },
});

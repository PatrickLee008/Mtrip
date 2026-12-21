/**
 * 酒店详情 · Amenities 页签(Figma M-Trip / Hotel Details Amenities 222:2539)
 *
 * 三张卡,自上而下:
 *   01 Amenities 222:2705    卡内 gap 32;分组标题 Inter 700/12 大写 letterSpacing 1.2 #204DDA,
 *                            条目 图标 + Inter 400/16 #0B1C30,条目间距 16、组间距 24
 *   02 Stay Longer, Save More 1695:6754  标题 Inter 700/16 `--text-2`;每档「N Nights」左、折扣右(主色),
 *                            当前档满不透明,其余档设计稿是 50% 透明度
 *   03 Long Stay Benefits 1695:6794      同一张壳,每行 20px 勾 + Inter 500/14(设计稿有三条用粗体)
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/common/LocalizedText';
import { useTranslation } from 'react-i18next';

import { hotelInfoIcon } from './hotelInfoIcons';
import type { GoodsDetail, HotelAmenity } from '@/types/models';
import HomeIcon, { type HomeIconName } from '@/components/home/HomeIcon';
import { detailShared } from '@/components/hotel/detailShared';
import { colors } from '@/config/theme';
import { fonts } from '@/config/typography';
import { DETAIL_AMENITY_GROUPS } from '@/screens/hotel/detailDemo';

/** 设计稿分组标题与条目文字用的是这一版深蓝/近黑,不是通用的 heading */
const GROUP_TITLE_COLOR = '#204DDA';
const ITEM_TEXT_COLOR = '#0B1C30';

// 同一列的图标按原型各自的长宽比绘制，名称起点固定。
const amenitySizes = new Map<HomeIconName, { width: number; height: number }>(
  DETAIL_AMENITY_GROUPS.flatMap(group => group.items.map(item => [item.icon, item] as const)),
);

export default function HotelAmenitiesTab({ detail, tiers = [], activeRate }: {
  detail?: GoodsDetail;
  tiers?: { minNights: number; rate: number }[];
  activeRate?: number;
}) {
  const { t } = useTranslation();

  const groups = new Map<string, HotelAmenity[]>();
  const amenities: HotelAmenity[] = detail
    ? detail.amenities ?? (detail.facilities ?? []).map(name => ({ name }))
    : DETAIL_AMENITY_GROUPS.flatMap(group => group.items.map(item => ({
        name: t(`hotels.detail.amenityList.${item.key}`), category: group.key, icon: item.icon,
      })));
  for (const item of amenities) {
    if (!item.name || item.enabled === false) continue;
    const key = item.category === 'essential' || !item.category ? 'essentials' : item.category;
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }

  return (
    <View style={styles.root}>
      <View style={[detailShared.panel, styles.amenityPanel]}>
        <Text style={[detailShared.panelTitleDark, styles.amenityTitle]}>
          {t('hotels.detail.tabs.amenities')}
        </Text>
        {groups.size === 0 && <Text style={detailShared.body}>{t('common.empty')}</Text>}
        <View style={styles.groups}>
          {Array.from(groups, ([key, items]) => (
            <View key={key} style={styles.group}>
              <Text style={styles.groupTitle}>
                {t('hotels.detail.amenityGroups.' + key, { defaultValue: key })}
              </Text>
              <View style={styles.groupList}>
                {items.map((item, index) => {
                  const icon = hotelInfoIcon(item.name, item.icon);
                  const size = amenitySizes.get(icon);
                  return (
                    <View key={index} style={styles.item}>
                      <View style={styles.icon}>
                        <HomeIcon name={icon} width={size?.width} height={size?.height} color={colors.primary} />
                      </View>
                      <View style={styles.copy}>
                        <Text style={styles.itemText}>{item.name}</Text>
                        {!!item.description && <Text style={styles.description}>{item.description}</Text>}
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      </View>

      {tiers.length > 0 ? (
        <View style={[detailShared.panel, styles.listPanel]}>
          <Text style={styles.listTitle}>{t('hotels.stayLonger')}</Text>
          {tiers.map((tier, index) => (
            <View key={index} style={[styles.tierRow, activeRate !== undefined && tier.rate !== activeRate && styles.tierDim]}>
              <Text style={styles.tierNights}>{t('hotels.nights', { nights: tier.minNights })}</Text>
              <Text style={styles.tierPercent}>{tier.rate}%</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 24 },

  amenityPanel: { gap: 32 },
  amenityTitle: { width: '100%' },
  groups: { gap: 24 },
  group: { gap: 24 },
  icon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1 },
  description: { fontFamily: fonts.inter, fontSize: 14, lineHeight: 20, color: colors.textSoft },
  groupTitle: {
    fontFamily: fonts.interBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 1.2,
    color: GROUP_TITLE_COLOR,
    textTransform: 'uppercase',
  },
  groupList: { gap: 16 },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  itemText: {
    fontFamily: fonts.inter,
    fontSize: 16,
    lineHeight: 24,
    color: ITEM_TEXT_COLOR,
  },

  listPanel: { gap: 16 },
  listTitle: {
    fontFamily: fonts.interBold,
    fontSize: 16,
    lineHeight: 24,
    color: colors.textSoft,
  },

  /* 设计稿每行左侧还留了 4px 内缩(Label:margin) */
  tierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 4,
  },
  tierDim: { opacity: 0.5 },
  tierNights: {
    fontFamily: fonts.interSemi,
    fontSize: 16,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: colors.heading,
  },
  tierPercent: {
    fontFamily: fonts.interSemi,
    fontSize: 16,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: colors.primary,
  },

  benefitRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 4 },
  benefitText: {
    fontFamily: fonts.interMedium,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: colors.heading,
  },
  benefitStrong: { fontFamily: fonts.interBold },
});

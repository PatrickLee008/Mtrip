import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { LocalizedText as Text } from '@/components/common/LocalizedText';
import HomeIcon from '@/components/home/HomeIcon';
import type { hotelHighlights } from '@/components/hotel/hotelInfoIcons';
import { colors } from '@/config/theme';
import { fonts } from '@/config/typography';

export type HotelHighlights = ReturnType<typeof hotelHighlights>;

/** 酒店有早餐服务不等于房费含早，两张卡都把酒店设施单独标出。 */
export default function LiteHotelHighlights({ items }: { items: HotelHighlights }) {
  const { t } = useTranslation();
  if (!items.length) return null;
  return (
    <View style={styles.group}>
      <Text style={styles.heading}>{t('hotels.lite.room.hotelAmenities')}</Text>
      <View style={styles.list}>
        {items.map(({ label, icon }) => (
          <View key={label} style={styles.item}>
            <HomeIcon name={icon} size={16} color={colors.textSoft} />
            <Text style={styles.label}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 4 },
  heading: { fontFamily: fonts.interSemi, fontSize: 14, lineHeight: 20, color: colors.heading },
  list: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 6 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  label: { flexShrink: 1, fontFamily: fonts.interMedium, fontSize: 14, lineHeight: 20, color: colors.textSoft },
});

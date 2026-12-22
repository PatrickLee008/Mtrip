import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { LocalizedText as Text } from '@/components/common/LocalizedText';
import { parseDateKey } from '@/components/hotel/booking/bookingFormat';
import HomeIcon from '@/components/home/HomeIcon';
import { colors } from '@/config/theme';
import { fonts } from '@/config/typography';
import { priceCurrency } from '@/components/hotel/hotelPricing';
import { useSiteStore } from '@/store/siteStore';
import type { GoodsSku } from '@/types/models';
import { formatCalendarDate, formatMoney } from '@/utils/format';

/** 与房卡使用同一次报价，避免再次查日历时库存、价格或公民价已变化。 */
export default function NightlyRates({ room }: { room: GoodsSku }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const currency = useSiteStore(s => priceCurrency(room.currency, s.currency));
  const rates = room.stay_rates;
  if (!rates || rates.length < 2 || room.stay_total_price == null) return null;

  const close = () => setOpen(false);
  return (
    <>
      <Pressable style={styles.link} onPress={() => setOpen(true)} accessibilityRole="button" hitSlop={4}>
        <HomeIcon name="calendar" size={16} color={colors.primary} />
        <Text style={styles.linkText}>{t('hotels.detail.rooms.viewRates')}</Text>
      </Pressable>
      {open && (
        <Modal transparent animationType="fade" onRequestClose={close}>
          <View style={styles.overlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={close} />
            <View style={[styles.sheet, { paddingBottom: 20 + insets.bottom }]}>
              <View style={styles.header}>
                <Text style={styles.title}>{room.room_name || t('hotels.detail.rooms.viewRates')}</Text>
                <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('common.cancel')}>
                  <HomeIcon name="close" size={18} color={colors.heading} />
                </Pressable>
              </View>
              <Text style={styles.note}>{t('hotels.detail.rooms.rateNote')}</Text>
              <ScrollView style={styles.scroll}>
                {rates.map(({ date, price }) => {
                  const label = formatCalendarDate(parseDateKey(date), i18n.language, {
                    weekday: 'short', month: 'short', day: 'numeric',
                  });
                  return (
                    <View key={date} style={styles.row}>
                      <Text style={styles.text}>{label}</Text>
                      <Text style={styles.amount}>{formatMoney(price, currency)}</Text>
                    </View>
                  );
                })}
              </ScrollView>
              <View style={styles.row}>
                <Text style={styles.amount}>{t('hotels.detail.rooms.roomSubtotal')}</Text>
                <Text style={styles.amount}>{formatMoney(room.stay_total_price, currency)}</Text>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 32 },
  linkText: { flexShrink: 1, color: colors.primary, fontFamily: fonts.interSemi, fontSize: 14 },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 12, maxHeight: '85%' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, fontFamily: fonts.interBold, fontSize: 18, color: colors.heading },
  note: { fontFamily: fonts.inter, fontSize: 14, lineHeight: 21, color: colors.muted },
  scroll: { flexShrink: 1, borderBottomWidth: 1, borderBottomColor: colors.softBlue },
  row: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, paddingVertical: 8 },
  text: { fontFamily: fonts.inter, fontSize: 15, color: colors.heading },
  amount: { fontFamily: fonts.interSemi, fontSize: 15, color: colors.heading },
});

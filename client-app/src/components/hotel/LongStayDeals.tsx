import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';

import { fetchLongStayDeals, type LongStayDeal } from '@/api/goods';
import { LocalizedText as Text } from '@/components/common/LocalizedText';
import { nightsBetween, type DateRangeValue } from '@/components/hotel/DatePickerSheet';
import { colors, radius, shadows } from '@/config/theme';
import { fonts } from '@/config/typography';
import { useSiteStore } from '@/store/siteStore';

const MIN_NIGHTS = 7;
type Props = { range: DateRangeValue; lite?: boolean };

export function LongStayLabel({ range, lite }: Props) {
  const { t } = useTranslation();
  if (nightsBetween(range.checkIn, range.checkOut) < MIN_NIGHTS) return null;
  return (
    <Text style={[styles.label, lite && styles.large]} accessibilityLiveRegion="polite">
      {t('hotels.longStay.label')}
    </Text>
  );
}

/** Informational only. Search, booking and payment never receive the advertised maximum. */
export default function LongStayDeals({ range, lite }: Props) {
  const { t } = useTranslation();
  const siteId = useSiteStore((s) => s.siteId);
  const nights = nightsBetween(range.checkIn, range.checkOut);
  const [snapshot, setSnapshot] = useState<{ siteId: number; nights: number; tiers: LongStayDeal[] }>();

  useFocusEffect(useCallback(() => {
    let current = true;
    fetchLongStayDeals(nights).then(({ tiers }) => {
      if (!current) return;
      const valid = tiers.filter(({ minNights, rate }) =>
        Number.isInteger(minNights) && minNights >= MIN_NIGHTS && Number.isFinite(rate) && rate > 0 && rate < 100,
      );
      setSnapshot({ siteId, nights, tiers: valid });
    }).catch(() => {
      // Older services may not have this optional endpoint. Keep search available.
      if (current) setSnapshot(undefined);
    });
    return () => { current = false; };
  }, [siteId, nights]));

  if (!snapshot || snapshot.siteId !== siteId || snapshot.nights !== nights || !snapshot.tiers.length) return null;
  const ready = nights >= MIN_NIGHTS && snapshot.tiers.some((tier) => tier.active);
  return (
    <View style={styles.card}>
      <Text style={[styles.heading, lite && styles.large, !ready && styles.dim]}>
        {t('hotels.stayLonger')}
      </Text>
      {snapshot.tiers.map(({ minNights, rate, active }) => {
        const highlighted = ready && active && nights >= minNights;
        return (
          <View key={minNights} style={[styles.row, !highlighted && styles.dim]} accessible>
            <Text style={[styles.nights, lite && styles.large]}>{t('hotels.nights', { nights: minNights })}</Text>
            <Text style={[styles.rate, lite && styles.large, highlighted && styles.highlight]}>
              {t('hotels.longStay.upTo', { percent: rate })}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    alignSelf: 'center', marginTop: -10, fontFamily: fonts.interSemi, fontSize: 13,
    color: colors.primary, textAlign: 'center',
  },
  card: {
    padding: 24, gap: 14, borderRadius: radius.card, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: '#E6EEFF', ...shadows.card,
  },
  heading: { color: colors.body, fontSize: 16, fontFamily: fonts.interBold },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  nights: { color: colors.body, fontSize: 16, fontFamily: fonts.interSemi },
  rate: { color: colors.primary, fontFamily: fonts.inter, fontSize: 14, textAlign: 'right' },
  highlight: { fontFamily: fonts.interBold },
  large: { fontSize: 19 },
  dim: { opacity: 0.55 },
});

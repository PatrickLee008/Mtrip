import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/common/LocalizedText';
import { useTranslation } from 'react-i18next';
import { colors } from '@/config/theme';
import { fonts } from '@/config/typography';
import type { LongStayQuote } from '@/types/models';
import { formatMoney } from '@/utils/format';

/** The quote covers all selected rooms for the entire stay. Never use the advertised rate here. */
export function longStayNightly(quote: LongStayQuote | null | undefined, rooms: number) {
  if (!quote || quote.nights < 1 || rooms < 1) return undefined;
  return quote.total / (quote.nights * rooms);
}

export default function LongStayPrice({ quote }: { quote: LongStayQuote }) {
  const { t, i18n } = useTranslation();
  return (
    <View style={styles.panel}>
      <Text style={styles.label}>{t('hotels.longStay.offer', { percent: quote.rate })}</Text>
      <View style={styles.amounts}>
        <Text style={styles.original}>{formatMoney(quote.original, quote.currency, i18n.language)}</Text>
        <Text style={styles.price}>{formatMoney(quote.total, quote.currency, i18n.language)}</Text>
      </View>
      <Text style={styles.label}>{t('hotels.longStay.saved', {
        amount: formatMoney(quote.discount, quote.currency, i18n.language), nights: quote.nights,
      })}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.tintBg, borderRadius: 12, padding: 10, gap: 4 },
  amounts: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  label: { fontFamily: fonts.inter, color: colors.primary },
  original: { color: colors.muted, textDecorationLine: 'line-through' },
  price: { fontFamily: fonts.interSemi, color: colors.body },
});

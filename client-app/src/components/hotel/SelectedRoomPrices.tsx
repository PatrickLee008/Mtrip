import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { LocalizedText as Text } from '@/components/common/LocalizedText';
import { colors } from '@/config/theme';
import { fonts } from '@/config/typography';
import type { useRoomSelection } from '@/screens/hotel/useRoomSelection';
import { formatMoney } from '@/utils/format';

export default function SelectedRoomPrices({ lines, amounts, discount, currency }: ReturnType<typeof useRoomSelection>) {
  const { t } = useTranslation();
  return (
    <>
      {lines.map((item, i) => (
        <View key={item.roomKey} style={styles.row}>
          <Text style={styles.label}>
            {t('hotels.booking.payment.roomItem', { room: item.name, count: item.quantity })}
          </Text>
          <Text style={styles.amount}>{formatMoney(amounts[i], currency)}</Text>
        </View>
      ))}
      {discount > 0 && (
        <View style={styles.row}>
          <Text style={styles.label}>{t('hotels.booking.review.longStayDiscount')}</Text>
          <Text style={styles.amount}>−{formatMoney(discount, currency)}</Text>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 4 },
  label: { maxWidth: '100%', fontFamily: fonts.inter, fontSize: 16, lineHeight: 24, color: colors.textSoft },
  amount: { marginLeft: 'auto', fontFamily: fonts.interSemi, fontSize: 16, lineHeight: 24, color: colors.heading },
});

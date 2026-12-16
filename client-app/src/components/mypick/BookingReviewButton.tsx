import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { colors, radius } from '@/config/theme';
import { fonts } from '@/config/typography';
import type { RootStackParamList } from '@/navigation/types';
import type { MyPickBooking } from '@/screens/mypick/useMyPickData';

export default function BookingReviewButton({ review, lite }: {
  review: NonNullable<MyPickBooking['review']>;
  lite?: boolean;
}) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: review.reviewed }}
      disabled={review.reviewed}
      onPress={() => navigation.navigate('WriteReview', { orderId: review.orderId })}
      style={({ pressed }) => [styles.action, (pressed || review.reviewed) && styles.dim]}
    >
      <Text style={[styles.label, lite && styles.large]}>{t('myPick.booking.review')}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  action: {
    flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center',
    borderRadius: radius.btn, borderWidth: 1, borderColor: colors.primary,
  },
  dim: { opacity: 0.45 },
  label: { fontFamily: fonts.interMedium, fontSize: 14, color: colors.primary, textAlign: 'center' },
  large: { fontSize: 20 },
});

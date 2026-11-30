import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import HomeIcon from '@/components/home/HomeIcon';
import MorePageLayout from '@/components/more/MorePageLayout';
import { moreShared } from '@/components/more/moreShared';
import { colors } from '@/config/theme';
import { vibration, type VibrationStrength } from '@/utils/vibration';

const levels: VibrationStrength[] = ['light', 'medium', 'strong'];

export default function VibrationScreen() {
  const { t } = useTranslation();
  const [strength, setStrength] = useState(() => vibration?.strength() ?? 'medium');
  const capability = vibration?.capability() ?? 'none';

  function select(level: VibrationStrength) {
    vibration?.setStrength(level);
    setStrength(level);
  }

  return (
    <MorePageLayout title={t('more.vibration.title')}>
      <View style={[moreShared.panel, styles.panel]}>
        {capability === 'adjustable' ? levels.map((level) => (
          <Pressable key={level} accessibilityRole="radio" accessibilityState={{ checked: strength === level }}
            onPress={() => select(level)} style={styles.option}>
            <Text style={moreShared.body}>{t(`more.vibration.${level}`)}</Text>
            <HomeIcon name={strength === level ? 'checkboxIndeterminate' : 'checkbox'} size={20} color={colors.primary} />
          </Pressable>
        )) : <Text style={moreShared.body}>{t(`more.vibration.${capability}`)}</Text>}
        {capability !== 'none' && (
          <Pressable accessibilityRole="button" style={({ pressed }) => [moreShared.cta, pressed && moreShared.pressed]}
            onPress={() => vibration?.test()}>
            <Text style={moreShared.ctaText}>{t('more.vibration.test')}</Text>
          </Pressable>
        )}
      </View>
    </MorePageLayout>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 16 },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16,
    borderRadius: 12, borderWidth: 1, borderColor: colors.softBlue },
});

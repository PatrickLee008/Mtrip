import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { LocalizedText as Text, LocalizedTextInput as TextInput } from '@/components/common/LocalizedText';
import HomeIcon from '@/components/home/HomeIcon';
import { NRC_TOWNSHIPS, NRC_TYPES } from '@/config/nrcTownships';
import { colors } from '@/config/theme';
import { FormLabel } from './FormField';
import { bookingShared, PLACEHOLDER } from './bookingShared';
import SelectSheet from './SelectSheet';

type Part = 'region' | 'town' | 'type';
export interface NrcValue { region: string; town: string; type: string; digits: string }
export const EMPTY_NRC: NrcValue = { region: '', town: '', type: '', digits: '' };

export function nrcNumber({ region, town, type, digits }: NrcValue) {
  // 编辑时不回填脱敏号码。四段均未触碰时，沿用旧号码。
  return region || town || type || digits ? region + '/' + town + '(' + type + ')' + digits : '';
}

export default function NrcField({ value, onChange, required }: {
  value: NrcValue;
  onChange: (value: NrcValue) => void;
  required: boolean;
}) {
  const { t } = useTranslation();
  const [part, setPart] = useState<Part | null>(null);
  const labels = {
    region: t('user.profileSetup.step2.nrcState'),
    town: t('more.travelers.township'),
    type: t('more.travelers.nrcType'),
  };
  const choices = {
    region: Object.keys(NRC_TOWNSHIPS),
    town: NRC_TOWNSHIPS[value.region] ?? [],
    type: NRC_TYPES,
  };
  const selector = (key: Part) => (
    <Pressable accessibilityRole="button" accessibilityLabel={labels[key]}
      disabled={!choices[key].length} onPress={() => setPart(key)}
      style={[styles.box, key === 'town' && styles.wide, !choices[key].length && styles.disabled]}>
      <Text style={[bookingShared.controlText, styles.input, !value[key] && styles.placeholder]}>{value[key] || labels[key]}</Text>
      <HomeIcon name="caretDown" size={14} color={colors.textSoft} />
    </Pressable>
  );
  return (
    <View style={styles.field}>
      <FormLabel label={t('more.travelers.nrcNo')} required={required} />
      <View style={styles.row}>{selector('region')}{selector('town')}</View>
      <View style={styles.row}>
        {selector('type')}
        <View style={[styles.box, styles.wide]}>
          <TextInput style={[bookingShared.controlText, styles.input]} keyboardType="number-pad" maxLength={6}
            placeholder="123456" accessibilityLabel={t('more.travelers.nrcNo')} placeholderTextColor={PLACEHOLDER}
            value={value.digits} onChangeText={digits => onChange({ ...value, digits: digits.replace(/\D/g, '').slice(0, 6) })} />
        </View>
      </View>
      <SelectSheet visible={!!part} title={part ? labels[part] : ''}
        value={part ? value[part] : null}
        options={part ? choices[part].map(key => ({ key, label: key })) : []}
        onClose={() => setPart(null)}
        onSelect={key => {
          if (!part) return;
          onChange(part === 'region' && value.region !== key
            ? { ...value, region: key, town: '' } : { ...value, [part]: key });
        }} />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  box: {
    flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 4, padding: 10,
    borderRadius: 12, borderWidth: 1, borderColor: colors.softBlue, backgroundColor: colors.surface,
  },
  input: { flex: 1, minWidth: 0 },
  wide: { flex: 1.3 },
  disabled: { opacity: 0.6 },
  placeholder: { color: PLACEHOLDER },
});

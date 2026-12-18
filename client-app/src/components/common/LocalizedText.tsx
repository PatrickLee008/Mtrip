import React from 'react';
import { Text, TextInput, StyleSheet, type TextProps, type TextInputProps, type TextStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { fonts, fontWithFallback } from '@/config/typography';

const myanmarFamilies: Record<string, string> = {
  [fonts.inter]: 'NotoSansMyanmarRegular',
  [fonts.outfit]: 'NotoSansMyanmarRegular',
  [fonts.interMedium]: 'NotoSansMyanmarMedium',
  [fonts.interSemi]: 'NotoSansMyanmarSemiBold',
  [fonts.outfitSemi]: 'NotoSansMyanmarSemiBold',
  [fonts.interBold]: 'NotoSansMyanmarBold',
  [fonts.outfitBold]: 'NotoSansMyanmarBold',
};

function useLocalizedStyle(style: TextProps['style']) {
  const { i18n } = useTranslation();
  if (i18n.language !== 'my-MM') return style;
  const base: TextStyle = StyleSheet.flatten(style) ?? {};
  const defaultFamily = Number(base.fontWeight) >= 600 || base.fontWeight === 'bold'
    ? 'NotoSansMyanmarBold' : 'NotoSansMyanmarRegular';
  const fontFamily = myanmarFamilies[base.fontFamily ?? ''] ?? defaultFamily;
  // Leave room above and below the base glyph for stacked marks.
  return [style, {
    fontFamily: fontWithFallback(fontFamily),
    fontWeight: 'normal' as const,
    letterSpacing: 0,
    lineHeight: Math.max(base.lineHeight ?? 0, Math.ceil((base.fontSize ?? 14) * 1.65)),
  }];
}

export function LocalizedText({ style, ...props }: TextProps) {
  return <Text {...props} style={useLocalizedStyle(style)} />;
}

export function LocalizedTextInput({ style, ...props }: TextInputProps) {
  return <TextInput {...props} style={useLocalizedStyle(style)} />;
}

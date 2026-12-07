/**
 * 会员引导卡(设计稿 05):370x176 r32 #FEFEFE,礼物图标 + 说明 + 登录按钮
 * 已登录时由调用方隐藏
 */

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/common/LocalizedText';
import { useTranslation } from 'react-i18next';

import HomeIcon from '@/components/home/HomeIcon';
import { colors, radius, shadows } from '@/config/theme';
import { fonts, text } from '@/config/typography';

export default function MemberCard({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.card}>
      <View style={styles.titleRow}>
        <HomeIcon name="gift" size={20} color={colors.primary} />
        <Text style={[text.linkStrong, styles.title]}>{t('home.member.title')}</Text>
      </View>
      <Text style={text.subtitle}>{t('home.member.desc')}</Text>
      <Pressable style={({ pressed }) => [styles.btn, pressed && styles.pressed]} onPress={onPress}>
        <Text style={styles.btnText}>{t('home.member.action')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.card,
    /* 设计稿 1px --secondary 描边 + DS_AG 投影 */
    borderWidth: 1,
    borderColor: colors.softBlue,
    backgroundColor: colors.surface,
    padding: 24,
    gap: 8,
    ...shadows.card,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  title: { marginLeft: 12, flexShrink: 1 },
  /* 设计稿 884:1700 按钮靠右 */
  btn: {
    alignSelf: 'flex-end',
    height: 40,
    justifyContent: 'center',
    paddingHorizontal: 24,
    borderRadius: radius.btn,
    backgroundColor: colors.primary,
  },
  pressed: { opacity: 0.85 },
  btnText: { fontFamily: fonts.inter, fontSize: 16, lineHeight: 24, color: '#FFFFFF' },
});

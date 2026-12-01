import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import TabBarIcon from '@/components/common/TabBarIcon';
import MorePageLayout from '@/components/more/MorePageLayout';
import { colors } from '@/config/theme';
import type { RootStackParamList } from '@/navigation/types';

const tabs = { HomeTab: 'home', MyPickTab: 'myPick', PromotionsTab: 'promotions', MoreTab: 'more' } as const;

export default function AffiliateLayout({ title, children }: { title: string; children: React.ReactNode }) {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { t } = useTranslation();
  return <MorePageLayout title={title} footer={<View style={styles.bar}>
    {(Object.keys(tabs) as (keyof typeof tabs)[]).map(screen => <Pressable key={screen} accessibilityRole="tab"
      onPress={() => nav.navigate('MainTabs', { screen })} style={styles.tab}>
      <TabBarIcon name={screen} color={screen === 'MoreTab' ? colors.primary : colors.label} />
      <Text style={[styles.label, screen === 'MoreTab' && { color: colors.primary }]}>{t('tab.' + tabs[screen])}</Text>
    </Pressable>)}
  </View>}>{children}</MorePageLayout>;
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 20, paddingVertical: 8 },
  tab: { flex: 1, alignItems: 'center', gap: 4 }, label: { fontSize: 11, color: colors.label },
});

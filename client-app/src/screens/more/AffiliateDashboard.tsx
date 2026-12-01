import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import HomeIcon from '@/components/home/HomeIcon';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { affiliateSummary, type AffiliateSummary } from '@/api/affiliate';
import MorePageLayout from './AffiliateLayout';
import { moreShared } from '@/components/more/moreShared';
import { colors } from '@/config/theme';
import { fonts } from '@/config/typography';
import type { RootStackParamList } from '@/navigation/types';
import { useUserStore } from '@/store/userStore';
import { affiliateIcons } from './affiliateIcons';
import { useConsumerAffiliateAccess } from './useConsumerAffiliateAccess';

export const mmk = (v: number | string) => Number(v).toLocaleString() + ' MMK';

function Glyph({ name, size = 20 }: { name: keyof typeof affiliateIcons; size?: number }) {
  const glyph = affiliateIcons[name];
  return <Svg width={size} height={size} viewBox={glyph.viewBox}>{glyph.paths.map((d,i) => <Path key={i} d={d}
    fill={name === 'referral' || name === 'booking' ? colors.label : colors.primary} />)}</Svg>;
}

export function useAffiliateSummary() {
  const [summary, setSummary] = useState<AffiliateSummary>();
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  useFocusEffect(useCallback(() => {
    let live = true;
    setError(false);
    void affiliateSummary().then(data => { if (live) setSummary(data); }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [revision]));
  return { summary, error, reload: () => setRevision(value => value + 1) };
}

export function BalanceCard({ totals, onWithdraw }: { totals: AffiliateSummary['totals']; onWithdraw?: () => void }) {
  const { t } = useTranslation();
  return <View style={s.balance}>
    <View style={StyleSheet.absoluteFill} pointerEvents="none"><Svg height="100%" width="100%">
      <Defs><LinearGradient id="affiliateBlue" x1="0%" y1="0%" x2="100%" y2="100%"><Stop offset="0.4" stopColor="#204DDA" /><Stop offset="1" stopColor="#4169ED" /></LinearGradient></Defs>
      <Rect width="100%" height="100%" fill="url(#affiliateBlue)" /></Svg></View>
    <View style={s.menu}><View style={s.metric}><Text style={s.pale}>{t('affiliateProgram.available').toUpperCase()}</Text>
      <Text style={s.amount}>{Number(totals.available).toLocaleString()} <Text style={s.pale}>MMK</Text></Text></View>
      {onWithdraw ? <Pressable style={s.lightButton} onPress={onWithdraw}><Text style={s.link}>{t('affiliateProgram.withdraw')} →</Text></Pressable>
        : <View><Text style={s.pale}>{t('affiliateProgram.totalEarned')}</Text><Text style={s.white}>{mmk(totals.totalEarned)}</Text></View>}</View>
    <View style={s.balanceRow}>{(['pending','held','withdrawn'] as const).map(key => <View key={key} style={s.metric}>
      <Text style={s.pale}>{t('affiliateProgram.' + key)}</Text><Text style={s.white}>{mmk(totals[key])}</Text>
    </View>)}</View>
  </View>;
}

export default function AffiliateDashboard() {
  const { t } = useTranslation();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const access = useConsumerAffiliateAccess();
  const user = useUserStore(state => state.profile);
  const name = user?.nickname;
  const [details, setDetails] = useState(false);
  const { summary, error, reload } = useAffiliateSummary();
  const open = (page: RootStackParamList['AffiliateProgram']['page']) => nav.navigate('AffiliateProgram', { page });
  return <MorePageLayout title={t('affiliateAccess.title')}>
    {error ? <Pressable onPress={reload}><Text style={s.link}>{t('affiliateProgram.retry')}</Text></Pressable> : !summary && <ActivityIndicator />}
    {access?.active && <View style={s.identity}>
      <View style={s.avatar}><HomeIcon name="person" size={27} color={colors.primary} /></View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: details }} style={s.metric} onPress={() => setDetails(v => !v)}>
        <Text style={s.title}>{name}  <Text style={s.active}>{t('affiliateProgram.active')}</Text></Text>
        <Text style={s.note}>AF{String(access.affiliateId).padStart(7,'0')} · {t('affiliateAccess.' + access.affiliateType)}</Text>
        {details && <><Text style={s.note}>ID {user?.id} · {user?.mobile}</Text>
          <Text style={s.note}>{t('affiliateAccess.activatedAt')} {access.activatedAt.slice(0,10)}</Text></>}
      </Pressable>
      <Pressable accessibilityLabel={t('affiliateAccess.id')} onPress={() => void Clipboard.setStringAsync('AF' + String(access.affiliateId).padStart(7,'0'))}><HomeIcon name="copy" color={colors.primary} size={18} /></Pressable>
    </View>}
    {summary && <><BalanceCard totals={summary.totals} onWithdraw={() => open('withdraw')} />
      <View style={s.card}><Text style={s.title}>{t('affiliateProgram.performance')}</Text><View style={s.row}>
        {(['registered','inProgress','completed'] as const).map(key => <View style={s.metric} key={key}>
          <Text style={s.value}>{key === 'registered' ? (access?.active ? access.registeredReferrals : '—') : summary.totals[key]}</Text>
          <Text style={s.note}>{t('affiliateProgram.' + key)}</Text></View>)}
      </View><Text style={s.note}>{t('affiliateAccess.linkOpens')} · {access?.active ? access.linkOpens : '—'}</Text></View>
      <View style={s.row}>{(['referral','booking'] as const).map(key => <Pressable key={key} style={[s.card,s.metric]} onPress={() => open('earnings')}>
        <View style={s.row}><Glyph name={key} /><Text style={s.note}>{t('affiliateProgram.' + key)}</Text></View><Text style={s.value}>{mmk(summary.totals[key])}</Text>
      </Pressable>)}</View></>}
    <View style={{ gap: 10 }}><Text style={s.title}>{t('affiliateProgram.actions')}</Text><View style={s.grid}>
      {(['share','qr','withdraw','accounts'] as const).map(key => <Pressable key={key} style={[s.quick, key === 'share' && { backgroundColor: colors.primary }, key === 'withdraw' && { backgroundColor: '#00A875' }]}
        onPress={() => key === 'accounts' ? nav.navigate('AffiliatePayoutAccounts') : open(key === 'qr' ? 'share' : key)}>
        <View style={s.icon}><Glyph name={key} /></View><Text style={[s.tileText, (key === 'withdraw' || key === 'share') && s.white]}>{t('affiliateProgram.' + key)}</Text>
      </Pressable>)}</View></View>
    <View style={s.card}>{(['guide','earnings','history'] as const).map(key => <Pressable style={s.menu} key={key} onPress={() => open(key)}>
      <Text style={s.value}>{t('affiliateProgram.' + key)}</Text><Text style={s.link}>›</Text>
    </Pressable>)}</View>
  </MorePageLayout>;
}

export const s = StyleSheet.create({
  identity: { ...moreShared.panel, flexDirection: 'row', gap: 12, alignItems: 'center', borderRadius: 24 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quick: { width: '48%', flexGrow: 1, flexDirection: 'row', gap: 8, padding: 10, alignItems: 'center', backgroundColor: colors.surface, borderRadius: 20 },
  active: { fontSize: 11, color: '#00855B', backgroundColor: '#E1F4EB' },
  avatar: { borderRadius: 24, backgroundColor: colors.softBlue, height: 46, width: 46, alignItems: 'center', justifyContent: 'center' },
  balance: { overflow: 'hidden', backgroundColor: '#204DDA', padding: 20, borderRadius: 24, gap: 8 },
  balanceRow: { marginTop: 8, paddingTop: 12, borderTopWidth: 1, borderColor: '#6686E9', flexDirection: 'row', gap: 6 },
  amount: { fontFamily: fonts.outfitSemi, fontSize: 32, color: 'white' },
  pale: { color: '#DBE5FF', fontSize: 12, fontFamily: fonts.inter },
  white: { color: 'white', fontFamily: fonts.interSemi },
  lightButton: { backgroundColor: 'white', borderRadius: 24, paddingHorizontal: 16, paddingVertical: 8, alignSelf: 'flex-start' },
  card: { ...moreShared.panel, padding: 16, borderRadius: 20, gap: 10 },
  title: { ...moreShared.panelTitle, fontSize: 18 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  metric: { flex: 1, gap: 3 }, value: { color: colors.heading, fontFamily: fonts.interSemi },
  note: { color: colors.muted, fontFamily: fonts.inter, fontSize: 13 },
  link: { color: colors.previewBack, fontFamily: fonts.interSemi },
  tile: { flex: 1, alignItems: 'center', gap: 6 },
  tileText: { color: colors.heading, fontSize: 12, textAlign: 'center' },
  icon: { backgroundColor: colors.tintBg, padding: 10, borderRadius: 12 },
  menu: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  input: { backgroundColor: colors.tintBg, padding: 12, borderRadius: 12, color: colors.heading, fontSize: 20 },
});

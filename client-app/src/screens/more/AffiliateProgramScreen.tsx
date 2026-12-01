import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { affiliateHistory, cancelWithdrawal, submitWithdrawal, type AffiliateRecord, type AffiliateSummary } from '@/api/affiliate';
import { fetchAffiliatePayoutAccounts, type AffiliatePayoutAccount } from '@/api/user';
import MorePageLayout from './AffiliateLayout';
import { moreShared } from '@/components/more/moreShared';
import type { RootStackParamList } from '@/navigation/types';
import { AffiliateInvitation } from './AffiliateCenterScreen';
import { BalanceCard, mmk, s, useAffiliateSummary } from './AffiliateDashboard';

type Nav = NativeStackNavigationProp<RootStackParamList>;

function Tabs({ items, current, choose }: { items: string[]; current: string; choose: (key: string) => void }) {
  const { t } = useTranslation();
  return <View style={s.row}>{items.map(key => <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: current === key }}
    style={[s.card, s.tile, { padding: 8, backgroundColor: current === key ? '#D9E1FB' : '#FFF' }]} onPress={() => choose(key)}>
    <Text style={s.tileText}>{t('affiliateProgram.' + key)}</Text></Pressable>)}</View>;
}

function Guide() {
  const [tab, setTab] = useState('referral');
  const { t } = useTranslation();
  return <><Tabs items={['referral','booking','withdraw']} current={tab} choose={setTab} />
    <View style={s.card}>{[1,2,3].map(step => <View key={step} style={{ gap: 6, paddingVertical: 8 }}>
      <Text style={s.title}>{t('affiliateProgram.' + tab + 'Step' + step)}</Text>
      <Text style={moreShared.body}>{t('affiliateProgram.' + tab + 'Text' + step)}</Text></View>)}</View></>;
}

function Records({ withdrawal, onChange }: { withdrawal: boolean; onChange: () => void }) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<AffiliateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [expanded, setExpanded] = useState(0);
  useFocusEffect(useCallback(() => {
    let live = true;
    setLoading(true);
    setError(false);
    void affiliateHistory(withdrawal ? 'withdrawal' : filter, page).then(data => {
      if (live) { setRows(data.list); setTotal(data.total); }
    }).catch(() => { if (live) setError(true); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [filter,page,withdrawal,retry]));
  return <>{!withdrawal && <Tabs items={['all','referral','booking']} current={filter} choose={key => { setFilter(key); setPage(1); }} />}
    {loading ? <ActivityIndicator /> : error ? <Pressable onPress={() => setRetry(v => v + 1)}><Text style={s.link}>{t('affiliateProgram.retry')}</Text></Pressable>
      : rows.length === 0 ? <Text style={s.note}>{t('affiliateProgram.empty')}</Text> : rows.map(row => <Pressable key={row.id} style={s.card}
        onPress={() => setExpanded(expanded === row.id ? 0 : row.id)}>
        <View style={s.menu}><Text style={[s.value, s.metric]}>{row.provider || row.goods_name || t('affiliateProgram.' + row.kind)}</Text><Text style={s.link}>{mmk(row.amount)}</Text></View>
        <Text style={s.note}>{row.order_no || 'WD' + row.id} · {row.created_at}</Text>
        <Text style={s.link}>{t('affiliateProgram.' + (row.status || row.state))}</Text>
        {expanded === row.id && <View style={{ gap: 5 }}>{[row.number_suffix && '•••• ' + row.number_suffix, row.reference, row.reason, row.eta, row.ready_at, row.updated_at]
          .filter(Boolean).map((value,i) => <Text key={i} style={s.note}>{value}</Text>)}
          {row.status === 'pending' && <Pressable onPress={async ev => {
            ev.stopPropagation();
            try { await cancelWithdrawal(row.id); setRetry(v => v + 1); onChange(); } catch { /* API displays the result */ }
          }}><Text style={s.link}>{t('affiliateProgram.cancelRequest')}</Text></Pressable>}</View>}
      </Pressable>)}
    {total > 20 && <View style={s.menu}><Pressable disabled={page === 1} onPress={() => setPage(page - 1)}><Text>‹</Text></Pressable>
      <Text>{page} / {Math.ceil(total / 20)}</Text><Pressable disabled={page * 20 >= total} onPress={() => setPage(page + 1)}><Text>›</Text></Pressable></View>}
  </>;
}

function PayoutDialog({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  return <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
    <View style={{ flex: 1, backgroundColor: '#061C3477', padding: 20, justifyContent: 'center' }}>
      <View accessibilityViewIsModal style={[s.card, { padding: 24, gap: 16 }]}><Text style={s.title}>{title}</Text>{children}</View>
    </View></Modal>;
}

function Withdrawal({ summary, onSent }: { summary: AffiliateSummary; onSent: () => void }) {
  const { t } = useTranslation();
  const nav = useNavigation<Nav>();
  const [accounts, setAccounts] = useState<AffiliatePayoutAccount[]>([]);
  const [account, setAccount] = useState(0);
  const [amount, setAmount] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(0);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const attempt = useRef({ signature: '', key: '' });
  const sending = useRef(false);
  useFocusEffect(useCallback(() => {
    let live = true;
    setError(false);
    void fetchAffiliatePayoutAccounts().then(data => {
      if (!live) return;
      const verified = data.accounts.filter(item => item.status === 1 && item.provider_enabled);
      setAccounts(verified);
      setAccount(old => verified.find(item => item.id === old)?.id || verified.find(item => item.is_default)?.id || verified[0]?.id || 0);
    }).catch(() => { if (live) { setAccounts([]); setAccount(0); setError(true); } });
    return () => { live = false; };
  }, [retry]));
  const rule = summary.rule;
  const valid = !!rule && !!account && /^\d+(?:\.\d{1,2})?$/.test(amount) && Number(amount) >= Number(rule.minimum)
    && Number(amount) <= Math.min(Number(rule.maximum), Number(summary.totals.available)) && Number(amount) > 0;
  async function send() {
    if (!valid || sending.current) return;
    sending.current = true;
    setBusy(true);
    const signature = account + '/' + amount;
    if (attempt.current.signature !== signature) attempt.current = { signature, key: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) };
    try {
      const result = await submitWithdrawal(account, amount, attempt.current.key);
      setConfirm(false);
      setSent(result.id);
      onSent();
    } catch { /* Request middleware displays server errors. Keep the key for retry. */ }
    finally { sending.current = false; setBusy(false); }
  }
  const viewHistory = () => nav.setParams({ page: 'history' });
  if (sent) return <PayoutDialog visible title={t('affiliateProgram.submitted')} onClose={viewHistory}><Text>WD{sent} · {mmk(amount)}</Text>
    <Text style={s.note}>{rule?.eta}</Text><Pressable style={moreShared.cta} onPress={viewHistory}><Text style={moreShared.ctaText}>{t('affiliateProgram.history')}</Text></Pressable></PayoutDialog>;
  return <View style={s.card}><Text style={s.title}>{t('affiliateProgram.amount')}</Text>
    <TextInput accessibilityLabel={t('affiliateProgram.amount')} style={s.input} keyboardType="decimal-pad" value={amount} placeholder="MMK"
      editable={!busy} onChangeText={v => { setAmount(v); setConfirm(false); }} />
    {rule ? <><Text style={s.note}>{mmk(rule.minimum)} – {mmk(rule.maximum)} · {rule.eta}</Text>
      <Pressable onPress={() => { setAmount(String(Math.min(Number(rule.maximum),Number(summary.totals.available)))); setConfirm(false); }}><Text style={s.link}>{t('affiliateProgram.all')}</Text></Pressable></>
      : <Text style={s.note}>{t('affiliateProgram.noRule')}</Text>}
    <Text style={s.title}>{t('affiliateProgram.accounts')}</Text>
    {error && <Pressable onPress={() => setRetry(n => n + 1)}><Text style={s.link}>{t('affiliateProgram.retry')}</Text></Pressable>}
    {accounts.map(item => <Pressable accessibilityRole="radio" accessibilityState={{ checked: account === item.id }} key={item.id}
      onPress={() => { setAccount(item.id); setConfirm(false); }}><Text style={s.value}>{item.id === account ? '●' : '○'}  {item.provider_name} · •••• {item.number_suffix}</Text></Pressable>)}
    {!accounts.length && !error && <Text style={s.note}>{t('affiliateProgram.noAccount')}</Text>}
    <Pressable onPress={() => nav.navigate('AffiliatePayoutAccounts')}><Text style={s.link}>{t('affiliatePayout.title')} ›</Text></Pressable>
    <Pressable accessibilityRole="button" disabled={!valid || busy} style={[moreShared.cta,{ opacity: valid && !busy ? 1 : 0.45 }]}
      onPress={() => setConfirm(true)}><Text style={moreShared.ctaText}>{t('affiliateProgram.submit')}</Text></Pressable>
    <PayoutDialog visible={confirm} title={t('affiliateProgram.amount')} onClose={() => { if (!busy) setConfirm(false); }}>
      <Text style={s.value}>{mmk(amount)}</Text>
      <Text>{accounts.find(a => a.id === account)?.provider_name} · •••• {accounts.find(a => a.id === account)?.number_suffix}</Text>
      <Text style={s.note}>{rule?.eta}</Text>
      <Pressable disabled={busy || !valid} style={moreShared.cta} onPress={() => void send()}><Text style={moreShared.ctaText}>{t('affiliateProgram.confirm')}</Text></Pressable>
      <Pressable disabled={busy} onPress={() => setConfirm(false)}><Text style={s.link}>{t('common.cancel')}</Text></Pressable>
    </PayoutDialog>
  </View>;
}

function FinancePage({ page }: { page: 'earnings' | 'withdraw' | 'history' }) {
  const nav = useNavigation<Nav>();
  const { t } = useTranslation();
  const { summary, error, reload } = useAffiliateSummary();
  return <>{error ? <Pressable onPress={reload}><Text style={s.link}>{t('affiliateProgram.retry')}</Text></Pressable>
    : summary ? <BalanceCard totals={summary.totals} /> : <ActivityIndicator />}
    {page !== 'earnings' && <Tabs items={['withdraw','history']} current={page} choose={key => nav.setParams({ page: key as 'withdraw' | 'history' })} />}
    {page === 'withdraw' ? summary && <Withdrawal summary={summary} onSent={reload} /> : <Records key={page} withdrawal={page === 'history'} onChange={reload} />}</>;
}

export default function AffiliateProgramScreen() {
  const { params: { page } } = useRoute<RouteProp<RootStackParamList,'AffiliateProgram'>>();
  const { t } = useTranslation();
  if (page === 'share') return <AffiliateInvitation />;
  return <MorePageLayout title={t('affiliateProgram.' + page)}>{page === 'guide' ? <Guide /> : <FinancePage page={page} />}</MorePageLayout>;
}

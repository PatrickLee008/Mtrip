import React, { useEffect, useRef, useState } from 'react';
import AffiliateDashboard from './AffiliateDashboard';
import { ActivityIndicator, Linking, Modal, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import type { Svg } from 'react-native-svg';

import MorePageLayout from './AffiliateLayout';
import { moreShared } from '@/components/more/moreShared';
import { colors } from '@/config/theme';
import type { RootStackParamList } from '@/navigation/types';
import { useCommonStore } from '@/store/commonStore';
import { downloadQrPng } from '@/utils/downloadQrPng';
import { referralLink } from '@/utils/referralInvitation';
import { shareQrPng } from '@/utils/shareQrPng';
import { useConsumerAffiliateAccess } from './useConsumerAffiliateAccess';

export default function AffiliateCenterScreen() {
  const { params } = useRoute<RouteProp<RootStackParamList, 'AffiliateCenter'>>();
  return params ? <AffiliateInvitation property={params} /> : <AffiliateDashboard />;
}

export function AffiliateInvitation({ property: params }: { property?: { propertyId: number; hotelName: string } }) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [large, setLarge] = useState(false);
  const access = useConsumerAffiliateAccess();
  const showToast = useCommonStore((state) => state.showToast);
  const [exporting, setExporting] = useState(false);
  const qr = useRef<Svg | null>(null);
  const code = access?.active ? access.referralCode : '';
  const link = code ? referralLink(code, params?.propertyId) : '';
  const qrId = params ? `affiliate-hotel-qr-${params.propertyId}` : 'affiliate-registration-qr';

  useEffect(() => {
    if (access?.active === false && navigation.canGoBack()) navigation.goBack();
  }, [access?.active, navigation]);

  const copyLink = async () => {
    const copied = await Clipboard.setStringAsync(link).catch(() => false);
    showToast(t(copied ? 'more.referral.copied' : 'user.referral.copyFailed'));
  };

  const shareSystem = async () => {
    try { await Share.share({ message: link }); } catch { await copyLink(); }
  };
  const destinations = {
    Messenger: 'fb-messenger://share/?link=' + encodeURIComponent(link),
    Telegram: 'https://t.me/share/url?url=' + encodeURIComponent(link),
    Viber: 'viber://forward?text=' + encodeURIComponent(link),
    Facebook: 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(link),
  };
  const exportQr = async () => {
    setExporting(true);
    const fileName = params ? `mtrip-hotel-${params.propertyId}.png` : 'mtrip-invitation.png';
    try {
      const exported = Platform.OS === 'web'
        ? await downloadQrPng(qrId, fileName)
        : qr.current !== null && await shareQrPng(qr.current, fileName);
      if (!exported) showToast(t('affiliateAccess.exportFailed'));
    } catch {
      showToast(t('affiliateAccess.exportFailed'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <MorePageLayout title={t('affiliateProgram.share')}>
      {access === undefined ? <ActivityIndicator color={colors.primary} /> : null}
      {access?.active ? (
        <View style={moreShared.panel}>
          <Text style={moreShared.bodyMuted}>{t('affiliateProgram.code')}</Text>
          <Pressable onPress={() => void Clipboard.setStringAsync(code).then(() => showToast(t('more.referral.copied')))}>
            <Text selectable style={styles.title}>{code}  ⧉</Text>
          </Pressable>
        </View>
      ) : null}
      {link ? (
        <View style={[moreShared.panel, styles.invitation]}>
          <Text style={styles.title}>{params?.hotelName ?? t('affiliateAccess.registrationLink')}</Text>
          <Text selectable style={styles.link}>{link}</Text>
          <Pressable accessibilityRole="button" style={styles.action} onPress={() => void copyLink()}>
            <Text style={styles.link}>{t('affiliateAccess.copyLink')}</Text>
          </Pressable>
          <View nativeID={qrId} accessibilityLabel={t('affiliateAccess.qrLabel')}>
            <QRCode value={link} size={220} quietZone={16} getRef={(view) => { qr.current = view; }} />
          </View>
          <Pressable accessibilityRole="button" disabled={exporting} style={styles.action} onPress={() => void exportQr()}>
            <Text style={styles.link}>{t('affiliateAccess.downloadQr')}</Text>
          </Pressable>
        </View>
      ) : null}
      {link ? <View style={moreShared.panel}>
        <Pressable style={styles.action} onPress={() => setLarge(true)}><Text style={styles.link}>{t('affiliateProgram.enlarge')}</Text></Pressable>
        <View style={styles.social}>{Object.entries(destinations).map(([name, url]) => <Pressable key={name} style={styles.chip}
          onPress={() => void Linking.openURL(url).catch(shareSystem)}><Text style={styles.link}>{name}</Text></Pressable>)}
          <Pressable style={styles.chip} onPress={() => void shareSystem()}><Text style={styles.link}>{t('tab.more')}</Text></Pressable>
        </View>
      </View> : null}
      <Modal transparent visible={large} onRequestClose={() => setLarge(false)}>
        <Pressable accessibilityLabel={t('common.close')} style={styles.overlay} onPress={() => setLarge(false)}>
          {link ? <QRCode value={link} size={260} quietZone={16} /> : null}
        </Pressable>
      </Modal>
    </MorePageLayout>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#0009', alignItems: 'center', justifyContent: 'center' },
  social: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { padding: 8, backgroundColor: colors.tintBg, borderRadius: 12 },
  invitation: { gap: 12, alignItems: 'center' },
  title: { color: colors.heading, fontSize: 18, fontWeight: '600' },
  link: { color: colors.primary },
  action: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
});

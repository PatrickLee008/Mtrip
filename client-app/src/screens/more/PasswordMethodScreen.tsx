import React, { useState } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { sendChangeCode, type PasswordContact } from '@/api/user';
import MenuLink from '@/components/more/MenuLink';
import MorePageLayout from '@/components/more/MorePageLayout';
import { moreShared } from '@/components/more/moreShared';
import type { RootStackParamList } from '@/navigation/types';
import { useUserStore } from '@/store/userStore';

export default function PasswordMethodScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const profile = useUserStore((s) => s.profile);
  const [sending, setSending] = useState(false);

  async function send(method: PasswordContact) {
    if (sending) return;
    setSending(true);
    try {
      const sent = await sendChangeCode(method);
      navigation.navigate('VerifyOtp', { scene: 'change', changeMethod: method, mobile: '',
        maskedMobile: sent.email ?? sent.mobile, pinLength: sent.pinLength, resendAfter: sent.resendAfter });
    } catch {
      // The request layer displays delivery and cooldown errors.
    } finally {
      setSending(false);
    }
  }

  return (
    <MorePageLayout title={t('more.account.security.password')}>
      <View style={moreShared.panel} pointerEvents={sending ? 'none' : 'auto'}>
        <MenuLink icon="lock" title={t('user.security.current')} onPress={() => navigation.navigate('ResetPassword', { method: 'password' })} />
        {profile?.emailVerified && <MenuLink icon="mail" title={t('user.security.useEmail')} desc={profile.email} onPress={() => void send('email')} />}
        {profile?.mobileBound && <MenuLink icon="phone" title={t('user.security.usePhone')} desc={profile.mobile} onPress={() => void send('phone')} />}
        <MenuLink icon="personSupport" title={t('more.contact.title')} onPress={() => navigation.navigate('ContactUs', { recovery: true })} />
      </View>
    </MorePageLayout>
  );
}

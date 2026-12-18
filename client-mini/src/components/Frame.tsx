import { useEffect, type PropsWithChildren } from 'react';
import Taro from '@tarojs/taro';
import { Image, Text, View } from '@tarojs/components';
import { useTranslation } from 'react-i18next';
import { languages, type Lang } from '@/config';
import { useApp } from '@/store';

export function LanguageList() {
  const { lang, change } = useApp();
  return <View className="panel">
    {(Object.keys(languages) as Lang[]).map(code => (
      <View className="choice" key={code} onClick={() => change({ lang: code })}>
        <Text>{languages[code]}</Text><Text className="accent">{code === lang ? '✓' : '›'}</Text>
      </View>
    ))}
  </View>;
}

export default function Frame({ children }: PropsWithChildren) {
  const { t } = useTranslation();
  const { mode, lang } = useApp();
  useEffect(() => {
    ['home', 'myPick', 'promotions', 'more'].forEach((item, index) => {
      void Taro.setTabBarItem({ index, text: t('tab.' + item) });
    });
  }, [lang, t]);
  return <View className={'screen ' + mode + ' ' + lang}>{children}</View>;
}

export function Coming({ tab }: { tab: 'myPick' | 'promotions' }) {
  const { t } = useTranslation();
  return <Frame>
    <View className="heading">{t('tab.' + tab)}</View>
    <View className="panel center">
      <Image className="brand" src="/images/logo.png" mode="aspectFit" />
      <View className="muted">{t(tab === 'myPick' ? 'pickInfo' : 'promoInfo')}</View>
      <View className="button" onClick={() => Taro.switchTab({ url: '/pages/home/index' })}>
        {t('tab.home')}
      </View>
    </View>
  </Frame>;
}

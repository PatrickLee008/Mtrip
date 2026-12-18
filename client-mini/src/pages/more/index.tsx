import { Text, View } from '@tarojs/components';
import { useTranslation } from 'react-i18next';
import Frame, { LanguageList } from '@/components/Frame';
import { Retry } from '@/components/Hotels';
import { useApp } from '@/store';

export default function More() {
  const { t } = useTranslation();
  const { siteId, choices, mode, change, loading, failed, reload } = useApp();
  return <Frame>
    <View className="heading">{t('mode')}</View>
    <View className="panel">
      {(['lite', 'full'] as const).map(value => (
        <View className="choice" key={value} onClick={() => change({ mode: value })}>
          <Text>{t(value === 'lite' ? 'simple' : 'full')}</Text>
          <Text className="accent">{mode === value ? '✓' : ''}</Text>
        </View>
      ))}
    </View>
    <View className="heading">{t('language')}</View>
    <LanguageList />
    <View className="heading">{t('site')}</View>
    {loading && <View>{t('common.loading')}</View>}
    {failed && <Retry action={reload} />}
    <View className="panel">
      {choices.map(s => (
        <View key={s.id} className="choice" onClick={() => change({ siteId: s.id })}>
          <Text>{s.site_name} · {s.currency}</Text>
          <Text className="accent">{siteId === s.id ? '✓' : ''}</Text>
        </View>
      ))}
    </View>
  </Frame>;
}

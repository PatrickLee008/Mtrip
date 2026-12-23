import { useEffect, useState } from 'react';
import Taro, { useDidHide } from '@tarojs/taro';
import { Input, Text, View } from '@tarojs/components';
import { useTranslation } from 'react-i18next';
import { search } from '@/api/catalog';
import type { Hotel } from '@/api/models';
import { hotelUrl, initialStay } from '@/navigation/hotel';
import { useApp } from '@/store';

export default function HotelLookup({ openSearch }: { openSearch: () => void }) {
  const { t } = useTranslation();
  const { lang, siteId } = useApp();
  const [value, setValue] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [matches, setMatches] = useState<Hotel[] | null>(null);
  const [failed, setFailed] = useState(false);
  const keyword = expanded ? value.trim() : '';
  useDidHide(() => setExpanded(false));
  useEffect(() => {
    if (!keyword) return;
    let current = true;
    setFailed(false);
    setMatches(null);
    const timer = setTimeout(() => {
      search({ lang, siteId }, { ...initialStay(), keyword }, {}, 1).then(result => {
        if (current) setMatches(result.list.slice(0, 5));
      }).catch(() => { if (current) setFailed(true); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [keyword, lang, siteId]);
  function submit(id?: number) {
    setExpanded(false);
    if (!value.trim()) return openSearch();
    void Taro.navigateTo({ url: hotelUrl(siteId, { ...initialStay(), keyword: value.trim() }, id) });
  }
  return <View className="lookup">
    <View className="search-box">
      <View className="lens" />
      <Input className="field" placeholder={t('searchHotel')} value={value} maxlength={80} confirmType="search"
        onFocus={() => setExpanded(true)} onInput={e => { setValue(e.detail.value); setExpanded(true); }}
        onConfirm={() => submit()} />
      {value && <Text className="clear" onClick={() => setValue('')}>×</Text>}
      <Text className="accent" onClick={() => submit()}>{t('common.search')}</Text>
    </View>
    {keyword && <View className="panel suggestions">
      {failed ? <View className="choice" onClick={() => submit()}>{t('common.retry')} ›</View> :
        !matches ? <View className="choice">{t('common.loading')}</View> :
          !matches.length ? <View className="choice">{t('hotels.results.empty')}</View> :
            matches.map(h => <View key={h.id} className="choice" onClick={() => submit(h.id)}>
              <View>{h.title}<View className="muted">{h.address}</View></View><Text className="accent">›</Text>
            </View>)}
    </View>}
  </View>;
}

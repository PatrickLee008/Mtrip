import { useEffect, useState } from 'react';
import Taro, { useDidShow, useRouter } from '@tarojs/taro';
import { Image, Input, Text, View } from '@tarojs/components';
import { useTranslation } from 'react-i18next';
import { loadDeals } from '@/api/catalog';
import { duration, hotelUrl, initialStay, readRoute, shift, today } from '@/navigation/hotel';
import { useApp } from '@/store';
import { HotelScreen, StayFields } from '../shared';

export default function Search() {
  const { t } = useTranslation();
  const { siteId, lang } = useApp();
  const { params } = useRouter();
  const [stay, setStay] = useState(() => readRoute(params, siteId, false)?.stay ?? initialStay());
  const [tiers, setTiers] = useState<Awaited<ReturnType<typeof loadDeals>>>([]);
  const nights = duration(stay);
  useDidShow(() => {
    if (stay.checkIn < today()) setStay({ ...stay, checkIn: today(), checkOut: shift(today(), nights) });
  });
  useEffect(() => {
    let active = true;
    setTiers([]);
    loadDeals({ siteId, lang }, nights).then(rows => { if (active) setTiers(rows); }).catch(() => {});
    return () => { active = false; };
  }, [siteId, lang, nights]);
  function submit() {
    void Taro.navigateTo({ url: hotelUrl(siteId, { ...stay, keyword: stay.keyword.trim() }) });
  }
  return <HotelScreen title={t('hotels.title')}>
    <Image className="beach" src="/assets/hero.jpg" mode="aspectFill" />
    <View className="search-card">
      <View className="search-title">{t('hotels.title')}</View>
      <View className="stay-field">
        <View className="magnifier" />
        <Input className="grow term" value={stay.keyword} placeholder={t('searchHotel')} maxlength={80}
          confirmType="search" onInput={e => setStay({ ...stay, keyword: e.detail.value })} onConfirm={submit} />
        {stay.keyword && <Text className="accent" onClick={() => setStay({ ...stay, keyword: '' })}>×</Text>}
      </View>
      <StayFields stay={stay} change={setStay} />
      <View className="button" hoverClass="pressed" onClick={submit}>{t('hotels.search')}</View>
    </View>
    {tiers.length > 0 && <View className="panel deals">
      <View className="section-title">{t('hotels.stayLonger')}</View>
      {tiers.map(tier => <View className={'row tier' + (tier.active ? ' active' : '')} key={tier.nights}
        onClick={() => setStay({ ...stay, checkOut: shift(stay.checkIn, tier.nights) })}>
        <Text>{t('hotels.nights', { nights: tier.nights })}</Text>
        <Text className="accent">{t('hotels.longStay.upTo', { percent: tier.rate })} ›</Text>
      </View>)}
    </View>}
  </HotelScreen>;
}

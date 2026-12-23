import Taro, { usePullDownRefresh } from '@tarojs/taro';
import { Image, ScrollView, View, Text } from '@tarojs/components';
import { useTranslation } from 'react-i18next';
import Frame, { LanguageList } from '@/components/Frame';
import { Hotels, Retry } from '@/components/Hotels';
import { useApp } from '@/store';
import HotelLookup from './HotelLookup';
import './index.scss';

const services = ['hotels', 'food', 'cars', 'package'];
export default function Home() {
  const { t } = useTranslation();
  const { chosen, mode, rows, site, loading, failed, reload } = useApp();
  usePullDownRefresh(() => { void reload().finally(() => Taro.stopPullDownRefresh()); });
  const openHotels = () => Taro.navigateTo({ url: '/packages/hotel/search/index' });
  if (!chosen) return <Frame>
    <View className="welcome"><Image className="brand" src="/images/logo.png" mode="aspectFit" />
      <View className="heading">{t('language')}</View>
    </View>
    <LanguageList />
  </Frame>;

  return <Frame>
    <View className="row">
      <Image className="brand" src="/images/logo.png" mode="aspectFit" />
      <View className="pill" onClick={() => Taro.switchTab({ url: '/pages/more/index' })}>
        {site ? site.site_name + ' · ' + site.currency : t('site')}  ›
      </View>
    </View>
    {mode === 'lite' && <View className="heading">{t('lite.title')}</View>}
    <HotelLookup key={site?.id} openSearch={openHotels} />
    <View className="services">
      {services.map(key => (
        <View className="service" key={key} hoverClass="pressed" onClick={() => {
          if (key === 'hotels') void openHotels();
          else void Taro.showToast({ title: t('comingSoon'), icon: 'none' });
        }}>
          <View className="caption">
            <Text className="title">{t(key === 'cars' && mode === 'lite' ? 'lite.carTitle' : 'quickAction.' + key)}</Text>
            {mode === 'lite' && <Text className="description">{t('lite.' + key)}</Text>}
          </View>
          <Image className="illustration" src={'/images/' + key + '.png'} mode="aspectFit" />
        </View>
      ))}
    </View>
    {mode === 'full' && <View className="explore" hoverClass="pressed" onClick={openHotels}>
      <Image className="explore-image" src="/assets/hero.jpg" mode="aspectFill" />
      <View className="explore-body">
        <View>{t('hotels.title')}</View>
        <Text>{t('browse')} ›</Text>
      </View>
    </View>}
    <View className="row">
      <Text className="heading">{t('recommended')}</Text>
      <Text className="accent" onClick={openHotels}>{t('common.all')} ›</Text>
    </View>
    {loading ? <View className="center">{t('common.loading')}</View> :
      failed ? <Retry action={reload} /> : rows.length ? mode === 'full' ?
        <ScrollView scrollX className="stay-carousel"><Hotels rows={rows} /></ScrollView> : <Hotels rows={rows} /> :
        <View className="center">{t('common.empty')}</View>}
  </Frame>;
}

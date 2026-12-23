import { useState } from 'react';
import Taro from '@tarojs/taro';
import { Image, Text, View } from '@tarojs/components';
import { useTranslation } from 'react-i18next';
import { formatMoney } from '@shared';
import type { Hotel } from '@/api/models';
import { hotelUrl, initialStay, type Stay } from '@/navigation/hotel';
import { useApp } from '@/store';

export function imageUrl(src: string) {
  return src.startsWith('/uploads/') ? MINI_API_URL + src : src.startsWith('https://') ? src : '';
}

export function Photo({ src, fallback, preview }: { src: string; fallback: string; preview?: string[] }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState('');
  const url = imageUrl(src);
  const sample = !url || failed === url;
  return <View className="hotel-photo" onClick={preview ? event => {
    event.stopPropagation();
    if (!sample) void Taro.previewImage({ current: url, urls: preview.map(imageUrl).filter(Boolean) });
  } : undefined}>
    <Image className="photo" mode="aspectFill" src={sample ? '/assets/' + fallback + '.jpg' : url}
      onError={() => setFailed(url)} />
    {sample && <Text className="image-note">{t('illustration')}</Text>}
  </View>;
}

export function Summary({ hotel }: { hotel: Hotel }) {
  const { t } = useTranslation();
  const { lang } = useApp();
  const { offer, score, stars, reviews } = hotel;
  const money = (amount: number) => formatMoney(amount, hotel.currency, lang);
  return <View>
    <View className="hotel-name">{hotel.title}</View>
    {(stars > 0 || score > 0) && <View className="hotel-meta">
      {stars > 0 && <Text className="stars">{'★'.repeat(Math.min(5, stars))}</Text>}
      {score > 0 && <Text className="accent">{score.toFixed(1)}/10 {t('hotels.results.reviews', { reviews })}</Text>}
    </View>}
    {hotel.address && <View className="muted">{hotel.address}</View>}
    {offer && <View className="offer">
      <View>{t('hotels.longStay.offer', { percent: offer.rate })}</View>
      <View><Text className="was">{money(offer.original)}</Text> <Text className="now">{money(offer.total)}</Text></View>
      <View>{t('hotels.longStay.saved', { nights: offer.nights, amount: money(offer.discount) })}</View>
    </View>}
  </View>;
}

export function Hotels({ rows, stay }: { rows: Hotel[]; stay?: Stay }) {
  const { t } = useTranslation();
  const { lang, site, siteId, mode } = useApp();
  return <View>
    {rows.map(hotel => (
      <View className={'hotel' + (stay ? ' result' : '')} key={hotel.id} hoverClass="pressed"
        onClick={() => Taro.navigateTo({ url: hotelUrl(siteId, stay ?? initialStay(), hotel.id) })}>
        <Photo src={hotel.image} fallback={hotel.id % 2 ? 'resort' : 'lobby'} />
        <View className="hotel-body">
          <Summary hotel={hotel} />
          {stay && <View className="perks">
            {hotel.breakfast && <Text>{t('hotels.filter.options.breakfast')}</Text>}
            {hotel.freeCancel && <Text>{t('hotels.filter.options.freeCancellation')}</Text>}
            {hotel.payAtHotel && <Text>{t('hotels.filter.options.payAtHotel')}</Text>}
          </View>}
          <View className="row">
            {hotel.price !== null && site && <View className="price">
              {t('from', { price: formatMoney(hotel.price, hotel.currency || site.currency, lang) })}
              {stay && <Text className="unit"> {t('hotels.lite.perNight')}</Text>}
            </View>}
            {stay && mode === 'lite' && <Text className="choose">{t('hotels.lite.choose')}</Text>}
          </View>
        </View>
      </View>
    ))}
  </View>;
}

export function Retry({ action }: { action: () => void }) {
  const { t } = useTranslation();
  return <View className="panel center">
    <Text>{t('failed')}</Text>
    <View className="button" onClick={action}>{t('common.retry')}</View>
  </View>;
}

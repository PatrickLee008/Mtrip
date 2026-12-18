import { useState } from 'react';
import { Image, Text, View } from '@tarojs/components';
import { useTranslation } from 'react-i18next';
import { formatMoney } from '@shared';
import type { Hotel } from '@/api/models';
import { useApp } from '@/store';

function Photo({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  const url = src.startsWith('/uploads/') ? MINI_API_URL + src : src.startsWith('https://') ? src : '';
  return <Image className="photo" mode="aspectFill" src={failed || !url ? '/images/hotels.png' : url}
    onError={() => setFailed(true)} />;
}

export function Hotels({ rows }: { rows: Hotel[] }) {
  const { t } = useTranslation();
  const { lang, site } = useApp();
  return <View>
    {rows.map(hotel => (
      <View className="hotel" key={hotel.id}>
        <Photo key={hotel.image} src={hotel.image} />
        <View className="hotel-body">
          <Text className="hotel-name">{hotel.title}</Text>
          {hotel.address && <Text className="muted">{hotel.address}</Text>}
          {hotel.price !== null && site && <Text className="price">
            {t('from', { price: formatMoney(hotel.price, hotel.currency || site.currency, lang) })}
          </Text>}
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

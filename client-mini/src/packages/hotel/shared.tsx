import { useEffect, useState, type PropsWithChildren } from 'react';
import Taro from '@tarojs/taro';
import { View, Text, Picker } from '@tarojs/components';
import { useTranslation } from 'react-i18next';
import { Retry } from '@/components/Hotels';
import { useApp } from '@/store';
import { defaultGuests, duration, limits, maxNights, shift, today, type Guests, type Stay } from '@/navigation/hotel';
import './shared.scss';

export function HotelScreen({ title, children }: PropsWithChildren<{ title: string }>) {
  const { lang, mode, site, failed, reload } = useApp();
  const { t } = useTranslation();
  useEffect(() => { void Taro.setNavigationBarTitle({ title }); }, [title]);
  return <View className={'screen hotel-page ' + lang + ' ' + mode}>
    {site ? children : failed ? <Retry action={reload} /> : <View className="center">{t('common.loading')}</View>}
  </View>;
}

export function InvalidLink() {
  const { t } = useTranslation();
  return <View className="center">{t('common.empty')}
    <View className="button" onClick={() => Taro.switchTab({ url: '/pages/home/index' })}>{t('tab.home')}</View>
  </View>;
}

export function Sheet({ title, close, children }: PropsWithChildren<{ title: string; close: () => void }>) {
  return <View className="veil" onClick={close}>
    <View className="sheet" onClick={e => e.stopPropagation()}>
      <View className="row"><View className="section-title">{title}</View>
        <View className="dismiss" onClick={close}>×</View>
      </View>
      {children}
    </View>
  </View>;
}

export function GuestLabel({ value }: { value: Guests }) {
  const { t } = useTranslation();
  function part(n: number, one: string, many: string) {
    return t('hotels.guestParts.' + (n === 1 ? one : many), { n });
  }
  return <Text>{[part(value.adults, 'adult', 'adults'), value.children ? part(value.children, 'child', 'children') : '',
    part(value.rooms, 'room', 'rooms')].filter(Boolean).join(t('hotels.guestParts.separator'))}</Text>;
}

export function StayFields({ stay, change }: { stay: Stay; change: (stay: Stay) => void }) {
  const { t } = useTranslation();
  const [guests, setGuests] = useState<Guests | null>(null);
  const label = (key: string) => t('hotels.lite.guestSheet.' + key);
  const update = (patch: Partial<Stay>) => change({ ...stay, ...patch });
  return <View>
    <View className="date-fields">
      {(['checkIn', 'checkOut'] as const).map(key => {
        const arrival = key === 'checkIn';
        return <Picker key={key} className="date-picker" mode="date" value={stay[key]}
          start={arrival ? today() : shift(stay.checkIn, 1)}
          end={arrival ? shift(today(), 730) : shift(stay.checkIn, maxNights)}
          onChange={e => {
            const date = e.detail.value;
            if (!arrival) update({ checkOut: date });
            else update({ checkIn: date, checkOut: date >= stay.checkOut || stay.checkOut > shift(date, maxNights)
              ? shift(date, duration(stay)) : stay.checkOut });
          }}>
          <View className="stay-field"><View className="calendar" />
            <View><View className="label">{t('hotels.' + key)}</View>{stay[key]}</View>
          </View>
        </Picker>;
      })}
    </View>
    <View className="stay-field" onClick={() => setGuests({ adults: stay.adults, children: stay.children, rooms: stay.rooms })}>
      <View className="people" />
      <View className="grow"><View className="label">{t('hotels.guests')}</View><GuestLabel value={stay} /></View>
      <Text className="accent">›</Text>
    </View>
    <View className="citizen">
      <View className="toggle" onClick={() => update({ citizen: stay.citizen ? 0 : 1 })}>
        <Text className={'check' + (stay.citizen ? ' checked' : '')}>{stay.citizen ? '✓' : ''}</Text>
        {t('hotels.myanmarCitizen')}
      </View>
      <Text className="tip" onClick={() => Taro.showModal({ title: t('hotels.myanmarCitizen'),
        content: t('hotels.citizenTip'), showCancel: false, confirmText: t('common.confirm') })}>ⓘ</Text>
      <Text className="nights">{t('hotels.nights', { nights: duration(stay) })}</Text>
    </View>
    {guests && <Sheet title={label('title')} close={() => setGuests(null)}>
      {(Object.keys(limits) as (keyof Guests)[]).map(key => <View className="choice" key={key}>
        <View className="grow">{label(key === 'rooms' ? 'room' : key)}
          {key !== 'rooms' && <View className="muted">{label(key + 'Hint')}</View>}
        </View>
        {[-1, 1].map(step => {
          const n = guests[key] + step;
          const disabled = n < limits[key][0] || n > limits[key][1];
          return <View key={step} className="toggle">
            {step > 0 && <Text className="count">{guests[key]}</Text>}
            <View className={'step' + (disabled ? ' disabled' : '')}
              onClick={() => !disabled && setGuests({ ...guests, [key]: n })}>{step < 0 ? '−' : '+'}</View>
          </View>;
        })}
      </View>)}
      <View className="actions"><View className="accent" onClick={() => setGuests(defaultGuests)}>{label('reset')}</View>
        <View className="button" onClick={() => { update(guests); setGuests(null); }}>{label('save')}</View>
      </View>
    </Sheet>}
  </View>;
}

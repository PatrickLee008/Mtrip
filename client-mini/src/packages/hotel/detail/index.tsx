import { useEffect, useState } from 'react';
import Taro, { useRouter } from '@tarojs/taro';
import { ScrollView, Swiper, SwiperItem, Text, View } from '@tarojs/components';
import { useTranslation } from 'react-i18next';
import { formatMoney } from '@shared';
import { loadDetail, loadReviews } from '@/api/catalog';
import type { Detail } from '@/api/models';
import { Photo, Retry, Summary } from '@/components/Hotels';
import { duration, readRoute, type Stay } from '@/navigation/hotel';
import { useApp } from '@/store';
import { GuestLabel, HotelScreen, InvalidLink, Sheet, StayFields } from '../shared';
import { Pagination, usePages } from '../usePages';
import './index.scss';

const tabs = ['rooms', 'overview', 'amenities', 'nearby', 'reviews', 'policies'] as const;
type Tab = typeof tabs[number];

export default function HotelDetail() {
  const { t } = useTranslation();
  const { params } = useRouter();
  const { siteId } = useApp();
  const route = readRoute(params, siteId, true);
  return <HotelScreen title={t('hotels.lite.detailTitle')}>
    {route ? <Property id={route.propertyId} initial={route.stay} /> : <InvalidLink />}
  </HotelScreen>;
}

function Property({ id, initial }: { id: number; initial: Stay }) {
  const { t } = useTranslation();
  const { lang, mode, siteId } = useApp();
  const [stay, setStay] = useState(initial);
  const [draft, setDraft] = useState<Stay | null>(null);
  const [tab, setTab] = useState<Tab>('rooms');
  const [detail, setDetail] = useState<Detail>();
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let current = true;
    setDetail(undefined);
    setError(false);
    loadDetail({ lang, siteId }, id, stay).then(data => {
      if (current) setDetail(data);
    }).catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [id, siteId, lang, stay, attempt]);

  if (error) return <Retry action={() => retry(attempt + 1)} />;
  if (!detail) return <View className="center">{t('common.loading')}</View>;
  const lite = mode === 'lite';
  const gallery = detail.images.length ? detail.images : [''];
  const location = detail.location;
  return <View>
    {!lite && <Swiper className="gallery" indicatorDots={gallery.length > 1} indicatorActiveColor="#ffffff" circular>
      {gallery.map((src, i) => <SwiperItem key={src}>
        <Photo src={src} preview={gallery} fallback={(id + i) % 2 ? 'resort' : 'lobby'} />
      </SwiperItem>)}
    </Swiper>}
    <View className="panel property">
      <Summary hotel={detail} />
      <View className="property-links">
        {location && <Text onClick={() => Taro.openLocation({ ...location, name: detail.title, address: detail.address })}>
          {t('hotels.lite.seeMap')} ›</Text>}
        {lite && <Text onClick={() => setTab('overview')}>{t('hotels.lite.viewHotelDetail')} ›</Text>}
        <Text onClick={() => setTab('policies')}>{t('hotels.lite.hotelPolicy')} ›</Text>
      </View>
      <View className="row edit" onClick={() => setDraft(stay)}>
        <View className="grow">
          <View>{stay.checkIn.slice(5)} – {stay.checkOut.slice(5)} · {t('hotels.nights', { nights: duration(stay) })}</View>
          <GuestLabel value={stay} />
          {!!stay.citizen && <View>{t('hotels.myanmarCitizen')}</View>}
        </View>
        <Text className="accent">{t('changeStay')} ›</Text>
      </View>
    </View>
    {(!lite || tab !== 'rooms') && <ScrollView className="strip tabs" scrollX scrollIntoView={'tab-' + tab}>
      {tabs.map(key => <View id={'tab-' + key} key={key} className={'tab' + (tab === key ? ' selected' : '')}
        onClick={() => setTab(key)}>{t('hotels.detail.tabs.' + key)}</View>)}
    </ScrollView>}
    {tab === 'rooms' ? <View>
      <View className="section-title">{t(lite ? 'hotels.lite.chooseRoom' : 'hotels.detail.rooms.title')}</View>
      {!detail.rooms.length && <View className="center">{t('unavailable')}</View>}
      {detail.rooms.map(room => <Room key={room.id} room={room} />)}
    </View> : tab === 'reviews' ? <Reviews id={id} /> : <Info detail={detail} tab={tab} />}
    {draft && <Sheet title={t('changeStay')} close={() => setDraft(null)}>
      <StayFields stay={draft} change={setDraft} />
      <View className="button" onClick={() => { setStay(draft); setDraft(null); setTab('rooms'); }}>{t('common.confirm')}</View>
    </Sheet>}
  </View>;
}

function Room({ room }: { room: Detail['rooms'][number] }) {
  const { t } = useTranslation();
  const { mode, lang, site } = useApp();
  const [expanded, setExpanded] = useState(false);
  const money = (value: number) => formatMoney(value, room.currency || site?.currency, lang);
  const label = (key: string) => t('hotels.detail.rooms.' + key);
  const size = room.area ? room.area + ' ' + label('units.' + room.unit) : '';
  const bed = room.bed && t('bedTypes.' + room.bed.toLowerCase(), { defaultValue: room.bed });
  const beds = bed && room.beds > 1 ? t('hotels.detail.rooms.bedsMultiple', { bed, beds: room.beds }) : bed;
  const cancel = room.cancel === 1 ? 'freeCancel' : room.cancel === 2 ? 'tieredRefund' : room.cancel === 3 ? 'nonRefundable' : '';
  return <View className="panel room-card">
    <View className="room-intro">
      <Photo src={room.images[0] || ''} preview={room.images} fallback={room.id % 2 ? 'suite' : 'room'} />
      <View className="grow">
        <View className="room-title">{room.title}</View>
        <View className="muted">{[size, beds].filter(Boolean).join(' · ')}</View>
        {room.guests > 0 && <View className="muted">{t('hotels.detail.rooms.guests', { guests: room.guests })}</View>}
        <View className="muted">{t(room.breakfast ? 'hotels.detail.rooms.breakfast' : 'hotels.lite.room.noBreakfast')}</View>
      </View>
    </View>
    {room.description && <View className="muted extra">{room.description}</View>}
    {room.facilities.length > 0 && <View className="perks">{room.facilities.map(key =>
      <Text key={key}>{t('hotels.detail.rooms.amenities.' + key, { defaultValue: key })}</Text>)}</View>}
    {cancel && <View className="muted">{t('hotels.lite.policy.' + cancel)}</View>}
    <View className="row rate">
      {room.nightly ? <View>
        <View className="price">{money(room.nightly)} <Text className="unit">{label('perNight')}</Text></View>
        {mode === 'lite' && <View className="muted">{label('averageNight')}</View>}
      </View> : <Text className="muted">{room.stock === 0 ? label('soldOut') : t('unavailable')}</Text>}
      {room.nightly && room.stock <= 5 && <Text className="notice">{t('hotels.detail.rooms.left', { rooms: room.stock })}</Text>}
    </View>
    {room.nightly && room.rates.length > 0 && <View>
      <View className="rate-link" onClick={() => setExpanded(!expanded)}>{label('viewRates')} {expanded ? '−' : '+'}</View>
      {expanded && <View className="rate-details">
        <View className="muted">{label('rateNote')}</View>
        {room.rates.map(rate => rate.amount && <View className="row" key={rate.date}>
          <Text>{rate.date}</Text><Text>{money(rate.amount)}</Text>
        </View>)}
        {room.total && <View className="row subtotal"><Text>{label('roomSubtotal')}</Text><Text>{money(room.total)}</Text></View>}
      </View>}
    </View>}
  </View>;
}

function Info({ detail, tab }: { detail: Detail; tab: Exclude<Tab, 'rooms' | 'reviews'> }) {
  const { t } = useTranslation();
  const { policy } = detail;
  const lines = {
    overview: [detail.description, detail.address],
    amenities: detail.amenities,
    nearby: detail.nearby,
    policies: [policy.arrival && t('hotels.checkIn') + ' ' + policy.arrival,
      policy.departure && t('hotels.checkOut') + ' ' + policy.departure, ...policy.notes],
  }[tab].filter(Boolean);
  return <View className="panel">
    {tab === 'overview' && <View className="overview-photo">
      <Photo src={detail.image} preview={detail.images} fallback={detail.id % 2 ? 'resort' : 'lobby'} />
    </View>}
    {lines.map((line, i) => <View className="info-line" key={i}>{line}</View>)}
    {!lines.length && <View className="center">{t('common.empty')}</View>}
  </View>;
}

function Reviews({ id }: { id: number }) {
  const { t } = useTranslation();
  const { lang, siteId } = useApp();
  const reviews = usePages(page => loadReviews({ lang, siteId }, id, page), [lang, siteId, id].join('/'));
  return <View>
    {reviews.items.map(item => <View className="panel review" key={item.id}>
      <View className="row"><Text>{item.author}</Text><Text className="accent">{item.score}/10</Text></View>
      <View className="muted">{item.date}</View>
      <View className="info-line">{item.content}</View>
      {item.reply && <View className="offer">{t('hotels.lite.reviews.replyFrom')} · {item.reply}</View>}
    </View>)}
    <Pagination state={reviews} empty={t('hotels.detail.reviews.noReviews')} />
  </View>;
}

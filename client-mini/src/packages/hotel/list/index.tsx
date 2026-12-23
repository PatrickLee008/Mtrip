import { useState } from 'react';
import Taro, { useRouter } from '@tarojs/taro';
import { Picker, ScrollView, Text, View } from '@tarojs/components';
import { useTranslation } from 'react-i18next';
import { search } from '@/api/catalog';
import { Hotels } from '@/components/Hotels';
import { hotelUrl, readRoute, type Stay } from '@/navigation/hotel';
import { useApp } from '@/store';
import { GuestLabel, HotelScreen, InvalidLink, Sheet } from '../shared';
import { Pagination, usePages } from '../usePages';

const sorts = { default: 'recommended', price_asc: 'priceAsc', price_desc: 'priceDesc', star: 'star', rating: 'rating' };
const options = { breakfast: 'breakfast', freeCancel: 'freeCancellation', payAtHotel: 'payAtHotel' };
const defaults = { breakfast: 0, freeCancel: 0, payAtHotel: 0, reviewScore: 0, starLevel: 0, amenities: '' };

export default function List() {
  const { t } = useTranslation();
  const { params } = useRouter();
  const { siteId } = useApp();
  const route = readRoute(params, siteId, false);
  return <HotelScreen title={t('hotels.lite.chooseHotel')}>
    {route ? <Results stay={route.stay} /> : <InvalidLink />}
  </HotelScreen>;
}

function Results({ stay }: { stay: Stay }) {
  const { t } = useTranslation();
  const { lang, siteId, mode } = useApp();
  const [filters, setFilters] = useState(defaults);
  const [draft, setDraft] = useState<typeof defaults | null>(null);
  const [sort, setSort] = useState(0);
  const labels = Object.values(sorts).map(k => t('hotels.results.sort.' + k));
  const sortBy = Object.keys(sorts)[sort];
  const results = usePages(page => search({ lang, siteId }, stay, { ...filters, sortBy }, page),
    JSON.stringify({ siteId, lang, stay, filters, sortBy }));
  const filterCount = Object.values(filters).filter(Boolean).length;
  const chip = (title: string, selected: boolean, action: () => void) =>
    <View key={title} className={'chip' + (selected ? ' active' : '')} onClick={action}>{title}</View>;
  function edit() {
    const pages = Taro.getCurrentPages();
    if (pages[pages.length - 2]?.route === 'packages/hotel/search/index') void Taro.navigateBack();
    else void Taro.redirectTo({ url: hotelUrl(siteId, stay, 'search') });
  }
  return <View>
    <View className="row results-bar">
      <View className="stay-summary grow" onClick={edit}>
        <View className="destination">{stay.keyword || t('hotels.lite.anywhere')}</View>
        <View>{stay.checkIn.slice(5)} – {stay.checkOut.slice(5)} · <GuestLabel value={stay} /></View>
        {!!stay.citizen && <View>{t('hotels.myanmarCitizen')}</View>}
      </View>
      <View className="filter-link" onClick={() => setDraft(filters)}>{t('hotels.filter.title')}{filterCount ? ' (' + filterCount + ')' : ''}</View>
    </View>
    <ScrollView className="strip" scrollX showScrollbar={false}>
      <Picker className="sort" mode="selector" value={sort} range={labels} onChange={e => setSort(Number(e.detail.value))}>
        <View className={'chip' + (sort ? ' active' : '')}>{sort ? labels[sort] : t('hotels.results.sortBy')} ﹀</View>
      </Picker>
      {mode === 'full' && chip(t('hotels.results.chips.rating4'), filters.reviewScore === 4,
        () => setFilters({ ...filters, reviewScore: filters.reviewScore === 4 ? 0 : 4 }))}
      {(['freeCancel', 'breakfast'] as const).map(key => chip(t('hotels.filter.options.' + options[key]),
        !!filters[key], () => setFilters({ ...filters, [key]: filters[key] ? 0 : 1 })))}
    </ScrollView>
    <View className="section-title">
      {mode === 'lite' || !results.total ? t('hotels.lite.chooseHotel') : t('hotels.results.found', { total: results.total })}
    </View>
    {mode === 'full' && results.total > 0 && <View className="muted tax">{t('hotels.results.taxNote')}</View>}
    <Hotels rows={results.items} stay={stay} />
    <Pagination state={results} empty={t('hotels.results.empty')} />
    {!results.busy && !results.items.length && !results.error &&
      <View className="button" onClick={filterCount ? () => setFilters(defaults) : edit}>
        {t(filterCount ? 'hotels.filter.reset' : 'changeStay')}
      </View>}
    {draft && <Sheet title={t('hotels.filter.title')} close={() => setDraft(null)}>
      <View className="filter-title">{t('hotels.filter.popular')}</View>
      {(Object.keys(options) as (keyof typeof options)[]).map(key => chip(t('hotels.filter.options.' + options[key]),
        !!draft[key], () => setDraft({ ...draft, [key]: draft[key] ? 0 : 1 })))}
      {chip(t('hotels.filter.options.wifi'), !!draft.amenities, () => setDraft({ ...draft, amenities: draft.amenities ? '' : 'wifi' }))}
      <View className="filter-title">{t('hotels.filter.starRating')}</View>
      {[1, 2, 3, 4, 5].map(n => chip(t('hotels.filter.starsLabel', { stars: n }), draft.starLevel === n,
        () => setDraft({ ...draft, starLevel: draft.starLevel === n ? 0 : n })))}
      <View className="filter-title">{t('hotels.filter.reviewScore')}</View>
      {[7, 8, 9].map(score => chip(t('hotels.filter.scoreAtLeast', { score }), draft.reviewScore === score / 2,
        () => setDraft({ ...draft, reviewScore: draft.reviewScore === score / 2 ? 0 : score / 2 })))}
      <View className="actions"><View className="accent" onClick={() => setDraft(defaults)}>{t('hotels.filter.reset')}</View>
        <View className="button" onClick={() => { setFilters(draft); setDraft(null); }}>{t('common.confirm')}</View>
      </View>
    </Sheet>}
  </View>;
}

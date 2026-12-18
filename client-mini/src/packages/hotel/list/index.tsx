import { useEffect, useRef, useState } from 'react';
import { Input, Text, View } from '@tarojs/components';
import { useTranslation } from 'react-i18next';
import { search } from '@/api/catalog';
import type { Hotel } from '@/api/models';
import { Hotels, Retry } from '@/components/Hotels';
import { useApp } from '@/store';

export default function List() {
  const { t } = useTranslation();
  const { lang, mode, site, siteId, rows, failed, reload } = useApp();
  const [draft, setDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const [items, setItems] = useState<Hotel[]>([]);
  const [next, setNext] = useState(1);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const ticket = useRef(0);

  async function load(page: number, term: string) {
    const request = ++ticket.current;
    setBusy(true);
    setError(false);
    if (page === 1) {
      setItems([]);
      setKeyword(term);
      setNext(1);
    }
    try {
      const result = await search({ lang, siteId }, term, page);
      if (request !== ticket.current) return;
      setItems(old => page === 1 ? result.list : old.concat(result.list));
      setNext(page * result.pageSize < result.total ? page + 1 : 0);
    } catch {
      if (request === ticket.current) setError(true);
    } finally {
      if (request === ticket.current) setBusy(false);
    }
  }

  useEffect(() => {
    if (site) void load(1, '');
    return () => { ticket.current++; };
  }, [site, lang]);

  const submit = () => { if (site) void load(1, draft.trim()); };
  const fallback = error && next === 1 && rows.length > 0;
  return <View className={'screen ' + mode + ' ' + lang}>
    <View className="heading">{t('quickAction.hotels')}</View>
    <View className="search-box">
      <Input className="field" value={draft} placeholder={t('searchHotel')} confirmType="search"
        onInput={event => setDraft(event.detail.value)} onConfirm={submit} />
      <Text className="accent" onClick={submit}>{t('common.search')}</Text>
    </View>
    {fallback && <View className="notice">{t('listFailed')}</View>}
    <Hotels rows={fallback ? rows : items} />
    {!site && failed ? <Retry action={reload} /> : busy || !site ? <View className="center">{t('common.loading')}</View> :
      error ? <Retry action={() => load(next, keyword)} /> :
      next ? <View className="button" onClick={() => load(next, keyword)}>{t('common.loadMore')}</View> :
      <View className="center">{t(items.length ? 'common.noMore' : 'common.empty')}</View>}
  </View>;
}

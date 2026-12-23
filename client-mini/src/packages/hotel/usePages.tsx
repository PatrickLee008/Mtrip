import { useEffect, useRef, useState } from 'react';
import { View } from '@tarojs/components';
import { useTranslation } from 'react-i18next';
import type { PageData } from '@shared';
import { Retry } from '@/components/Hotels';

export function usePages<T>(request: (page: number) => Promise<PageData<T>>, key: string) {
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [next, setNext] = useState(1);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const ticket = useRef(0);
  async function load(page: number) {
    const id = ++ticket.current;
    setError(false);
    setBusy(true);
    try {
      const result = await request(page);
      if (id !== ticket.current) return;
      setItems(old => page === 1 ? result.list : old.concat(result.list));
      setTotal(result.total);
      setNext(page * result.pageSize < result.total ? page + 1 : 0);
    } catch {
      if (id === ticket.current) setError(true);
    } finally {
      if (id === ticket.current) setBusy(false);
    }
  }
  useEffect(() => {
    setItems([]);
    setTotal(0);
    setNext(1);
    void load(1);
    return () => { ticket.current++; };
  }, [key]);
  return { items, total, next, busy, error, more: () => load(next) };
}

export function Pagination({ state, empty }: { state: ReturnType<typeof usePages>; empty: string }) {
  const { t } = useTranslation();
  if (state.busy) return <View className="center">{t('common.loading')}</View>;
  if (state.error) return <Retry action={state.more} />;
  if (state.next) return <View className="button" onClick={state.more}>{t('common.loadMore')}</View>;
  return <View className="center">{state.items.length ? t('common.noMore') : empty}</View>;
}

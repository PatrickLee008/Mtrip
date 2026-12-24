import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { realRoomCartEntry } from '@/components/hotel/HotelRoomsTab';
import { priceCurrency, useRoomCurrencyCheck } from '@/components/hotel/hotelPricing';
import type { RootStackParamList } from '@/navigation/types';
import { useCommonStore } from '@/store/commonStore';
import { initialRoomQuantity, nightsBetween, useRoomCartStore } from '@/store/roomCartStore';
import { useSiteStore } from '@/store/siteStore';
import type { GoodsDetail } from '@/types/models';
import { cartTripItems, useCartQuote } from './useTripQuote';

/** 查看房型不改车。点击预订时才把价格卡预览的整份选择交给结账页。 */
export function useRoomSelection(detail: GoodsDetail | null, params: RootStackParamList['RoomDetail']) {
  const { t } = useTranslation();
  const { goodsId, skuId, checkIn, checkOut, citizen, rooms } = params;
  const selected = useRoomCartStore(s => s.propertyId === goodsId && s.checkIn === checkIn &&
    s.checkOut === checkOut && Boolean(s.citizen) === Boolean(citizen) ? s.items : undefined);
  const siteCurrency = useSiteStore(s => s.currency);
  const checkCurrency = useRoomCurrencyCheck();
  const showToast = useCommonStore(s => s.showToast);
  const sku = detail?.skus.find(room => room.id === skuId);
  const currency = priceCurrency(sku?.currency, siteCurrency);
  const nights = nightsBetween(checkIn, checkOut);
  const items = useMemo(() => {
    if (!detail || !sku) return [];
    // 外币房型仅展示该房型报价，不与本站点购物车相加。
    const existing = currency === siteCurrency ? selected ?? [] : [];
    const choices = existing.map(item => ({ id: item.sku?.id, quantity: item.quantity }));
    if (!choices.some(item => item.id === skuId)) {
      choices.push({ id: skuId, quantity: initialRoomQuantity(rooms) });
    }
    return choices.map(({ id, quantity }) => {
      const index = detail.skus.findIndex(room => room.id === id);
      if (index < 0) return null;
      const entry = realRoomCartEntry(detail.skus[index], index, t);
      return { ...entry.extra, roomKey: entry.roomKey, sku: entry.sku, price: entry.price, quantity };
    });
  }, [detail, sku, skuId, currency, siteCurrency, selected, rooms, t]);

  const valid = items.filter((item): item is NonNullable<typeof item> => item !== null);
  const unavailable = valid.find(item => item.sku.available != null && item.quantity > item.sku.available);
  const foreign = valid.find(item => priceCurrency(item.sku.currency, siteCurrency) !== siteCurrency);
  // 已选房型的币种可能在浏览期间被商户修改。此时不能将不同币种合并成一个总数。
  const lines = foreign ? valid.filter(item => item.sku.id === skuId) : valid;
  const complete = lines.length > 0 && lines.length === items.length;
  const quoteItems = complete && !unavailable && !foreign && checkIn && checkOut
    ? cartTripItems(goodsId, lines, checkIn, checkOut, citizen) : [];
  const quote = useCartQuote(quoteItems);
  const amounts = lines.map((item, index) => quote?.items[index]?.original ??
    (item.sku.stay_total_price ?? item.price * nights) * item.quantity);
  const total = quote?.payAmount ?? amounts.reduce((sum, amount) => sum + amount, 0);

  function reserve() {
    if (foreign && !checkCurrency(foreign.sku)) return false;
    if (!detail || !complete || unavailable) {
      const left = unavailable?.sku.available;
      showToast(left ? t('hotels.detail.rooms.left', { rooms: left }) : t('hotels.detail.rooms.soldOut'));
      return false;
    }
    useRoomCartStore.setState({
      propertyId: goodsId, hotelName: detail.goods_name, hotelAmenities: detail.amenities,
      checkIn, checkOut, citizen, items: lines,
    });
    return true;
  }

  return {
    reserve, lines, amounts, total, currency, nights,
    discount: quote?.longstayDiscount ?? 0,
    count: lines.reduce((sum, item) => sum + item.quantity, 0),
  };
}

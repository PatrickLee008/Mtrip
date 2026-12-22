import { useTranslation } from 'react-i18next';

import { useCommonStore } from '@/store/commonStore';
import { useSiteStore } from '@/store/siteStore';
import type { GoodsItem, GoodsSku } from '@/types/models';

/** 只格式化报价币种，不做汇率换算。旧接口缺少币种时沿用站点设置。 */
export function priceCurrency(code: string | null | undefined, fallback: string): string {
  const normalized = code?.trim().toUpperCase();
  return normalized && /^[A-Z]{3}$/.test(normalized) ? normalized : fallback;
}

export function startingCurrency(
  hotel: Pick<GoodsItem, 'currency' | 'minPriceCitizenCurrency'> | null,
  site: string,
  citizen = false,
): string {
  const standard = priceCurrency(hotel?.currency, site);
  return citizen ? priceCurrency(hotel?.minPriceCitizenCurrency, standard) : standard;
}

/** 与 MMQR 的房型/站点校验保持一致，避免在单币种购物车中合并不同币种的报价。 */
export function useRoomCurrencyCheck() {
  const { t } = useTranslation();
  const showToast = useCommonStore(s => s.showToast);
  return (room?: GoodsSku) => {
    if (!room?.currency) return true;
    const site = useSiteStore.getState();
    const currency = priceCurrency(room.currency, site.currency);
    if (currency === site.currency) return true;
    showToast(t('hotels.roomCurrencyUnavailable', { currency }));
    return false;
  };
}

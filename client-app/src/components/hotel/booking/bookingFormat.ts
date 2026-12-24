/**
 * 订房流程的日期 / 晚数文案助手
 *
 * 设计稿里同一个日期有四种写法:
 *   「Thu, 4 Jun」摘要条与复核卡 /「4 Jun」支付页汇总 /「Thu, 4 Jun 2025」成功页 /「Jun 2, 2024」取消政策
 * 跟随当前语言。短日期复用日历的缅文月份，兼容缺少缅文日期数据的设备。
 *
 * 晚数不走 i18next 的复数机制 —— 本仓库既有约定是避开保留字 `count`,
 * 所以用 `nights.one` / `nights.many` 两个显式键(见 `hotels.booking.nights`)。
 */

import type { TFunction } from 'i18next';
import type { GoodsSku } from '@/types/models';
import { formatCalendarDate } from '@/utils/format';

export const DEFAULT_STAY_NIGHTS = 1;

type GuestCounts = { adults: number; children?: number; rooms: number };

export function guestRoomLabel(t: TFunction, { adults, children = 0, rooms }: GuestCounts): string {
  const adult = t(adults === 1 ? 'hotels.guestParts.adult' : 'hotels.guestParts.adults', { n: adults });
  const child = t(children === 1 ? 'hotels.guestParts.child' : 'hotels.guestParts.children', { n: children });
  const room = t(rooms === 1 ? 'hotels.guestParts.room' : 'hotels.guestParts.rooms', { n: rooms });
  return (children > 0 ? [adult, child, room] : [adult, room]).join(t('hotels.guestParts.separator'));
}

/** 购物车与预订页按晚预估，保留精度到合计后再显示，最终以服务端试算为准。 */
export function estimatedNightlyPrice(room: GoodsSku): number {
  return room.stay_total_price != null && room.stay_rates?.length
    ? room.stay_total_price / room.stay_rates.length
    : Number(room.stay_nightly_price ?? room.base_price);
}

/** `YYYY-MM-DD` → Date(本地时区,避免 UTC 解析导致差一天) */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/**
 * 今天起 n 天后的 `YYYY-MM-DD`。真实下单要用它挑默认入离日 ——
 * 演示数据那组日期(2026-06-04)早已过去,后端 `order/create` 会以
 * 「使用日期不能早于今天」直接拒掉。
 */
export function dayAfter(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/**
 * 校正一组入离日期,返回可以直接下单的 `{checkIn, checkOut}`。
 *
 * 三种情况回落到与搜索页相同的默认区间（今天入住，明天退房）:
 * 没传、离店不晚于入住、入住早于今天 —— 最后一条是后端 `order/create` 的硬校验
 * (「使用日期不能早于今天」),搜索页留在页面上的旧日期很容易踩到。
 *
 * 兜底**不能**写成「明天起 1 晚」:从「我的精选」这类不带日期的入口进酒店详情时,
 * 向导会把住宿静默挪到明天/后天,而商户以为订的是今天 —— 客房管理的「今日可售」
 * 是按日期算的,自然不动,这曾被当成 bug 报回来(见 docs/plans/20)。
 */
export function normalizeDates(
  checkIn?: string,
  checkOut?: string,
): { checkIn: string; checkOut: string } {
  const fallback = { checkIn: dayAfter(0), checkOut: dayAfter(DEFAULT_STAY_NIGHTS) };
  if (!checkIn || !checkOut) return fallback;
  if (nightsBetween(checkIn, checkOut) < 1) return fallback;
  if (checkIn < fallback.checkIn) return fallback;
  return { checkIn, checkOut };
}

/** 「Thu, 4 Jun」 */
export function formatWeekdayDate(key: string, locale: string): string {
  return parseDateKey(key).toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

/** 「4 Jun」 */
export function formatDayMonth(key: string, locale: string): string {
  return formatCalendarDate(parseDateKey(key), locale, { day: 'numeric', month: 'short' });
}

/** 「Thu, 4 Jun 2025」 */
export function formatWeekdayDateYear(key: string, locale: string): string {
  return parseDateKey(key).toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** 「Jun 2, 2024」(取消政策里的最后免费取消日) */
export function formatMonthDayYear(key: string, locale: string): string {
  return parseDateKey(key).toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * 日历点选入住 / 离店(搜索页日期浮层与订房第 1 步日历共用):
 * 还没选或已成区间 → 点的日子作为新的第一个日期;已有第一个日期时,点之后的日子收尾为离店,
 * 点之前的日子则两者对调(先点的变离店、后点的变入住),点同一天保持不变。
 */
export function pickStayRange(
  checkIn: string,
  checkOut: string,
  key: string,
): { checkIn: string; checkOut: string } {
  if (!checkIn || checkOut) return { checkIn: key, checkOut: '' };
  if (key === checkIn) return { checkIn, checkOut: '' };
  return key < checkIn ? { checkIn: key, checkOut: checkIn } : { checkIn, checkOut: key };
}

/** 两个日期键之间的晚数 */
export function nightsBetween(checkIn: string, checkOut: string): number {
  if (!checkIn || !checkOut) return 0;
  const ms = parseDateKey(checkOut).getTime() - parseDateKey(checkIn).getTime();
  return Math.max(Math.round(ms / 86_400_000), 0);
}

/** 「1 Night」/「2 Nights」 */
export function nightsLabel(t: TFunction, nights: number): string {
  return nights === 1 ? t('hotels.booking.nights.one') : t('hotels.booking.nights.many', { nights });
}

export function roomSubtotalLabel(t: TFunction, rooms: number, nights: number) {
  return t('hotels.booking.lite.roomSubtotal', {
    rooms: t(rooms === 1 ? 'hotels.booking.lite.roomsValue.one' : 'hotels.booking.lite.roomsValue.many', { count: rooms }),
    nights: nightsLowerLabel(t, nights),
  });
}

/** 「1 night」/「2 nights」(价格明细行里小写) */
export function nightsLowerLabel(t: TFunction, nights: number): string {
  return nights === 1
    ? t('hotels.booking.nightsLower.one')
    : t('hotels.booking.nightsLower.many', { nights });
}

/** 免费取消截止日 = 入住日前两天(设计稿写死 Jun 2 对 Jun 4 入住,即 -2 天) */
export function freeCancelDeadline(checkIn: string): string {
  const d = parseDateKey(checkIn);
  d.setDate(d.getDate() - 2);
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/**
 * 结账页「取消政策」文案(完整模式复核页与关怀模式确认页共用)。
 *
 * 真实商品按房型的退改规则出文案,口径与后端 `OrderController::computeRefund` 一致:
 *   没配规则 / rule_type 1 → 免费取消(全额退回 mTrip 钱包);2 → 阶梯退款;3 → 不可退。
 * 以前完整模式一律显示「入住前 48 小时可免费取消;{入住日 − 2 天} 之后不予退款」——
 * 既不是后端的实际口径,当天/次日入住时截止日还会落在过去。
 * 演示数据(没有后端规则)仍用设计稿文案。
 */
export function cancellationPolicyText(
  t: TFunction,
  lang: string,
  opts: { demo: boolean; checkIn: string; rules: Array<{ rule_type: number }> },
): string {
  if (opts.demo) {
    return t('hotels.booking.review.cancellationDesc', {
      date: formatMonthDayYear(freeCancelDeadline(opts.checkIn), lang),
    });
  }
  const type = opts.rules[0]?.rule_type ?? 1;
  if (type === 3) return t('hotels.lite.policy.nonRefundable');
  if (type === 2) return t('hotels.lite.policy.tieredRefund');
  return t('hotels.lite.policy.freeCancel');
}

/**
 * 格式化工具:多币种金额 / 时间 / 脱敏(GDPR)
 */

import { CURRENCY_SYMBOLS, ZERO_DECIMAL_CURRENCIES } from '@/config/global';

export function myanmarDigits(value: number | string): string {
  return String(value).replace(/[0-9]/g, digit => '၀၁၂၃၄၅၆၇၈၉'[Number(digit)]);
}

// Burmese locale data is optional in Android and desktop Intl builds.
const myMonths = ['ဇန်နဝါရီ', 'ဖေဖော်ဝါရီ', 'မတ်', 'ဧပြီ', 'မေ', 'ဇွန်', 'ဇူလိုင်', 'ဩဂုတ်', 'စက်တင်ဘာ', 'အောက်တိုဘာ', 'နိုဝင်ဘာ', 'ဒီဇင်ဘာ'];
const myShortMonths = ['ဇန်', 'ဖေ', 'မတ်', 'ဧ', 'မေ', 'ဇွန်', 'ဇူ', 'ဩ', 'စက်', 'အောက်', 'နို', 'ဒီ'];
const myWeekdays = ['တနင်္ဂနွေ', 'တနင်္လာ', 'အင်္ဂါ', 'ဗုဒ္ဓဟူး', 'ကြာသပတေး', 'သောကြာ', 'စနေ'];

export function formatCalendarDate(date: Date, locale: string, options: Intl.DateTimeFormatOptions): string {
  if (locale !== 'my-MM') return date.toLocaleDateString(locale, options);
  const parts = [];
  if (options.year) parts.push(myanmarDigits(date.getFullYear()));
  if (options.month) parts.push((options.month === 'short' ? myShortMonths : myMonths)[date.getMonth()]);
  if (options.day) parts.push(myanmarDigits(date.getDate()));
  if (options.weekday) {
    const day = myWeekdays[date.getDay()];
    parts.push(options.weekday === 'narrow' ? day[0] : day);
  }
  return parts.join(' ');
}

/** Format display prices independently of amounts sent to checkout. */
export function formatMoney(amount: number | string, currency = 'EUR', locale?: string): string {
  const formatted = formatAmount(amount, currency);
  if (formatted === '-') return formatted;
  if (locale === 'my-MM' && currency === 'MMK') return `${myanmarDigits(formatted)} ကျပ်`;
  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  return symbol + formatted;
}

/**
 * 只要数字部分的金额(千分位,币种小数位规则同 formatMoney)
 * 用于设计稿把币种码与数字分开排版的地方(如「更多」页的钱包卡:MMK / 250,000)
 */
export function formatAmount(amount: number | string, currency = 'EUR'): string {
  const value = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(value)) return '-';
  const digits = ZERO_DECIMAL_CURRENCIES.includes(currency) ? 0 : 2;
  const [int, dec] = value.toFixed(digits).split('.');
  const withComma = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return dec ? `${withComma}.${dec}` : withComma;
}

/** 日期:2026-07-28 或含时间 */
export function formatDate(input?: string | number | Date | null, withTime = false): string {
  if (!input) return '-';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return typeof input === 'string' ? input : '-';
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (!withTime) return date;
  return `${date} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 手机号脱敏:138****8000(后端已脱敏,此处兜底) */
export function maskMobile(mobile?: string | null): string {
  if (!mobile) return '';
  if (mobile.length < 7) return mobile;
  return `${mobile.slice(0, 3)}****${mobile.slice(-4)}`;
}

/** 邮箱脱敏:a***@x.com */
export function maskEmail(email?: string | null): string {
  if (!email || !email.includes('@')) return email ?? '';
  const [name, domain] = email.split('@');
  return `${name.slice(0, 1)}***@${domain}`;
}

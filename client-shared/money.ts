/** 货币符号(多币种展示,站点 currency 驱动) */
export const CURRENCY_SYMBOLS: Record<string, string> = {
  EUR: '€',
  USD: '$',
  GBP: '£',
  JPY: '¥',
  CNY: '¥',
  THB: '฿',
  // MMK 不配符号:设计稿写作「MMK 185,000」,走 formatMoney 的「币种码 + 空格」兜底
};

/** 不带小数位的币种(设计稿 MMK 写作 185,000 而非 185,000.00) */
export const ZERO_DECIMAL_CURRENCIES = ['MMK', 'JPY', 'KRW', 'VND'];

export function myanmarDigits(value: number | string): string {
  return String(value).replace(/[0-9]/g, digit => '၀၁၂၃၄၅၆၇၈၉'[Number(digit)]);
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

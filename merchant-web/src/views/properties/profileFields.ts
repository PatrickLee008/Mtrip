export const IMAGE_LIMIT = 30;

export function cleanPhone(value: string): string {
  return value.replace(/[^\d+ ()-]/g, '').replace(/(?!^)\+/g, '');
}

export function cleanCoordinate(value: string): string {
  // 保留方向和符号交给解析器一起校验，避免把 16W 或 -16N 静默改成有效纬度。
  if (/[NSEW]/i.test(value)) return value;
  const [integer, ...fraction] = value.replace(/[^\d.+-]/g, '').replace(/(?!^)[+-]/g, '').split('.');
  return fraction.length ? integer + '.' + fraction.join('') : integer;
}

export function parseCoordinate(value: string, max: 90 | 180): number | undefined {
  const parts = /^([NSEW])?\s*([+-]?)(\d+\.?\d*|\.\d+)\s*([NSEW])?$/.exec(value.trim().toUpperCase());
  if (!parts) return;
  const [, prefix, sign, decimal, suffix] = parts;
  const magnitude = Number(decimal);
  if (magnitude > max || (prefix && suffix)) return;
  const direction = prefix || suffix;
  if (!direction) return sign === '-' ? -magnitude : magnitude;
  if (!(max === 90 ? 'NS' : 'EW').includes(direction)) return;
  const negative = direction === 'S' || direction === 'W';
  if (sign && (sign === '-') !== negative) return;
  return negative ? -magnitude : magnitude;
}

export function coordinates(lat: string, lng: string): [number, number] | undefined {
  const latitude = parseCoordinate(lat, 90);
  const longitude = parseCoordinate(lng, 180);
  if (latitude !== undefined && longitude !== undefined) return [latitude, longitude];
}

export function websiteHref(value: string): string | undefined {
  const text = value.trim();
  if (!text || /[\s\\\u0000-\u001f]/.test(text) || /^[/#?]/.test(text)) return;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text);
    if (url.username || url.password || !url.hostname.includes('.')) return;
    if (url.hostname.split('.').some(label => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label))) return;
    return url.href;
  } catch {
    return;
  }
}

export const limits = { rooms: [1, 9], adults: [1, 30], children: [0, 10] } as const;
export const defaultGuests = { rooms: 1, adults: 2, children: 0 };
export type Guests = typeof defaultGuests;
export type Stay = Guests & { checkIn: string; checkOut: string; citizen: number; keyword: string };
export const maxNights = 365;

export function today(now = new Date()) {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

// Date-only values are independent of the device's UTC offset and daylight savings.
function day(date: string) {
  return Date.parse(date + 'T00:00:00Z') / 86400000;
}
export function shift(date: string, days: number) {
  return new Date((day(date) + days) * 86400000).toISOString().slice(0, 10);
}
export function duration(stay: Stay) {
  return day(stay.checkOut) - day(stay.checkIn);
}
export function initialStay(checkIn = today()): Stay {
  return { ...defaultGuests, keyword: '', checkIn, checkOut: shift(checkIn, 1), citizen: 0 };
}

export function hotelUrl(siteId: number, stay: Stay, propertyId?: number | 'search') {
  const { checkIn, checkOut, adults, children, rooms, citizen, keyword } = stay;
  const fields = { siteId, checkIn, checkOut, adults, children, rooms, citizen, keyword,
    ...(typeof propertyId === 'number' ? { propertyId } : {}) };
  const page = propertyId === 'search' ? 'search' : propertyId === undefined ? 'list' : 'detail';
  return '/packages/hotel/' + page + '/index?' +
    Object.entries(fields).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
}

export function readRoute(params: Record<string, string | undefined>, siteId: number, detail: boolean, now = today()) {
  const { checkIn, checkOut, citizen } = params;
  const propertyId = Number(params.propertyId);
  if (params.siteId !== String(siteId) || (detail && (!Number.isSafeInteger(propertyId) ||
      propertyId < 1 || String(propertyId) !== params.propertyId))) return null;
  if (!checkIn || !checkOut || ![checkIn, checkOut].every(date =>
    /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(day(date)) && shift(date, 0) === date)) return null;
  if (checkIn < now || checkOut <= checkIn || day(checkOut) - day(checkIn) > maxNights ||
    (citizen !== '0' && citizen !== '1')) return null;
  const guests = { ...defaultGuests };
  for (const key of Object.keys(limits) as (keyof Guests)[]) {
    const n = Number(params[key]);
    if (!Number.isInteger(n) || String(n) !== params[key] || n < limits[key][0] || n > limits[key][1]) return null;
    guests[key] = n;
  }
  let keyword: string;
  try { keyword = decodeURIComponent(params.keyword ?? '').trim(); } catch { return null; }
  if (keyword.length > 80 || /[\x00-\x1f]/.test(keyword)) return null;
  return { propertyId, stay: { checkIn, checkOut, citizen: Number(citizen), keyword, ...guests } };
}

import type { PageData } from '@shared';
import { duration, type Stay } from '@/navigation/hotel';

export interface Site { id: number; site_name: string; currency: string }

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid record');
  return value as Record<string, unknown>;
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('Invalid list');
  return value;
}
function rows(value: unknown) {
  return Array.isArray(value) ? value.map(record) : [];
}
function strings(value: unknown) {
  return Array.isArray(value) ? value.map(text).filter(Boolean) : [];
}
function positive(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) throw new Error('Invalid ID');
  return value;
}
function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}
function number(value: unknown) {
  const n = typeof value === 'number' || text(value) ? Number(value) : NaN;
  return Number.isFinite(n) ? n : 0;
}
function price(value: unknown) {
  const n = number(value);
  return n > 0 ? n : null;
}
function currency(value: unknown) {
  const code = text(value).toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : '';
}

function site(value: unknown): Site {
  const item = record(value);
  if (!text(item.site_name) || !text(item.currency)) throw new Error('Invalid site');
  return { id: positive(item.id), site_name: text(item.site_name), currency: text(item.currency) };
}
export function readSite(data: unknown, id: number) {
  const result = site(record(data).site);
  if (result.id !== id) throw new Error('Site mismatch');
  return result;
}
export function sites(data: unknown) {
  return list(data).map(site);
}

function quote(value: unknown, stay?: Stay) {
  if (!stay || !value) return null;
  const item = record(value);
  const nights = duration(stay);
  const total = price(item.total), original = price(item.original), discount = price(item.discount);
  const rate = price(item.rate), code = currency(item.currency);
  if (item.nights !== nights || !total || !original || !discount || !rate || !code ||
    Math.abs(original - total - discount) > 0.01) return null;
  return { nights, total, original, discount, rate, currency: code, nightly: total / (nights * stay.rooms) };
}

function hotel(value: unknown, stay?: Stay) {
  const item = record(value);
  const title = text(item.property_name) || text(item.goods_name);
  if (!title) throw new Error('Missing hotel name');
  const offer = quote(item.longStay, stay);
  const citizen = stay?.citizen && price(item.minPriceCitizen);
  return {
    id: positive(item.property_id ?? item.id), title,
    address: text(item.address), image: text(item.cover_image),
    currency: offer?.currency || (citizen && currency(item.minPriceCitizenCurrency)) || currency(item.currency),
    price: offer?.nightly ?? (citizen || price(item.minPrice)), offer,
    stars: number(item.star_level), score: number(item.rating) * 2, reviews: number(item.reviewCount),
    breakfast: item.hasBreakfast === true, freeCancel: item.freeCancel === true, payAtHotel: item.payAtHotel === true,
  };
}
export type Hotel = ReturnType<typeof hotel>;

export function recommended(data: unknown) {
  return list(record(data).recommend).map(row => hotel(row));
}
export function pageData<T>(data: unknown, parse: (value: unknown) => T): PageData<T> {
  const page = record(data);
  if (typeof page.total !== 'number' || !Number.isSafeInteger(page.total) || page.total < 0) {
    throw new Error('Invalid total');
  }
  return { list: list(page.list).map(parse), page: positive(page.page),
    pageSize: positive(page.pageSize), total: page.total };
}
export function hotels(data: unknown, stay?: Stay) {
  return pageData(data, row => hotel(row, stay));
}

export function deals(data: unknown) {
  return list(record(data).tiers).map(value => {
    const tier = record(value);
    return { nights: positive(tier.minNights), rate: number(tier.rate), active: tier.active === true };
  }).filter(tier => tier.rate > 0);
}

export function review(value: unknown) {
  const item = record(value);
  return { id: positive(item.id), author: text(item.nickname), score: number(item.rating) * 2,
    content: text(item.content), date: text(item.created_at).slice(0, 10), reply: text(item.reply_content) };
}

function policies(item: Record<string, unknown>) {
  const p = record(item.hotelPolicies ?? {});
  const booking = record(p.booking ?? {});
  const checkIn = record(p.checkIn ?? {}), checkOut = record(p.checkOut ?? {});
  const entries = [...rows(p.children), ...rows(p.rules)].filter(r => r.status !== false);
  return {
    arrival: text(checkIn.time) || text(item.checkin_time) || text(item.open_time),
    departure: text(checkOut.time) || text(item.checkout_time) || text(item.close_time),
    notes: [text(checkIn.description), ...strings(checkIn.documents), text(checkOut.description),
      text(booking.cancellation), text(booking.prepayment), text(booking.taxesFees),
      ...entries.map(r => [text(r.name), text(r.description), text(r.amount), text(r.currency), text(r.unit)].filter(Boolean).join(' ')),
    ].filter(Boolean),
  };
}

export function hotelDetail(data: unknown, id: number, stay: Stay) {
  const item = record(data);
  const info = hotel(item, stay);
  if (info.id !== id) throw new Error('Hotel mismatch');
  const rules = rows(item.refundRules);
  const rooms = list(item.roomTypes ?? item.skus).map(value => {
    const r = record(value);
    const roomId = positive(r.room_type_id ?? r.id);
    if (r.property_id !== undefined && r.property_id !== id) throw new Error('Room mismatch');
    const stock = number(r.available);
    const fits = stay.adults <= number(r.max_adults) * stay.rooms && stay.children <= number(r.max_children) * stay.rooms &&
      stay.adults + stay.children <= number(r.max_guests) * stay.rooms;
    const available = fits && stock >= stay.rooms;
    const rates = rows(r.stay_rates).map(rate => ({ date: text(rate.date), amount: price(rate.price) }));
    return {
      id: roomId, title: text(r.room_name), images: strings(r.images), description: text(r.description),
      area: number(r.area), unit: r.area_unit === 'sqft' ? 'sqft' : 'sqm',
      beds: number(r.bed_count), bed: /^\d+$/.test(text(r.bed_type)) ? '' : text(r.bed_type),
      guests: number(r.max_guests), breakfast: number(r.breakfast) > 0,
      cancel: number(rules.find(rule => rule.sku_id === roomId)?.rule_type),
      facilities: strings(r.facilities), currency: currency(r.currency), stock, available,
      nightly: available ? price(r.stay_nightly_price) : null, total: available ? price(r.stay_total_price) : null,
      rates: available && rates.length === duration(stay) && rates.every(rate => rate.amount && rate.date) ? rates : [],
    };
  });
  const latitude = number(item.latitude), longitude = number(item.longitude);
  const amenities = rows(item.amenities).filter(a => a.enabled !== false).map(a => text(a.name));
  const nearby = rows(item.nearbyAttractions).flatMap(a => [a, ...rows(a.stops)])
    .map(a => [text(a.name), text(a.distance), text(a.travelTime)].filter(Boolean).join(' · ')).filter(Boolean);
  return {
    ...info, rooms, policy: policies(item), nearby, description: text(item.description) || text(item.goods_detail),
    amenities: [...new Set([...amenities, ...strings(item.facilities)].filter(Boolean))],
    images: [...new Set([info.image, ...strings(item.images)].filter(Boolean))],
    location: latitude && longitude && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null,
  };
}
export type Detail = ReturnType<typeof hotelDetail>;

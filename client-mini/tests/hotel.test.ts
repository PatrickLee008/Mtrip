import assert from 'node:assert/strict';
import test from 'node:test';
import { deals, hotels, hotelDetail, review } from '@/api/models';
import { duration, hotelUrl, initialStay, readRoute, shift } from '@/navigation/hotel';
import locales from '@/generated/locales.json';
import i18n from '@/i18n';

const stay = { ...initialStay('2028-02-28'), checkOut: '2028-03-06', rooms: 2, adults: 3, children: 1,
  citizen: 1, keyword: '酒店 & 50% + မြန်မာ' };
const hotel = { property_id: 3, property_name: 'Sample', minPrice: 100, currency: 'USD',
  minPriceCitizen: '75000', minPriceCitizenCurrency: 'MMK' };
const page = { page: 1, pageSize: 10, total: 1 };

test('hotel links preserve search conditions, including leap days and encoded names', () => {
  assert.equal(duration(stay), 7);
  assert.equal(shift(stay.checkIn, 1), '2028-02-29');
  for (const id of [undefined, 3]) {
    const url = hotelUrl(7, stay, id);
    const query = Object.fromEntries(url.split('?')[1].split('&').map(pair => pair.split('=')));
    assert.deepEqual(readRoute(query, 7, !!id, stay.checkIn)?.stay, stay);
    assert.equal(readRoute(query, 6, !!id, stay.checkIn), null);
    assert.equal(readRoute(query, 7, !!id, '2028-02-29'), null);
    for (const bad of [{ checkIn: '2028-02-30' }, { checkOut: stay.checkIn }, { citizen: 'yes' },
      { keyword: '%FF' }, { adults: '1.2' }, { rooms: '10' }, { children: '-1' }, { propertyId: '0' },
      { propertyId: '1e3' }, { propertyId: '9007199254740992' }]) {
      assert.equal(readRoute({ ...query, propertyId: '3', ...bad }, 7, true, stay.checkIn), null);
    }
  }
});

test('resident currency and long-stay rate are read from the quote for the requested rooms and nights', () => {
  const longStay = { total: 910000, original: 1000000, discount: 90000, rate: 9, nights: 7, currency: 'MMK' };
  const resident = hotels({ ...page, list: [hotel] }, stay).list[0];
  assert.equal(resident.price, 75000);
  assert.equal(resident.currency, 'MMK');
  const result = hotels({ ...page, list: [{ ...hotel, longStay }] }, stay).list[0];
  assert.equal(result.price, 65000);
  assert.equal(result.offer?.total, 910000);
  assert.equal(hotels({ ...page, list: [{ ...hotel, longStay }] }, initialStay()).list[0].offer, null);
  assert.equal(hotels({ ...page, list: [{ ...hotel, minPrice: '' }] }).list[0].price, null);
  assert.deepEqual(deals({ tiers: [] }), []);
  assert.equal(deals({ tiers: [{ minNights: 7, rate: 8, active: true }] })[0].nights, 7);
});

test('detail does not advertise base prices, unavailable rooms or incomplete nightly rates', () => {
  const room = { id: 5, room_name: 'A', property_id: 3, max_adults: 2, max_children: 1, max_guests: 3,
    available: 2, base_price: 900, stay_nightly_price: 100, stay_total_price: 700, currency: 'USD',
    stay_rates: Array.from({ length: 7 }, (_, n) => ({ date: shift(stay.checkIn, n), price: 100 })) };
  const data = { ...hotel, roomTypes: [room], hotelPolicies: { checkIn: { time: '14:00' } } };
  const result = hotelDetail(data, 3, stay);
  assert.equal(result.policy.arrival, '14:00');
  assert.equal(result.rooms[0].rates.length, 7);
  assert.equal(result.rooms[0].nightly, 100);
  assert.equal(hotelDetail(data, 3, { ...stay, adults: 5 }).rooms[0].nightly, null);
  for (const patch of [{ available: 1 }, { available: 0 }, { max_children: 0 }, { stay_nightly_price: null }]) {
    assert.equal(hotelDetail({ ...hotel, skus: [{ ...room, ...patch }] }, 3, stay).rooms[0].nightly, null);
  }
  assert.equal(hotelDetail({ ...hotel, skus: [{ ...room, stay_rates: [{}] }] }, 3, stay).rooms[0].rates.length, 0);
  assert.throws(() => hotelDetail(data, 4, stay));
  assert.throws(() => hotelDetail({ ...hotel, skus: [{ ...room, property_id: 4 }] }, 3, stay));
  assert.equal(review({ id: 12, rating: 4.5 }).score, 9);
});

test('all three languages have hotel search, results, room rates and detail tabs', () => {
  for (const locale of Object.values(locales)) {
    assert.ok(locale.hotels.search && locale.hotels.results.empty && locale.hotels.detail.rooms.viewRates);
    assert.deepEqual(Object.keys(locale.hotels.detail.tabs).sort(), ['amenities', 'nearby', 'overview', 'policies', 'reviews', 'rooms']);
    assert.ok(locale.hotels.lite.guestSheet.save);
  }
  assert.match(i18n.t('hotels.nights', { lng: 'my-MM', nights: 7 }), /၇/);
});

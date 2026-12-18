import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { formatMoney, myanmarDigits } from '@shared';
import { formatMoney as appFormatMoney } from '../../client-app/src/utils/format';
import { detectLang, preferences } from '@/config';
import { ApiError, headers, unwrap } from '@/api/protocol';
import { hotels, readSite, recommended } from '@/api/models';
import locales from '@/generated/locales.json';

test('first launch and invalid storage choose Lite, language can be restored', () => {
  assert.deepEqual(preferences(null, 'zh_CN'), { chosen: false, lang: 'zh-CN', mode: 'lite', siteId: 7 });
  assert.equal(detectLang('my-MM'), 'my-MM');
  assert.deepEqual(preferences({ siteId: -1, lang: 'constructor' }, 'fr'), preferences({}, 'en'));
  assert.deepEqual(preferences({ mode: 'full', siteId: 6, lang: 'my-MM' }, 'en'),
    { mode: 'full', siteId: 6, lang: 'my-MM', chosen: true });
});

test('all App tabs, service cards and common translations exist in each language', () => {
  for (const locale of Object.values(locales)) {
    for (const section of ['common', 'tab', 'lite', 'quickAction'] as const) {
      assert.deepEqual(Object.keys(locale[section]).sort(), Object.keys(locales['en-US'][section]).sort());
      assert.ok(Object.values(locale[section]).every(Boolean));
    }
  }
});

test('App and mini share currency, MMK precision and Myanmar numerals', () => {
  assert.equal(formatMoney(19500, 'MMK'), 'MMK 19,500');
  assert.equal(formatMoney(19500, 'MMK', 'my-MM'), '၁၉,၅၀၀ ကျပ်');
  assert.equal(formatMoney(12, 'USD'), '$12.00');
  assert.equal(myanmarDigits('0'), '၀');
  for (const amount of [0, 9.5, '1000', 'bad']) {
    assert.equal(formatMoney(amount, 'MMK'), appFormatMoney(amount, 'MMK'));
  }
});

test('GET signature excludes query and carries WeChat identity and site', () => {
  const ctx = { siteId: 7, lang: 'en-US' } as const;
  const path = '/api/v1/app/site/config';
  const h = headers(ctx, path + '?siteId=7', '123', { id: 'test', key: 'fixture', nonce: 'once' });
  assert.equal(h['X-Client-Type'], 'app-weapp');
  assert.equal(h['X-Site-Id'], '7');
  assert.equal(h['X-Lang'], ctx.lang);
  assert.equal(h['X-Sign'], createHmac('sha256', 'fixture').update('testGET' + path + '123once').digest('hex'));
  assert.equal(headers(ctx, path, '123')['X-Sign'], undefined);
});

test('business errors preserve codes and details and reject HTML', () => {
  assert.deepEqual(unwrap({ code: 0, message: 'success', data: [] }), []);
  assert.throws(() => unwrap('<h1>502</h1>'), ApiError);
  for (const code of [40101, 40102, 40301, 40921, 50001]) {
    assert.throws(() => unwrap({ code, message: 'error', data: 42 }),
      e => e instanceof ApiError && e.code === code && e.data === 42);
  }
});

test('wrong site is rejected, empty and missing catalog data are distinct', () => {
  const site = { id: 7, site_name: 'Yangon', currency: 'MMK' };
  assert.deepEqual(readSite({ site }, 7), site);
  assert.throws(() => readSite({ site }, 1));
  assert.deepEqual(recommended({ recommend: [] }), []);
  assert.throws(() => recommended({}));
  assert.throws(() => hotels({ list: [], page: 0, pageSize: 1, total: 0 }));
  const row = { property_id: 10, property_name: 'Hotel', minPrice: '100' };
  const page = hotels({ list: [row], page: 1, pageSize: 10, total: 1 });
  assert.equal(page.list[0].price, 100);
  assert.equal(page.list[0].title, 'Hotel');
  assert.deepEqual(recommended({ recommend: [row] }), page.list);
});

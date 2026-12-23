// Execute the compiled mini program with a minimal wx adapter and the local read-only gateway.
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const settings = { mode: 'lite', lang: 'zh-CN', siteId: 7 };
const requests = [];
const tabs = [];
const patches = [];
let property;

global.wx = {
  getSystemInfoSync: () => ({ language: 'en', platform: 'devtools' }),
  getStorageSync: () => settings,
  setNavigationBarTitle: o => o.success?.({}),
  setTabBarItem: o => { tabs[o.index] = o.text; o.success?.({}); },
  request(o) {
    const url = new URL(o.url);
    assert.equal(url.origin, 'http://127.0.0.1:8081');
    assert.equal(o.header['X-Client-Type'], 'app-weapp');
    assert.equal(o.header['X-Site-Id'], '7');
    for (const [key, value] of Object.entries(o.data || {})) url.searchParams.set(key, String(value));
    requests.push(url.pathname);
    fetch(url, { headers: o.header }).then(async res => {
      const data = await res.json();
      if (url.pathname.endsWith('hotels/list')) property = data.data?.list?.[0];
      o.success({ data, statusCode: res.status });
    }).catch(o.fail);
  },
};
global.App = a => { global.app = a; };
global.getApp = () => global.app;
global.Page = p => { global.page = p; };
global.Component = () => {};
global.getCurrentPages = () => [global.page];

async function render(path, query, expected) {
  patches.length = 0;
  require('../dist/' + path + '.js');
  page.route = path;
  page.setData = (patch, callback) => { patches.push(JSON.stringify(patch)); callback?.(); };
  page.onLoad(query);
  page.onShow();
  page.onReady();
  for (let i = 0; i < 100 && !patches.join('').includes(expected); i++) await wait(100);
  assert.ok(patches.join('').includes(expected), path + ' did not render ' + expected);
  await wait(200);
  page.onUnload();
}

async function run() {
  require('../dist/app.js');
  const path = 'pages/home/index';
  app.onLaunch({ path, query: {} });
  await render(path, {}, 'MMK');
  assert.deepEqual(tabs, ['首页', '我的精选', '优惠活动', '更多']);
  for (const path of ['site/config', 'site/list', 'goods/home']) {
    assert.equal(requests.filter(x => x.endsWith(path)).length, 1, path);
  }
  assert.match(patches.join(''), /请选择你要的服务/);
  const date = offset => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  };
  const query = { siteId: '7', keyword: '', checkIn: date(1), checkOut: date(2),
    rooms: '1', adults: '2', children: '0', citizen: '0' };
  await render('packages/hotel/search/index', {}, '缅甸公民');
  await render('packages/hotel/list/index', query, 'MMK');
  assert.ok(property?.property_id, 'Site 7 needs an available hotel for the smoke test');
  await render('packages/hotel/detail/index', { ...query, propertyId: String(property.property_id) }, '查看每晚房价');
  assert.ok(patches.join('').includes(property.property_name), 'Detail must match the list');
  console.log('Compiled Lite hotel journey rendered with local gateway data:', requests, tabs);
}
run().catch(e => { console.error(e.stack); process.exitCode = 1; });

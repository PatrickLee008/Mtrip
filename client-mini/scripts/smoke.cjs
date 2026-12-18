// Execute the compiled mini program with a minimal wx adapter and the local read-only gateway.
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const settings = { mode: 'lite', lang: 'zh-CN', siteId: 7 };
const requests = [];
const tabs = [];
const patches = [];

global.wx = {
  getSystemInfoSync: () => ({ language: 'en', platform: 'devtools' }),
  getStorageSync: () => settings,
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
      o.success({ data, statusCode: res.status });
    }).catch(o.fail);
  },
};
global.App = a => { global.app = a; };
global.getApp = () => global.app;
global.Page = p => { global.page = p; };
global.Component = () => {};
global.getCurrentPages = () => [global.page];

async function run() {
  require('../dist/app.js');
  const path = 'pages/home/index';
  app.onLaunch({ path, query: {} });
  require('../dist/' + path + '.js');
  page.route = path;
  page.setData = (patch, callback) => { patches.push(JSON.stringify(patch)); callback?.(); };
  page.onLoad({});
  page.onShow();
  page.onReady();
  for (let i = 0; i < 100 && !patches.join('').includes('MMK'); i++) await wait(100);
  await wait(300);
  assert.deepEqual(tabs, ['首页', '我的精选', '优惠活动', '更多']);
  for (const path of ['site/config', 'site/list', 'goods/home']) {
    assert.equal(requests.filter(x => x.endsWith(path)).length, 1, path);
  }
  assert.match(patches.join(''), /请选择你要的服务/);
  assert.ok(patches.some(patch => patch.includes('MMK')), 'No site data rendered');
  console.log('Compiled home page rendered with local site data:', requests, tabs);
  page.onUnload();
}
run().catch(e => { console.error(e.stack); process.exitCode = 1; });

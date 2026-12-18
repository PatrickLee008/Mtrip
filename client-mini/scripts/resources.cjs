// Only ship translations and illustrations used by this client.
const fs = require('node:fs');
const path = require('node:path');
const source = path.resolve(__dirname, '../../client-app/assets');
const target = path.resolve(__dirname, '../src/generated');
fs.mkdirSync(path.join(target, 'images'), { recursive: true });
for (const name of ['hotels', 'food', 'cars', 'package']) {
  fs.copyFileSync(path.join(source, 'images/lite', name + '.png'), path.join(target, 'images', name + '.png'));
}
fs.copyFileSync(path.join(source, 'images/logo.png'), path.join(target, 'images/logo.png'));
const resources = {};
for (const locale of ['en-US', 'my-MM', 'zh-CN']) {
  const { tab, home, common } = require(path.join(source, 'i18n', locale + '.json'));
  resources[locale] = {
    tab, common, lite: home.lite, quickAction: home.quickAction,
    comingSoon: home.comingSoon, perNight: home.stays.perNight,
  };
}
fs.writeFileSync(path.join(target, 'locales.json'), JSON.stringify(resources, null, 2) + '\n');

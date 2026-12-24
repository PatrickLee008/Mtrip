// Room Type 复测。使用真实 Vue 模板和中英文词条，无需启动商户服务。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import vue from '@vitejs/plugin-vue';
import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { createI18n } from 'vue-i18n';
import Antd from 'ant-design-vue';

const root = fileURLToPath(new URL('..', import.meta.url));
const source = name => readFileSync(root + '/src/' + name + '.vue', 'utf8');
const header = source('layouts/components/AppHeader');
const menu = source('layouts/components/SideMenu');
const list = source('views/rooms/index');
const detail = source('views/rooms/components/RoomDetail');

assert.match(header, /<RouterLink to="\/dashboard">mTrip<\/RouterLink>/);
assert.ok(header.includes('/properties/${roomHotel.id}/profile') && header.includes('{{ roomHotel.business_name }}'));
assert.ok(header.includes('userStore.selectedProperty') && header.includes('aria-current="page"'));
assert.match(menu, /<BedDouble v-if="entry.path === '\/rooms'"/);
assert.ok(list.includes('to="/support/guides"') && list.includes("user.hasPerm('mch:support:guides')") && list.includes('!user.profile?.impersonation'));
assert.ok(list.includes('<BedDouble />') && list.includes('<Scaling />') && !list.includes('EllipsisOutlined'));
for (const perm of ['status', 'delete', 'add', 'edit']) assert.ok(detail.includes(`v-perm="'mch:rooms:${perm}'"`));
for (const version of ['effective', 'submitted', 'history']) assert.ok(detail.includes(`value="${version}"`));
assert.ok(detail.includes("emit('edit', room.id, room.property_id)") && list.includes('@edit="editFromDetail"'));
assert.ok(list.includes('detailId.value = 0; openEditor(id, propertyId)'));
console.log('RT_TC_001–005, 010, 019: navigation, icons, tutorials and action permissions checked');

const vite = await createServer({
  root, configFile: false, plugins: [vue()], appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { default: Snapshot } = await vite.ssrLoadModule('/src/views/rooms/components/RoomSnapshot.vue');
  const sample = {
    room_name: 'Standard Room', status: 1, currency: 'MMK', base_price: 195000, bedroom_count: 2,
    bed_type: 'Queen bed', area: '32', max_guests: 2, facilities: ['wifi', 'Legacy service', 'constructor'],
    images: ['room.jpg', 'view.jpg'], floor_plan: { enabled: true, image: 'plan.jpg', hotspots: [] },
  };
  for (const locale of ['en-US', 'zh-CN']) {
    const { default: messages } = await vite.ssrLoadModule('/src/locales/' + locale + '.ts');
    const render = async room => {
      const app = createSSRApp({ render: () => h(Snapshot, { room }) });
      app.use(Antd);
      app.use(createI18n({ legacy: false, locale, messages: { [locale]: messages } }));
      return renderToString(app);
    };
    const en = locale === 'en-US';
    const html = await render(sample);
    for (const label of ['Standard Room', 'MMK', 'Queen bed', '32 sqm', 'Legacy service', 'plan.jpg',
      en ? '2 Photos Total' : '共 2 张照片', en ? 'Bedrooms' : '卧室数', en ? 'High Speed Wi-Fi' : '高速 Wi-Fi']) {
      assert.ok(html.includes(label), label);
    }
    assert.doesNotMatch(html, /rooms\.fields\.|<input\b/);
    assert.match(html, /sale-dot active/);
    const empty = await render({ ...sample, status: 2, images: [] });
    assert.doesNotMatch(empty, /sale-dot active/);
    assert.ok(empty.includes(en ? 'No photos added' : '暂无图片'));
    const draft = await render({ ...sample, images: [], image_gallery: [{ url: 'draft.jpg' }] });
    assert.ok(draft.includes('draft.jpg') && draft.includes(en ? '1 Photo Total' : '共 1 张照片'));
  }
  console.log('RT_TC_020: read-only snapshot, status, gallery, specifications, amenities and floor plan passed in both locales');
} finally {
  await vite.close();
}

import assert from 'node:assert/strict';
import { File } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const vue = require('vue');
const { parse, compileScript } = require('@vue/compiler-sfc');
const esbuild = require('esbuild');
const filename = fileURLToPath(new URL('../src/views/properties/new.vue', import.meta.url));
const { descriptor } = parse(readFileSync(filename, 'utf8'));
const script = compileScript(descriptor, { id: 'property-room-types-test' });
const { outputFiles } = await esbuild.build({
  stdin: { contents: script.content, loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'subject',
  plugins: [{ name: 'isolated-property', setup(build) {
    build.onResolve({ filter: /.*/ }, args => ({ path: args.path, namespace: 'fixture' }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) => ({ loader: 'js', contents:
      path === 'vue' ? 'export const {defineComponent,computed,ref}=h.vue; export const onMounted=()=>{}; export const onBeforeUnmount=()=>{};' :
      path === 'vue-router' ? 'export const useRoute=()=>({path:"/properties/new",query:{}}); export const useRouter=()=>h.router;' :
      path === 'vue-i18n' ? 'export const useI18n=()=>({t:key=>key});' :
      path === 'ant-design-vue' ? 'export const message={success:()=>{},warning:key=>h.warnings.push(key)};' :
      path === '@ant-design/icons-vue' ? 'export const CheckCircleFilled={},CloseOutlined={},FileOutlined={},FileTextOutlined={},IdcardOutlined={},FileAddOutlined={},LeftOutlined={},RightOutlined={},UploadOutlined={},WarningFilled={},ArrowLeftOutlined={},ArrowRightOutlined={},DownOutlined={},LoadingOutlined={},UndoOutlined={};' :
      path === '@/api/properties' ? 'export const apiPropertySave=input=>h.save(input); export const apiPropertyKyc=()=>h.kyc(); export const apiPropertyKycSubmit=id=>h.submit(id); export const apiPropertyKycUpload=(...args)=>h.upload(...args);' :
      path === '@/stores/user' ? 'export const useUserStore=()=>({accountType:2,profile:{merchantId:7},properties:[]});' :
      (() => { throw new Error(path); })(),
    }));
  } }],
});

function fixture() {
  const h = { vue, saved: [], navigations: [], warnings: [],
    save: async input => { h.saved.push(input); return { propertyId: 42 }; },
    kyc: async () => ({ propertyName: 'Test Hotel', businessType: 'hotel', merchantId: 7, location: 'Yangon',
      roomTypes: h.saved.at(-1)?.roomTypes, image: '/uploads/properties/42/cover.jpg', kycStatus: 0, rejectReason: '', documents: [] }),
    router: { replace: async target => h.navigations.push(target), push: async target => h.navigations.push(target) },
  };
  const context = vm.createContext({ h, URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} } });
  vm.runInContext(outputFiles[0].text, context);
  const s = context.subject.default.setup({}, { expose() {} });
  s.propertyName.value = 'Test Hotel';
  return { h, s };
}

let passed = 0;
for (const [value, rangeUnderflow, expected] of [['-2', true, ''], ['1.5', false, ''], ['1e2', false, ''], ['0', false, '0'], ['12', false, '12'], ['', false, '']]) {
  const { s } = fixture();
  const input = { value, validity: { rangeUnderflow } };
  s.onRoomTypesInput({ target: input });
  assert.equal(input.value, expected, `Count ${JSON.stringify(value)} after input`);
  passed++;
}
for (const value of [0, -1, -10, -0.5, 1.5, '', 'invalid', NaN, Infinity, 4294967296]) {
  const { h, s } = fixture();
  s.propertyType.value = 'hotel';
  s.roomTypes.value = value;
  await s.next();
  assert.equal(h.saved.length, 0, `Invalid count ${String(value)} must not save a property`);
  assert.equal(h.navigations.length, 0);
  assert.equal(s.step.value, 1);
  assert.equal(s.saving.value, false);
  assert.deepEqual(h.warnings, ['properties.new.invalidRoomTypes']);
  passed++;
}
const cover = { name: 'cover.jpg', size: 100, type: 'image/jpeg' };
for (const value of [1, 12]) {
  const { h, s } = fixture();
  s.propertyType.value = 'hotel';
  s.roomTypes.value = value;
  s.location.value = '  Yangon  ';
  s.setImage(cover);
  await Promise.all([s.next(), s.next()]);
  assert.equal(h.saved.length, 1);
  assert.equal(h.saved[0].propertyName, 'Test Hotel');
  assert.equal(h.saved[0].location, 'Yangon');
  assert.equal(h.saved[0].roomTypes, value);
  assert.equal(h.saved[0].image.name, cover.name);
  assert.equal(s.previewUrl.value, '/uploads/properties/42/cover.jpg');
  assert.equal(s.roomTypes.value, value);
  assert.equal(s.step.value, 2);
  assert.equal(s.saving.value, false);
  assert.equal(h.warnings.length, 0);
  passed++;
}
const { h, s } = fixture();
assert.equal(s.propertyType.value, '');
await s.next();
assert.equal(h.saved.length, 0);
s.propertyType.value = 'hotel';
s.roomTypes.value = -1;
await s.next();
s.roomTypes.value = 2;
s.location.value = '  ';
await s.next();
assert.equal(h.warnings.at(-1), 'properties.new.locationRequired');
s.location.value = 'Yangon';
for (const file of [undefined, { ...cover, size: 0 }, { ...cover, size: 5242881 }, { ...cover, type: 'application/pdf' }]) {
  s.setImage(file);
  await s.next();
  assert.equal(h.warnings.at(-1), 'properties.new.imageRequired');
  assert.equal(s.step.value, 1);
}
s.onDrop({ preventDefault() {}, dataTransfer: { files: [cover] } });
s.removeImage();
await s.next();
assert.equal(h.saved.length, 0);
s.setImage(cover);
await s.next();
assert.equal(h.saved.length, 1);
assert.equal(s.step.value, 2);
s.step.value = 1;
await s.next();
assert.equal(h.saved[1].propertyId, 42);
assert.equal(h.saved[1].image, undefined, 'Reuse the persisted image on Previous / Next');
assert.equal(s.step.value, 2);
console.log('AP_TC_080 required fields, drag/drop, removal, saved cover and duplicate Next passed');

// Exercise the actual multipart request builder as well as the page's save callback.
const api = readFileSync(new URL('../src/api/properties.ts', import.meta.url), 'utf8');
const apiContext = vm.createContext({ module: {}, FormData, require: () => ({ request: config => config }) });
vm.runInContext(esbuild.transformSync(api, { loader: 'ts', format: 'cjs' }).code, apiContext);
const image = new File(['fixture'], 'cover.png', { type: 'image/png' });
const saveDraft = apiContext.module.exports.apiPropertySave;
const createRequest = saveDraft({ ...h.saved[0], image });
assert.equal(createRequest.data.get('roomTypes'), '2');
assert.equal(createRequest.data.get('image').name, 'cover.png');
assert.equal(createRequest.data.get('location'), 'Yangon');
assert.equal(createRequest.data.has('propertyId'), false);
const updateRequest = saveDraft(h.saved[1]);
assert.equal(updateRequest.data.has('image'), false);
assert.equal(updateRequest.headers['X-Mtrip-Property-Id'], '42');
console.log('AP_TC_080 multipart draft save and update passed');
passed++;
console.log(`Property room types: ${passed} tests passed`);

// AP_TC_068: reject separators before the browser converts a partially entered number.
for (const data of ['.', ',', '1.25', '2e3', '12']) {
  let blocked = false;
  s.blockFraction({ data, preventDefault: () => { blocked = true; } });
  assert.equal(blocked, data !== '12');
}

// AP_TC_074–079: real setup logic, a dynamic template, and out-of-order upload receipts.
assert.equal(s.canSubmit.value, false);
s.documents.value = ['business_reg', 'hotel_license', 'id_doc', 'other'].map(docType => ({
  docType, required: docType !== 'other', uploaded: false, fileName: '', rejectReason: '',
}));
const pending = new Map();
h.upload = (id, type, file) => new Promise((resolve, reject) => {
  assert.equal(id, 42);
  pending.set(type, { complete: () => resolve({ fileName: file.name, fileSize: String(file.size) }), reject });
});
const upload = (i, name, size = 1024, type = 'application/pdf') =>
  s.uploadDocument(s.documents.value[i], { target: { files: [{ name, size, type }] } });
await upload(0, 'large.pdf', 10 * 1024 * 1024 + 1);
await upload(0, 'invalid.txt', 10, 'text/plain');
assert.equal(pending.size, 0);
assert.equal(s.canSubmit.value, false);
const uploads = [upload(0, 'company.pdf', 10 * 1024 * 1024), upload(1, 'license.pdf'), upload(2, 'id.png', 12, 'image/png')];
for (const i of [1, 0, 2]) {
  assert.equal(s.canSubmit.value, false);
  pending.get(s.documents.value[i].docType).complete();
  await uploads[i];
}
assert.equal(s.canSubmit.value, true, 'Optional document must not block submission');
assert.deepEqual(Array.from(s.documents.value, d => d.fileName), ['company.pdf', 'license.pdf', 'id.png', '']);
const retry = upload(0, 'new.pdf');
assert.equal(s.canSubmit.value, false);
pending.get('business_reg').reject(new Error('interrupted'));
await assert.rejects(retry);
assert.equal(s.documents.value[0].fileName, 'company.pdf');
s.documents.value[0].rejectReason = 'Unreadable';
assert.equal(s.canSubmit.value, false);
const replace = upload(0, 'updated.pdf');
pending.get('business_reg').complete();
await replace;
assert.equal(s.documents.value[0].fileName, 'updated.pdf');
assert.equal(s.canSubmit.value, true);
for (const status of [1, 2, 3]) {
  s.kycStatus.value = status;
  assert.equal(s.canSubmit.value, false);
}
s.kycStatus.value = 0;
let submits = 0;
h.submit = async id => { assert.equal(id, 42); submits++; };
await Promise.all([s.submitReview(), s.submitReview()]);
assert.equal(submits, 1);
assert.equal(h.navigations.at(-1), '/properties');
console.log('Integer typing and KYC upload, replacement, locking and submission passed');

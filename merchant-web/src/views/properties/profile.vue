<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { message } from 'ant-design-vue';
import { ArrowLeftOutlined, DeleteOutlined, EditOutlined, LinkOutlined, PlusOutlined } from '@ant-design/icons-vue';
import { useI18n } from 'vue-i18n';
import { apiPropertyProfile, apiPropertyProfileImageUpload, apiPropertyProfileSave, apiPropertyPublish, emptyLongStay, emptyPolicies, type NearbyAttraction,
  type NearbyStop, type PropertyAddon, type PropertyAmenity, type PropertyImage, type PropertyLongStay, type PropertyPolicies,
  ADDON_KEYS, ADDON_UNITS } from '@/api/properties';
import { useUserStore } from '@/stores/user';
import PromoIcon from '@/views/promotions/components/PromoIcon.vue';
import HotelAmenityList from './components/HotelAmenityList.vue';
import ProfileSection from './components/ProfileSection.vue';
import { IMAGE_LIMIT, cleanPhone, cleanCoordinate, parseCoordinate, websiteHref } from './profileFields';
import HotelAmenities from './components/HotelAmenities.vue';
import HotelLongStay from './components/HotelLongStay.vue';
import HotelNearby from './components/HotelNearby.vue';
import HotelPolicies from './components/HotelPolicies.vue';
import HotelAddonServices from './components/HotelAddonServices.vue';

/** 可停留的页签(rooms 走独立 `/rooms` 页,不在此列) */
type TabKey = 'details' | 'amenities' | 'long-stay' | 'policies' | 'addons' | 'nearby';

interface ProfileForm {
  propertyName: string;
  phoneNumber1: string;
  phoneNumber2: string;
  emailAddress: string;
  location: string;
  countryCode: string;
  cityKey: string;
  longitude: string;
  latitude: string;
  description: string;
  starLevel: number;
  website: string;
  checkinTime: string;
  checkoutTime: string;
  amenities: PropertyAmenity[];
  imageGallery: PropertyImage[];
  longStay: PropertyLongStay;
  hotelPolicies: PropertyPolicies;
  addons: PropertyAddon[];
  nearbyAttractions: NearbyAttraction[];
}

const HotelLocationMap = defineAsyncComponent(() => import('./components/HotelLocationMap.vue'));
const userStore = useUserStore();
const canViewTutorials = computed(() => !userStore.profile?.impersonation && userStore.hasPerm('mch:support:guides'));
const route = useRoute();
const router = useRouter();
const { t } = useI18n();
/** 物业 id 跟着路由参数走:同一条 `/properties/:id/profile` 路由切物业时组件会被复用,常量会停在旧值 */
const propertyId = computed(() => Number(route.params.id));
const profilePage = ref<HTMLElement>();
const ready = ref(false);
const loading = ref(false);
const saving = ref(false);
const uploading = ref(false);
const editing = ref(false);
const activeTab = ref<TabKey>('details');
const editingTab = ref<TabKey>('details');
const fileInput = ref<HTMLInputElement>();
const property = ref<Record<string, unknown>>({});
const latest = ref<(Record<string, unknown> & { status: number; reject_reason: string }) | null>(null);
const metrics = reactive({ roomTypes: [] as string[], totalRooms: 0, guestRating: 0, guestReviewCount: 0, currency: '' });
const form = reactive<ProfileForm>({
  propertyName: '', phoneNumber1: '', phoneNumber2: '', emailAddress: '', location: '',
  countryCode: '', cityKey: '', longitude: '', latitude: '', description: '', starLevel: 0,
  website: '', checkinTime: '', checkoutTime: '', amenities: [], imageGallery: [],
  longStay: emptyLongStay(), hotelPolicies: emptyPolicies(), addons: [], nearbyAttractions: [],
});
let savedForm: ProfileForm = cloneForm(form);
const websiteLink = computed(() => websiteHref(form.website));

const tabs = computed(() => [
  { key: 'details', label: t('properties.profile.details') },
  { key: 'amenities', label: t('properties.profile.amenities') },
  { key: 'long-stay', label: t('properties.profile.longStay') },
  { key: 'rooms', label: t('properties.profile.roomTypes') },
  { key: 'policies', label: t('properties.profile.policies') },
  { key: 'nearby', label: t('properties.profile.nearby') },
  { key: 'addons', label: t('properties.profile.addons') },
]);
const facilities = computed(() => Array.from(new Set(form.amenities
  .filter((item) => item.category !== 'tags' && item.enabled).map((item) => item.name.trim()).filter(Boolean))));
const highlights = computed(() => form.amenities.filter(item => item.enabled && item.highlighted));
const highlightTags = computed(() => highlights.value.filter(item => item.category === 'tags'));
const highlightAmenities = computed(() => highlights.value.filter(item => item.category !== 'tags'));
const galleryFull = computed(() => form.imageGallery.length >= IMAGE_LIMIT);
const activeImages = computed(() => form.imageGallery.filter((image) => image.enabled));
const isPublic = computed(() => Number(property.value.kyc_status) === 1 && Number(property.value.content_status) === 2
  && Number(property.value.content_approved_version) > 0 && Number(property.value.publish_status) === 1
  && Number(property.value.status) === 1 && Number(property.value.operating_status) === 1
  && Number(property.value.display_enabled) === 1 && Number(property.value.live_room_count) > 0);
const publicationLabel = computed(() => {
  if (Number(property.value.kyc_status) !== 1) return t(`properties.kycStatus.${Number(property.value.kyc_status || 0)}`);
  if (Number(property.value.content_approved_version) <= 0) {
    if (latest.value?.status === 1) return t('properties.publication.profileReviewPending');
    if (latest.value?.status === 3) return t('properties.publication.profileRejected');
    return t('properties.publication.profileIncomplete');
  }
  if (Number(property.value.publish_status) !== 1) return t('properties.publication.unpublished');
  if (Number(property.value.status) !== 1 || Number(property.value.operating_status) !== 1 || Number(property.value.live_room_count) <= 0) return t('properties.publication.offline');
  if (Number(property.value.display_enabled) !== 1) return t('properties.publication.platformHidden');
  return t('properties.publication.live');
});
const hasApprovedProfile = computed(() => Number(property.value.content_approved_version) > 0);

function cloneForm(source: ProfileForm): ProfileForm {
  return {
    ...source,
    amenities: source.amenities.map((item) => ({ ...item })),
    imageGallery: source.imageGallery.map((image) => ({ ...image })),
    longStay: {
      promotions: source.longStay.promotions.map((row) => ({ ...row })),
      benefits: source.longStay.benefits.map((row) => ({ ...row })),
    },
    hotelPolicies: {
      booking: { ...source.hotelPolicies.booking },
      checkIn: { ...source.hotelPolicies.checkIn, documents: [...source.hotelPolicies.checkIn.documents] },
      checkOut: { ...source.hotelPolicies.checkOut },
      pet: { ...source.hotelPolicies.pet },
      children: source.hotelPolicies.children.map((row) => ({ ...row })),
      rules: source.hotelPolicies.rules.map((row) => ({ ...row })),
    },
    addons: source.addons.map((item) => ({ ...item, units: [...item.units] })),
    nearbyAttractions: source.nearbyAttractions.map((item) => ({ ...item })),
  };
}

function asArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object') : [];
}

/** 后端已归一化,这里只做「老响应缺字段时不炸」的兜底(HANDOFF 的前端兜底约定) */
function normalizeLongStay(value: unknown): PropertyLongStay {
  const row = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return {
    promotions: asArray(row.promotions).map((item) => ({
      id: String(item.id || ''), name: String(item.name || ''),
      discount: Number(item.discount || 0), status: item.status !== false,
    })),
    benefits: asArray(row.benefits).map((item) => ({
      id: String(item.id || ''), name: String(item.name || ''),
      status: item.status !== false, bold: item.bold === true,
    })),
  };
}

/** 附加服务:固定 7 项(缺的补成停用),计价维度只认 person/night/room */
function normalizeAddons(value: unknown): PropertyAddon[] {
  const list = asArray(value);
  return ADDON_KEYS.map((key) => {
    const row = list.find((item) => item.key === key) || {};
    const units = Array.isArray(row.units) ? row.units.map(String) : [];
    return {
      key,
      enabled: row.enabled === true,
      price: Number(row.price || 0),
      units: ADDON_UNITS.filter((unit) => units.includes(unit)),
      description: String(row.description || ''),
    };
  });
}

function normalizePolicies(value: unknown): PropertyPolicies {
  const row = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const section = (key: string) => ((row[key] && typeof row[key] === 'object' ? row[key] : {}) as Record<string, unknown>);
  const booking = section('booking');
  const checkIn = section('checkIn');
  const checkOut = section('checkOut');
  const pet = section('pet');
  return {
    booking: {
      cancellation: String(booking.cancellation || ''), prepayment: String(booking.prepayment || ''),
      taxesFees: String(booking.taxesFees || ''), payAtHotel: booking.payAtHotel === true,
    },
    checkIn: {
      time: String(checkIn.time || ''), description: String(checkIn.description || ''),
      documents: Array.isArray(checkIn.documents) ? checkIn.documents.map((item) => String(item)).filter(Boolean) : [],
    },
    checkOut: { time: String(checkOut.time || ''), description: String(checkOut.description || '') },
    pet: { description: String(pet.description || ''), status: pet.status !== false },
    children: asArray(row.children).map((item) => ({
      id: String(item.id || ''), name: String(item.name || ''), description: String(item.description || ''),
      amount: String(item.amount || ''), currency: String(item.currency || '').toUpperCase(),
      unit: String(item.unit || 'night'), status: item.status !== false,
    })),
    rules: asArray(row.rules).map((item) => ({
      id: String(item.id || ''), name: String(item.name || ''), description: String(item.description || ''),
      icon: String(item.icon || 'sparkles'), status: item.status !== false,
    })),
  };
}

function normalizeNearby(value: unknown): NearbyAttraction[] {
  const toStop = (row: Record<string, unknown>, index: number): NearbyStop => ({
    id: String(row.id || `stop-${index + 1}`), icon: String(row.icon || 'location'),
    name: String(row.name || ''), travelTime: String(row.travelTime || ''),
    travelMode: String(row.travelMode || 'drive'), distance: String(row.distance || ''),
  });
  return asArray(value).map((item) => {
    // 兼容第一版的扁平结构(景点字段直接挂在卡片上)
    const rawStops = asArray(item.stops);
    const stops = rawStops.length ? rawStops.map(toStop)
      : (item.name || item.distance ? [toStop(item, 0)] : []);
    return { id: String(item.id || ''), image: String(item.image || ''), status: item.status !== false, stops };
  });
}

function normalizeAmenities(value: unknown, legacyFacilities: unknown): PropertyAmenity[] {
  if (Array.isArray(value) && value.length) return value.map((item, index) => {
    const row = item as Partial<PropertyAmenity>;
    return {
      id: String(row.id || `amenity-${index + 1}`),
      category: ['essential', 'reception', 'dining', 'tags'].includes(String(row.category)) ? row.category! : 'essential',
      name: String(row.name || ''), icon: String(row.icon || 'sparkles'), description: String(row.description || ''),
      enabled: row.enabled !== false, highlighted: row.enabled !== false && row.highlighted === true,
    };
  }).filter((item) => item.name);
  if (!Array.isArray(legacyFacilities)) return [];
  return legacyFacilities.map((name, index) => ({
    id: `legacy-${index + 1}`, category: 'essential', name: String(name), icon: 'sparkles',
    description: '', enabled: true, highlighted: false,
  }));
}

function valueOrEmpty(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

function starLabel(count: number) {
  return count ? t('properties.profile.stars', { count }, count) : t('properties.profile.starNotProvided');
}

function filterInput(event: Event, field: 'phoneNumber1' | 'phoneNumber2' | 'latitude' | 'longitude') {
  const input = event.target as HTMLInputElement;
  const clean = field === 'latitude' || field === 'longitude' ? cleanCoordinate : cleanPhone;
  const cursor = input.selectionStart ?? input.value.length;
  const value = clean(input.value);
  if (value !== input.value) {
    const position = clean(input.value.slice(0, cursor)).length;
    input.value = value;
    input.setSelectionRange(position, position);
  }
  form[field] = value;
}

function setLocation(latitude: string, longitude: string) {
  Object.assign(form, { latitude, longitude });
}

let propertyVersion = 0;
async function load(): Promise<void> {
  const version = propertyVersion;
  loading.value = true;
  try {
    const data = await apiPropertyProfile(propertyId.value);
    if (version !== propertyVersion) return;
    property.value = data.property;
    latest.value = data.latestRevision;
    Object.assign(metrics, data.metrics, { currency: valueOrEmpty(data.metrics?.currency) });
    const row = data.editable;
    Object.assign(form, {
      propertyName: valueOrEmpty(row.store_name), phoneNumber1: valueOrEmpty(row.contact_phone),
      phoneNumber2: valueOrEmpty(row.contact_phone2), emailAddress: valueOrEmpty(row.contact_email),
      location: valueOrEmpty(row.address), countryCode: valueOrEmpty(row.country_code),
      cityKey: valueOrEmpty(row.city_key), longitude: valueOrEmpty(row.longitude), latitude: valueOrEmpty(row.latitude),
      description: valueOrEmpty(row.description), starLevel: Number(row.star_level || 0),
      website: valueOrEmpty(row.website), checkinTime: valueOrEmpty(row.checkin_time), checkoutTime: valueOrEmpty(row.checkout_time),
      amenities: normalizeAmenities(row.amenities, row.facilities),
      imageGallery: Array.isArray(row.image_gallery)
        ? row.image_gallery.map((image) => ({ url: String(image.url || ''), enabled: image.enabled !== false })).filter((image) => image.url)
        : [],
      longStay: normalizeLongStay(row.long_stay),
      hotelPolicies: normalizePolicies(row.hotel_policies),
      addons: normalizeAddons(row.addons),
      nearbyAttractions: normalizeNearby(row.nearby_attractions),
    });
    savedForm = cloneForm(form);
    ready.value = true;
  } finally {
    if (version === propertyVersion) loading.value = false;
  }
}

function beginEdit(tab: TabKey): void {
  savedForm = cloneForm(form);
  activeTab.value = tab;
  editingTab.value = tab;
  editing.value = true;
  profilePage.value?.scrollIntoView({ block: 'start' });
}

function beginDetailsEdit(): void { beginEdit('details'); }
function beginAmenitiesEdit(): void { beginEdit('amenities'); }

function selectTab(key: string): void {
  if (key === 'rooms' && !editing.value) { void router.push({ path: '/rooms', query: { propertyId: propertyId.value } }); return; }
  if (!['details', 'amenities', 'long-stay', 'policies', 'addons', 'nearby'].includes(key)) return;
  activeTab.value = key as TabKey;
  if (editing.value) editingTab.value = key as TabKey;
}

function cancelEdit(): void {
  Object.assign(form, cloneForm(savedForm));
  editing.value = false;
  profilePage.value?.scrollIntoView({ block: 'start' });
}

async function save(submit: boolean): Promise<void> {
  if (saving.value || uploading.value) return;
  const version = propertyVersion;
  const latitude = parseCoordinate(form.latitude, 90);
  const longitude = parseCoordinate(form.longitude, 180);
  if ((form.latitude.trim() && latitude === undefined) || (form.longitude.trim() && longitude === undefined)) {
    message.warning(t('properties.profile.invalidCoordinates'));
    return;
  }
  if (!form.propertyName.trim() || !form.location.trim()) {
    message.warning(t('properties.profile.required'));
    return;
  }
  if (submit && (!form.countryCode.trim() || !form.cityKey.trim())) {
    message.warning(t('properties.profile.publishLocationRequired'));
    return;
  }
  saving.value = true;
  try {
    await apiPropertyProfileSave({
      propertyId: propertyId.value, submit: submit ? 1 : 0, propertyName: form.propertyName.trim(),
      phoneNumber1: form.phoneNumber1.trim(), phoneNumber2: form.phoneNumber2.trim(),
      emailAddress: form.emailAddress.trim(), location: form.location.trim(),
      countryCode: form.countryCode.trim().toUpperCase(), cityKey: form.cityKey.trim(),
      longitude: String(longitude ?? ''), latitude: String(latitude ?? ''), description: form.description.trim(),
      starLevel: form.starLevel, website: form.website.trim(), checkinTime: form.checkinTime.trim(),
      checkoutTime: form.checkoutTime.trim(), facilities: facilities.value,
      amenities: form.amenities.map((item) => ({ ...item, name: item.name.trim(), description: item.description.trim() })),
      imageGallery: form.imageGallery.map((image) => ({ url: image.url, enabled: image.enabled })),
      longStay: {
        promotions: form.longStay.promotions.map((row) => ({ ...row, name: row.name.trim() })),
        benefits: form.longStay.benefits.map((row) => ({ ...row, name: row.name.trim() })),
      },
      hotelPolicies: {
        booking: { ...form.hotelPolicies.booking },
        checkIn: { ...form.hotelPolicies.checkIn, documents: form.hotelPolicies.checkIn.documents.map((item) => item.trim()).filter(Boolean) },
        checkOut: { ...form.hotelPolicies.checkOut },
        pet: { ...form.hotelPolicies.pet },
        children: form.hotelPolicies.children.map((row) => ({ ...row, name: row.name.trim() })),
        rules: form.hotelPolicies.rules.map((row) => ({ ...row, name: row.name.trim() })),
      },
      addons: form.addons.map((item) => ({ ...item, description: item.description.trim() })),
      nearbyAttractions: form.nearbyAttractions.map((card) => ({
        ...card,
        stops: card.stops.map((stop) => ({ ...stop, name: stop.name.trim(), travelTime: stop.travelTime.trim(), distance: stop.distance.trim() })),
      })),
    });
    if (version !== propertyVersion) return;
    message.success(t(submit ? 'properties.profile.submitted' : 'common.saveSuccess'));
    editing.value = false;
    await load();
    if (version === propertyVersion) profilePage.value?.scrollIntoView({ block: 'start' });
  } finally {
    if (version === propertyVersion) saving.value = false;
  }
}

function chooseImage(): void {
  if (!galleryFull.value && !uploading.value && !saving.value) fileInput.value?.click();
}

async function uploadImage(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || uploading.value || galleryFull.value || saving.value) return;
  const version = propertyVersion;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
    message.warning(t('properties.profile.invalidImage'));
    return;
  }
  uploading.value = true;
  try {
    const uploaded = await apiPropertyProfileImageUpload(propertyId.value, file);
    if (version !== propertyVersion || !editing.value || galleryFull.value) return;
    if (!form.imageGallery.some((image) => image.url === uploaded.url)) form.imageGallery.push({ url: uploaded.url, enabled: true });
  } finally {
    if (version === propertyVersion) uploading.value = false;
  }
}

function removeImage(index: number): void {
  form.imageGallery.splice(index, 1);
}

async function togglePublish(): Promise<void> {
  const version = propertyVersion;
  const enabled = Number(property.value.publish_status || 0) !== 1;
  await apiPropertyPublish(propertyId.value, enabled);
  if (version !== propertyVersion) return;
  message.success(t(enabled ? 'properties.profile.published' : 'properties.profile.offline'));
  await load();
}

onMounted(load);

/**
 * 左上角切换物业时,BasicLayout 会把路由推到新物业的 profile;组件被复用不会重挂载,
 * 所以这里必须自己跟着路由参数重新拉数据(否则一直显示旧物业的资料)。
 */
watch(propertyId, () => {
  propertyVersion++;
  ready.value = false;
  uploading.value = saving.value = false;
  if (!propertyId.value) { void router.push('/properties'); return; }
  editing.value = false;
  activeTab.value = 'details';
  editingTab.value = 'details';
  void load();
});
</script>

<template>
  <main ref="profilePage" class="profile-page">
    <a-spin v-if="!ready" :spinning="loading">
      <a-button v-if="!loading" @click="load">{{ t('properties.profile.retryLoad') }}</a-button>
    </a-spin>
    <a-spin v-else :spinning="loading">
      <template v-if="!editing">
        <header class="profile-head">
          <div><h1>{{ t('properties.profile.title') }}</h1><p>{{ t('properties.profile.subtitle') }}</p></div>
          <div class="profile-tools">
            <RouterLink v-if="canViewTutorials" to="/support/guides" class="tutorial-link">
              <PromoIcon name="play" :size="16" />{{ t('properties.tutorialVideos') }}
            </RouterLink>
            <a-button v-perm="['mch:properties:profile-edit', 'mch:properties:profile-submit']" type="primary" :disabled="loading || latest?.status === 1" @click="beginEdit(activeTab === 'addons' ? 'addons' : 'details')"><EditOutlined />{{ t('properties.profile.edit') }}</a-button>
          </div>
        </header>

        <div class="summary-grid">
          <article class="summary-card"><div class="summary-label"><span>{{ t('properties.profile.roomTypesMetric') }}</span><span class="metric-icon amber"><PromoIcon name="bed-double" :size="18" /></span></div><strong>{{ metrics.roomTypes.length ? metrics.roomTypes.join(', ') : '—' }}</strong></article>
          <article class="summary-card"><div class="summary-label"><span>{{ t('properties.profile.totalRooms') }}</span><span class="metric-icon blue"><PromoIcon name="building-2" :size="18" /></span></div><strong>{{ t('properties.profile.roomsCount', { count: metrics.totalRooms }) }}</strong></article>
          <article class="summary-card"><div class="summary-label"><span>{{ t('properties.profile.guestRating') }}</span><span class="metric-icon gold"><PromoIcon name="star" :size="18" /></span></div><strong>{{ metrics.guestReviewCount ? `${metrics.guestRating.toFixed(1)} ★` : '—' }}</strong></article>
        </div>
      </template>
      <header v-else class="edit-head">
        <button type="button" :disabled="saving || uploading" @click="cancelEdit"><ArrowLeftOutlined /> {{ form.propertyName || t('properties.profile.title') }}</button>
        <strong>{{ t('properties.profile.edit') }}</strong>
      </header>

      <nav class="profile-tabs" :aria-label="t('properties.profile.title')">
        <button v-for="tab in tabs" :key="tab.key" type="button" :class="{ active: tab.key === activeTab }" :aria-current="tab.key === activeTab ? 'page' : undefined" :disabled="editing && tab.key === 'rooms'" @click="selectTab(tab.key)">{{ tab.label }}</button>
      </nav>

      <a-alert v-if="latest?.status === 3" type="error" show-icon :message="t('properties.profile.rejected')" :description="hasApprovedProfile ? t('properties.profile.rejectedPreviousLive', { reason: latest.reject_reason || '-' }) : latest.reject_reason" class="state-alert" />
      <a-alert v-else-if="latest?.status === 1" type="info" show-icon :message="t('properties.profile.pending')" :description="hasApprovedProfile ? t('properties.profile.pendingPreviousLive') : undefined" class="state-alert" />
      <a-alert v-else-if="!hasApprovedProfile" type="warning" show-icon :message="t('properties.profile.incomplete')" :description="t('properties.profile.incompleteTip')" class="state-alert" />

      <template v-if="!editing && activeTab === 'details'">
        <section class="profile-card">
          <div class="section-head"><h2>{{ t('properties.profile.details') }}</h2><button v-perm="['mch:properties:profile-edit', 'mch:properties:profile-submit']" type="button" class="mtrip-edit-pill" :disabled="loading || latest?.status === 1" @click="beginDetailsEdit"><EditOutlined />{{ t('common.edit') }}</button></div>
          <dl class="details-grid">
            <div><dt>{{ t('properties.profile.hotelName') }}</dt><dd>{{ form.propertyName || t('properties.profile.notProvided') }}</dd></div>
            <div><dt>{{ t('properties.profile.star') }}</dt><dd>{{ starLabel(form.starLevel) }}</dd></div>
            <div><dt>{{ t('properties.profile.phone') }}</dt><dd>{{ [form.phoneNumber1, form.phoneNumber2].filter(Boolean).join(' / ') || t('properties.profile.notProvided') }}</dd></div>
            <div><dt>{{ t('properties.profile.email') }}</dt><dd>{{ form.emailAddress || t('properties.profile.notProvided') }}</dd></div>
            <div>
              <dt>{{ t('properties.profile.website') }}</dt>
              <dd>
                <a v-if="websiteLink" :href="websiteLink" target="_blank" rel="noopener noreferrer">{{ form.website }} <LinkOutlined /></a>
                <template v-else>{{ form.website.trim() || t('properties.profile.notProvided') }}</template>
              </dd>
            </div>
            <div><dt>{{ t('properties.new.location') }}</dt><dd>{{ form.location || t('properties.profile.notProvided') }}</dd></div>
          </dl>
        </section>
        <section class="profile-card simple-card">
          <h2>{{ t('properties.profile.highlight') }}</h2>
          <p :class="{ empty: !form.description.trim() }">{{ form.description.trim() || t('properties.profile.highlightExample') }}</p>
          <h2>{{ t('properties.profile.highlightTags') }}</h2>
          <HotelAmenityList v-if="highlightTags.length" :items="highlightTags" tags />
          <p v-else class="empty">{{ t('properties.profile.noHighlight') }}</p>
          <h2>{{ t('properties.profile.highlightAmenities') }}</h2>
          <HotelAmenityList v-if="highlightAmenities.length" :items="highlightAmenities" />
          <p v-else class="empty">{{ t('properties.profile.noHighlight') }}</p>
        </section>
        <section class="profile-card simple-card">
          <h2>{{ t('properties.profile.hotelImages') }}</h2>
          <div v-if="form.imageGallery.length" class="view-image-grid"><div v-for="(image, index) in form.imageGallery" :key="image.url" :class="['view-image', { disabled: !image.enabled }]"><img :src="image.url" :alt="t('properties.profile.imageAlt', { name: form.propertyName, index: index + 1 })" /><i v-if="image.enabled" /></div></div>
          <div v-else class="image-empty"><span>▧</span><p>{{ t('properties.profile.noImages') }}</p></div>
        </section>
        <footer class="actions">
          <div class="publication-state"><span :class="['status-dot', { live: isPublic }]" />{{ publicationLabel }}</div>
          <a-button v-if="Number(property.content_status) === 2" v-perm="'mch:properties:publish'" @click="togglePublish">{{ t(Number(property.publish_status) === 1 ? 'properties.profile.takeOffline' : 'properties.profile.publish') }}</a-button>
        </footer>
      </template>

      <HotelAmenities v-else-if="!editing && activeTab === 'amenities'" v-model="form.amenities" :disabled="loading || latest?.status === 1" @edit-requested="beginAmenitiesEdit" />
      <HotelLongStay v-else-if="!editing && activeTab === 'long-stay'" :property-id="propertyId" v-model="form.longStay" :disabled="loading || latest?.status === 1" @edit-requested="beginEdit('long-stay')" />
      <HotelPolicies v-else-if="!editing && activeTab === 'policies'" v-model="form.hotelPolicies" :currency="metrics.currency" :disabled="loading || latest?.status === 1" @edit-requested="beginEdit('policies')" />
      <HotelAddonServices v-else-if="!editing && activeTab === 'addons'" v-model="form.addons" :disabled="loading || latest?.status === 1" @edit-requested="beginEdit('addons')" />
      <HotelNearby v-else-if="!editing && activeTab === 'nearby'" v-model="form.nearbyAttractions" :property-id="propertyId" :disabled="loading || latest?.status === 1" @edit-requested="beginEdit('nearby')" />

      <template v-else-if="editing && editingTab === 'details'">
        <ProfileSection :title="t('properties.profile.hotelInformation')">
          <a-form layout="vertical" class="form-grid">
            <a-form-item :label="t('properties.profile.hotelName')" required><a-input v-model:value="form.propertyName" :maxlength="100" /></a-form-item>
            <a-form-item :label="t('properties.profile.star')"><a-select v-model:value="form.starLevel"><a-select-option v-for="star in [0, 1, 2, 3, 4, 5]" :key="star" :value="star">{{ starLabel(star) }}</a-select-option></a-select></a-form-item>
            <a-form-item :label="t('properties.profile.phone1')"><a-input :value="form.phoneNumber1" type="tel" placeholder="+959" :maxlength="50" @input="filterInput($event, 'phoneNumber1')" /></a-form-item>
            <a-form-item :label="t('properties.profile.phone2')"><a-input :value="form.phoneNumber2" type="tel" placeholder="+959" :maxlength="50" @input="filterInput($event, 'phoneNumber2')" /></a-form-item>
            <a-form-item :label="t('properties.profile.email')"><a-input v-model:value="form.emailAddress" type="email" :maxlength="100" /></a-form-item>
            <a-form-item :label="t('properties.profile.websiteLink')">
              <div class="website-field">
                <a-input v-model:value="form.website" :maxlength="255" inputmode="url" />
                <a v-if="websiteLink" :href="websiteLink" target="_blank" rel="noopener noreferrer"
                  :title="t('properties.profile.openWebsite')" :aria-label="t('properties.profile.openWebsite')"><LinkOutlined /></a>
              </div>
            </a-form-item>
          </a-form>
        </ProfileSection>

        <ProfileSection :title="t('properties.profile.hotelLocation')">
          <a-form layout="vertical" @submit.prevent>
            <a-form-item :label="t('properties.profile.fullAddress')" required><a-textarea v-model:value="form.location" :rows="2" :maxlength="255" /></a-form-item>
            <a-form-item :label="t('properties.profile.exactCoordinates')">
              <HotelLocationMap :latitude="form.latitude" :longitude="form.longitude" @locate="setLocation" />
            </a-form-item>
            <div class="form-grid compact">
              <a-form-item :label="t('properties.profile.latitude')"><a-input :value="form.latitude" placeholder="16.805 N" @input="filterInput($event, 'latitude')" /></a-form-item>
              <a-form-item :label="t('properties.profile.longitude')"><a-input :value="form.longitude" placeholder="96.155 E" @input="filterInput($event, 'longitude')" /></a-form-item>
              <a-form-item :label="t('properties.profile.country')"><a-input v-model:value="form.countryCode" :maxlength="2" /></a-form-item>
              <a-form-item :label="t('properties.profile.city')"><a-input v-model:value="form.cityKey" :maxlength="80" /></a-form-item>
            </div>
          </a-form>
        </ProfileSection>

        <ProfileSection :title="t('properties.profile.hotelHighlight')">
          <a-form layout="vertical"><a-form-item :label="t('properties.profile.highlight')"><a-textarea v-model:value="form.description" :placeholder="t('properties.profile.highlightExample')" :rows="4" /></a-form-item></a-form>
        </ProfileSection>

        <ProfileSection :title="t('properties.profile.hotelImages')" class="images-editor">
          <template #count><em>{{ t('properties.profile.activeOnly', { active: activeImages.length, total: IMAGE_LIMIT }) }}</em></template>
          <template #actions>
            <input ref="fileInput" class="file-input" type="file" accept="image/jpeg,image/png,image/webp" @change="uploadImage" />
            <a-button type="primary" :disabled="galleryFull || saving" :loading="uploading" @click="chooseImage"><PlusOutlined />{{ t('properties.profile.addNewImage') }}</a-button>
          </template>
          <p v-if="galleryFull">{{ t('properties.profile.imageLimit', { limit: IMAGE_LIMIT }) }}</p>
          <p class="upload-hint">{{ t('properties.profile.uploadHint') }}</p>
          <div v-if="form.imageGallery.length" class="edit-image-grid">
            <article v-for="(image, index) in form.imageGallery" :key="`${image.url}-${index}`" class="image-editor-card">
              <div class="image-frame" :class="{ disabled: !image.enabled }"><img :src="image.url" :alt="t('properties.profile.imageAlt', { name: form.propertyName, index: index + 1 })" />
                <a-popconfirm :title="t('properties.profile.deleteImage')" :ok-text="t('common.delete')" :cancel-text="t('common.cancel')" @confirm="removeImage(index)">
                  <button type="button" :aria-label="t('common.delete')"><DeleteOutlined /></button>
                </a-popconfirm>
              </div>
              <div class="image-status"><span>{{ t('properties.profile.imageStatus') }}</span><a-switch v-model:checked="image.enabled" /></div>
            </article>
          </div>
          <div v-else class="image-empty"><span>▧</span><p>{{ t('properties.profile.noImages') }}</p></div>
        </ProfileSection>

      </template>
      <HotelAmenities v-else-if="editingTab === 'amenities'" v-model="form.amenities" editing />
      <HotelLongStay v-else-if="editingTab === 'long-stay'" :property-id="propertyId" v-model="form.longStay" editing />
      <HotelPolicies v-else-if="editingTab === 'policies'" v-model="form.hotelPolicies" :currency="metrics.currency" editing />
      <HotelAddonServices v-else-if="editingTab === 'addons'" v-model="form.addons" editing />
      <HotelNearby v-else-if="editingTab === 'nearby'" v-model="form.nearbyAttractions" :property-id="propertyId" editing />

      <footer v-if="editing" class="edit-actions">
        <a-button :disabled="saving || uploading" @click="cancelEdit">{{ t('common.cancel') }}</a-button>
        <a-button v-perm="'mch:properties:profile-edit'" :disabled="uploading" :loading="saving" @click="save(false)">{{ t('rooms.actions.saveDraft') }}</a-button>
        <a-button v-perm="'mch:properties:profile-submit'" type="primary" :disabled="uploading" :loading="saving" @click="save(true)">{{ t('rooms.actions.submitReview') }}</a-button>
      </footer>
    </a-spin>
  </main>
</template>

<style scoped lang="less">
.profile-page {
  --profile-primary: #4169ed;
  --profile-text: #181b2a;
  --profile-muted: #8c8f9b;
  --profile-border: #e9ebf2;
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - 56px);
  padding: 22px 28px 48px;
  background: #f4f6fb;
  color: var(--profile-text);
}
.profile-page :deep(.ant-btn-primary) { background: var(--profile-primary); border-color: var(--profile-primary); box-shadow: none; }
/* a-spin 的两层包裹容器也要撑满,底部操作栏才能被 margin-top:auto 顶到页面底部 */
.profile-page :deep(.ant-spin-nested-loading), .profile-page :deep(.ant-spin-container) { display: flex; flex: 1; flex-direction: column; }
.profile-head, .edit-head, .section-head, .actions, .edit-actions { display: flex; align-items: center; justify-content: space-between; gap: 20px; }
.profile-head { margin-bottom: 20px; flex-wrap: wrap; }
.profile-head h1 { margin: 0 0 4px; font-size: 20px; line-height: 30px; font-weight: 700; }
.profile-head p { max-width: 500px; margin: 0; color: var(--profile-muted); font-size: 14px; line-height: 21px; }
.profile-tools { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.profile-tools .ant-btn, .tutorial-link { display: inline-flex; align-items: center; justify-content: center; height: 42px; border-radius: 8px; padding: 0 16px; font-weight: 600; }
.tutorial-link { gap: 8px; border: 1px solid #dce2ef; color: var(--profile-primary); background: white; }
.tutorial-link:hover { border-color: currentColor; }
.edit-head { justify-content: flex-start; margin: 0 0 18px; }
.edit-head button { border: 0; background: none; color: #7e8391; cursor: pointer; }
.edit-head strong { padding-left: 14px; border-left: 1px solid #dfe2ea; font-size: 15px; }
.summary-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; margin-bottom: 18px; }
.summary-card, .profile-card, .profile-tabs { border: 1px solid var(--profile-border); border-radius: 10px; background: #fff; box-shadow: 0 2px 6px rgb(24 27 42 / 3%); }
.summary-card { display: flex; flex-direction: column; justify-content: space-between; min-height: 110px; padding: 16px; }
.summary-label { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--profile-muted); font-size: 12px; }
.summary-card strong { margin-top: 12px; font-size: 18px; line-height: 26px; font-weight: 700; overflow-wrap: anywhere; }
.metric-icon { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 8px; }
.metric-icon.amber { color: #ed9a3a; background: #fff7e9; }.metric-icon.blue { color: #5b83f5; background: #eef4ff; }.metric-icon.gold { color: #f7bd22; background: #fffbea; }
.profile-tabs { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(max-content, 1fr); margin-bottom: 20px; padding: 0 12px; overflow-x: auto; }
.profile-tabs button { position: relative; height: 56px; padding: 0 14px; font-size: 16px; border: 0; background: transparent; color: #858895; font-weight: 600; white-space: nowrap; cursor: pointer; }.profile-tabs button:disabled { cursor: not-allowed; }
.profile-tabs button.active { color: var(--profile-primary); }
.profile-tabs button.active::after { position: absolute; right: 6px; bottom: 0; left: 6px; height: 3px; border-radius: 3px 3px 0 0; background: var(--profile-primary); content: ''; }
.state-alert { margin-bottom: 16px; }
.profile-card { margin-bottom: 20px; padding: 20px; }
.profile-card h2 { margin: 0; font-size: 14px; line-height: 22px; font-weight: 700; }
.section-head { min-height: 32px; padding-bottom: 10px; border-bottom: 1px solid #eef0f4; }
/* 只染「默认(描边)」按钮;主按钮被这条规则命中会把白字染成主色,在蓝底上几乎看不见
   —— Hotel Images 卡头的 Add New 就是这么被误伤的(用户截图) */
.section-head .ant-btn:not(.ant-btn-primary) { border-color: var(--profile-primary); color: var(--profile-primary); }
.details-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; margin: 20px 0 0; font-size: 16px; line-height: 24px; }
.details-grid dt { margin-bottom: 16px; color: var(--profile-muted); }
.details-grid dd { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
.website-field { display: flex; align-items: center; gap: 8px; }
.website-field > a { display: grid; flex: 0 0 40px; height: 40px; place-items: center; border-radius: 6px; background: #eef2ff; font-size: 18px; }
.website-field > a:hover { background: #dbe4ff; }
.simple-card h2 { margin-bottom: 16px; color: #7d808b; font-size: 16px; font-weight: 500; }
.simple-card h2:not(:first-child) { margin-top: 24px; }
.simple-card p { margin: 0; font-size: 16px; line-height: 24px; font-weight: 500; white-space: pre-line; overflow-wrap: anywhere; }
.empty { color: #858895; }
.view-image i { width: 8px; height: 8px; border-radius: 50%; background: #16c96b; box-shadow: 0 0 0 3px rgb(22 201 107 / 12%); }
.view-image-grid, .edit-image-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.view-image, .image-frame { position: relative; overflow: hidden; border-radius: 3px; background: #edf0f4; aspect-ratio: 4 / 3; }.view-image img, .image-frame img { width: 100%; height: 100%; object-fit: cover; }.view-image.disabled img { filter: grayscale(1); opacity: .62; }.view-image i { position: absolute; top: 10px; left: 10px; }
.image-empty { display: grid; min-height: 150px; place-items: center; align-content: center; color: #a2a6b1; }.image-empty span { font-size: 34px; }.image-empty p { margin: 6px 0 0; }
.actions { margin-top: 22px; }.publication-state { display: flex; align-items: center; gap: 8px; color: #777b88; font-size: 13px; }.status-dot { width: 8px; height: 8px; border-radius: 50%; background: #b9bdc8; }.status-dot.live { background: #16c96b; }
.form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 20px; }.edit-card :deep(.ant-form-item) { margin-bottom: 14px; }.edit-card :deep(.ant-form-item-label > label) { color: #555a68; font-size: 14px; font-weight: 600; }
.edit-card :deep(.ant-input), .edit-card :deep(.ant-select-selector) { border-color: #e4e7ef; border-radius: 6px; }
.edit-card :deep(input.ant-input), .edit-card :deep(.ant-select-single .ant-select-selector) { min-height: 42px; align-items: center; }
.images-editor em { display: inline-block; margin-left: 8px; color: #ca703c; font-size: 12px; font-style: normal; font-weight: 600; }
.file-input { display: none; }
.upload-hint { margin: 0 0 14px; color: #727786; font-size: 12px; }
.image-frame.disabled img { filter: grayscale(1); opacity: .58; }.image-frame button { position: absolute; top: 8px; right: 8px; display: grid; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 50%; background: rgb(255 255 255 / 90%); color: #ff3b4d; cursor: pointer; place-items: center; }.image-status { display: flex; align-items: center; justify-content: space-between; padding: 11px 2px 2px; color: #707480; font-size: 12px; font-weight: 600; }
/* margin-top:auto 负责「内容比视口短时也贴页面底」,sticky 负责「内容长时滚动中吸底」 */
.edit-actions { position: sticky; z-index: 3; bottom: 0; margin: auto -28px -48px; padding: 14px 28px; justify-content: flex-end; border-top: 1px solid #e5e8ef; background: rgb(255 255 255 / 96%); box-shadow: 0 -4px 14px rgb(24 27 42 / 5%); }

@media (max-width: 900px) {
  .profile-page { padding: 18px 16px 36px; }
  .view-image-grid, .edit-image-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .edit-actions { margin: auto -16px -36px; padding: 12px 16px; }
}
@media (max-width: 600px) {
  .profile-tools { width: 100%; gap: 8px; }
  .profile-tools .ant-btn, .tutorial-link { padding: 0 8px; font-size: 12px; flex: 1; white-space: nowrap; }
  .profile-card { padding: 16px; }
  .edit-head { flex-wrap: wrap; gap: 8px; overflow-wrap: anywhere; }
  .details-grid, .form-grid, .summary-grid, .view-image-grid, .edit-image-grid { grid-template-columns: 1fr; }
  .summary-card { min-height: 86px; padding: 12px 16px; }
  .details-grid dt { margin-bottom: 6px; }
  .edit-actions { flex-wrap: wrap; gap: 8px; }
  .edit-actions .ant-btn { flex: 1; padding: 0 6px; font-size: 12px; }
}
</style>

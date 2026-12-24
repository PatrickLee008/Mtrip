<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { SearchOutlined } from '@ant-design/icons-vue';
import { map as createMap, tileLayer, marker, divIcon, control, type Map, type Marker } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { coordinates } from '../profileFields';

const props = defineProps<{ latitude: string; longitude: string }>();
const emit = defineEmits<{ locate: [latitude: string, longitude: string] }>();
const { t } = useI18n();
const canvas = ref<HTMLDivElement>();
const query = ref('');
const searching = ref(false);
const searchError = ref('');
const tilesUnavailable = ref(false);
const selected = computed(() => coordinates(props.latitude, props.longitude));
const tip = computed(() => {
  if (searchError.value) return searchError.value;
  if (tilesUnavailable.value) return 'mapUnavailable';
  return selected.value ? 'mapTip' : 'mapPlacePin';
});
let map: Map;
let pin: Marker;
let resize: ResizeObserver;
let request: AbortController | undefined;

function cancelSearch() {
  request?.abort();
  request = undefined;
  searching.value = false;
  searchError.value = '';
}

function locate(lat: number, lng: number) {
  cancelSearch();
  const point = coordinates(lat.toFixed(7), lng.toFixed(7));
  if (!point) return;
  if (selected.value && pin.getLatLng().equals(point)) map.panTo(point, { animate: false });
  emit('locate', String(point[0]), String(point[1]));
}

async function search() {
  const term = query.value.trim();
  if (!term || searching.value) return;
  const pair = term.split(/[,，]/).map(part => part.trim());
  if (pair.length >= 2 && /^[\d.+,\s，NSEW-]+$/i.test(term)) {
    const point = pair.length === 2 && coordinates(pair[0], pair[1]);
    if (point) locate(...point);
    else searchError.value = 'invalidCoordinates';
    return;
  }
  const current = new AbortController();
  request = current;
  searching.value = true;
  searchError.value = '';
  const timer = window.setTimeout(() => current.abort(), 10000);
  try {
    // Only an explicitly submitted search goes to Photon, never the saved address.
    const url = new URL(import.meta.env.VITE_PHOTON_URL || 'https://photon.komoot.io/api/', location.origin);
    url.searchParams.set('q', term);
    url.searchParams.set('limit', '1');
    const response = await fetch(url, { signal: current.signal, credentials: 'omit' });
    if (!response.ok) throw new Error(String(response.status));
    const data = await response.json();
    if (request !== current) return;
    const [lng, lat] = data.features?.[0]?.geometry?.coordinates ?? [];
    if (typeof lat === 'number' && typeof lng === 'number' && coordinates(String(lat), String(lng))) locate(lat, lng);
    else searchError.value = 'mapEmpty';
  } catch {
    if (request === current) searchError.value = 'mapError';
  } finally {
    clearTimeout(timer);
    if (request === current) {
      request = undefined;
      searching.value = false;
    }
  }
}

onMounted(() => {
  // 首次无坐标时仅定位视口，不能把默认中心写进酒店资料。
  map = createMap(canvas.value!, { zoomControl: false, scrollWheelZoom: false, maxZoom: 19, minZoom: 2 })
    .setView(selected.value ?? [16.8, 96.15], selected.value ? 16 : 6);
  control.zoom({ position: 'bottomright', zoomInTitle: t('properties.profile.zoomIn'), zoomOutTitle: t('properties.profile.zoomOut') }).addTo(map);
  tileLayer(import.meta.env.VITE_OSM_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }).on('tileerror', () => { tilesUnavailable.value = true; })
    .on('tileload', () => { tilesUnavailable.value = false; }).addTo(map);
  pin = marker(map.getCenter(), {
    draggable: true, title: t('properties.profile.mapTip'),
    icon: divIcon({ className: 'hotel-pin', iconSize: [30, 38], iconAnchor: [15, 37] }),
  }).on('dragstart', cancelSearch).on('dragend', () => {
    const { lat, lng } = pin.getLatLng().wrap();
    locate(lat, lng);
  });
  if (selected.value) pin.addTo(map);
  map.on('click', ({ latlng }) => locate(latlng.lat, latlng.wrap().lng));
  resize = new ResizeObserver(() => map.invalidateSize({ animate: false }));
  resize.observe(canvas.value!);
});

watch(query, cancelSearch);
watch(selected, (next, previous) => {
  cancelSearch();
  if (!next) { pin.remove(); return; }
  pin.setLatLng(next).addTo(map);
  map.setView(next, previous ? map.getZoom() : Math.max(map.getZoom(), 15), { animate: false });
});
onBeforeUnmount(() => {
  cancelSearch();
  resize.disconnect();
  map.remove();
});
</script>

<template>
  <div class="location-map">
    <div ref="canvas" class="map-canvas" :aria-label="t('properties.profile.exactCoordinates')" />
    <a-input-search v-model:value="query" class="place-search" :placeholder="t('properties.profile.mapSearch')"
      :aria-label="t('properties.profile.mapSearch')" :loading="searching" allow-clear @search="search">
      <template #enterButton><a-button html-type="button" :aria-label="t('common.search')"><SearchOutlined /></a-button></template>
    </a-input-search>
    <span class="map-tip" role="status">{{ t('properties.profile.' + tip) }}</span>
  </div>
</template>

<style scoped>
.location-map { position: relative; isolation: isolate; overflow: hidden; border-radius: 8px; }
.map-canvas { height: 300px; z-index: 0; }
.place-search { position: absolute; top: 14px; left: 14px; width: min(380px, calc(100% - 28px)); box-shadow: 0 1px 6px #18202f22; }
.map-tip { position: absolute; bottom: 24px; left: 12px; max-width: calc(100% - 72px); padding: 8px 12px; border-radius: 6px; background: white; color: #bc5926; font-size: 12px; font-weight: 600; pointer-events: none; }
.map-canvas :deep(.hotel-pin::before) { content: ''; position: absolute; inset: 0 0 auto; height: 30px; border: 3px solid white; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); background: radial-gradient(white 28%, var(--profile-primary) 30%); box-shadow: -2px 2px 6px #14254a44; }
</style>

<template>
  <PageContainer>
    <div class="rooms-page">
      <header class="page-head">
        <div>
          <h1>{{ t('rooms.title') }}</h1>
          <p>{{ tr('Manage your room types, facilities, pricing, and interactive views.', '管理客房类型、设施、价格与交互视图。') }}</p>
        </div>
        <div class="page-actions">
          <RouterLink v-if="!user.profile?.impersonation && user.hasPerm('mch:support:guides')" to="/support/guides" class="tutorial-link">
            <Play :size="16" aria-hidden="true" />{{ t('properties.tutorialVideos') }}
          </RouterLink>
          <a-button v-perm="'mch:rooms:add'" type="primary" @click="openEditor(0, query.propertyId)"><PlusOutlined />{{ tr('Add New Room Type', '新增房型') }}</a-button>
        </div>
      </header>
      <div class="metrics"><article class="metric total"><div><span>{{ tr('Total Rooms', '客房总数') }}</span><HomeOutlined /></div><strong>{{ metrics.totalRooms }} {{ tr('Rooms', '间客房') }}</strong></article><article v-for="item in metrics.roomTypes" :key="item.id" class="metric"><div><span>{{ item.room_name }}</span><ApartmentOutlined /></div><strong>{{ item.base_stock }} {{ tr('Rooms', '间客房') }}</strong></article></div>
      <section class="toolbar"><a-input v-model:value="query.keyword" class="room-search" :placeholder="tr('Search room types...', '搜索房型…')" allow-clear @press-enter="search" /><a-select v-model:value="query.propertyId" :placeholder="t('rooms.filters.hotel')" allow-clear @change="changeHotel"><a-select-option v-for="hotel in hotels" :key="hotel.id" :value="hotel.id">{{ hotel.property_name }}</a-select-option></a-select><a-popover trigger="click" placement="bottomLeft"><template #content><div class="filter-panel"><label>{{ t('rooms.columns.saleStatus') }}</label><a-select v-model:value="query.status" allow-clear :placeholder="t('rooms.filters.status')" @change="search"><a-select-option :value="1">{{ t('rooms.status.active') }}</a-select-option><a-select-option :value="2">{{ t('rooms.status.inactive') }}</a-select-option></a-select><label>{{ t('rooms.columns.reviewStatus') }}</label><a-select v-model:value="query.reviewStatus" allow-clear :placeholder="t('rooms.filters.reviewStatus')" @change="search"><a-select-option v-for="(_, i) in reviewLabels" :key="i" :value="i">{{ reviewLabels[i] }}</a-select-option></a-select></div></template><a-button :type="query.status || query.reviewStatus !== undefined ? 'primary' : 'default'"><FilterOutlined />{{ tr('Filter', '筛选') }}</a-button></a-popover><a-select v-model:value="query.sort" :options="sortOptions" class="sort-select" @change="search" /><span class="result-count">{{ tr(`Showing ${list.length} of ${total} room types`, `显示 ${list.length} / ${total} 个房型`) }}</span></section>
      <a-spin :spinning="loading"><section class="rooms-panel"><a-result v-if="failed" status="error" :title="tr('Unable to load rooms', '房型加载失败')"><template #extra><a-button @click="loadList">{{ tr('Retry', '重试') }}</a-button></template></a-result><a-empty v-else-if="!list.length && !loading" :description="tr('No room types found', '暂无房型')" /><div class="room-grid">
        <article v-for="room in list" :key="room.id" class="room-card">
          <div class="cover"><img v-if="room.images?.[0]" :src="room.images[0]" :alt="room.room_name" /><HomeOutlined v-else class="empty-cover" /><span :class="['status-dot', { active: room.status === 1 && room.approved_version > 0 }]" :title="room.status === 1 && room.approved_version > 0 ? t('rooms.status.active') : t('rooms.status.inactive')" /></div>
          <div class="room-body">
            <div class="room-name"><h2>{{ room.room_name }}</h2><span>{{ room.base_stock }} {{ tr('Rooms', '间') }}</span></div><p v-if="!query.propertyId" class="property-name">{{ room.property_name }}</p>
            <div class="room-spec"><span><UsersRound />{{ room.max_guests }} {{ tr('Guests', '人') }}</span><span :title="bedLabel(room)"><BedDouble />{{ bedLabel(room) }}</span><span><Scaling />{{ areaLabel(room) }}</span></div>
            <div class="room-price">{{ room.currency }} {{ Number(room.base_price).toLocaleString() }}<small> / {{ tr('night', '晚') }}</small></div>
            <div class="review-line"><a-tag :color="reviewColor(room.review_status)">{{ reviewLabels[room.review_status] }}</a-tag><span class="stock-line"><span>{{ tr('Available today', '今日可售') }} {{ room.today_stock_left || 0 }}</span><span v-if="room.upcoming_stock_left != null" :class="['upcoming', { tight: upcomingTight(room) }]" :title="room.upcoming_stock_date ? `${tr('Lowest sellable in window', '窗口内最低可售')} ${room.upcoming_stock_date}` : ''">{{ upcomingLabel(room, tr) }}</span></span></div><p v-if="room.reject_reason" class="reject">{{ room.reject_reason }}</p>
            <div class="card-actions"><a-button @click="openDetail(room.id, room.property_id)"><EyeOutlined />{{ tr('More Details', '更多详情') }}</a-button><a-button v-perm="'mch:rooms:edit'" type="primary" :disabled="room.review_status === 1" @click="openEditor(room.id, room.property_id)"><EditOutlined />{{ tr('Edit Room', '编辑客房') }}</a-button></div>
          </div>
        </article>
      </div><a-pagination v-if="total > query.pageSize" :current="query.page" :page-size="query.pageSize" :total="total" show-size-changer :page-size-options="['9', '18', '36']" @change="changePage" /></section></a-spin>
      <RoomEditor v-if="editorOpen" :key="`edit-${editorId}`" :id="editorId" :property-id="modalPropertyId" @close="closeModal" @saved="saved" />
      <RoomDetail v-if="detailId" :key="`detail-${detailId}`" :id="detailId" :property-id="modalPropertyId" @close="closeModal" @edit="editFromDetail" @changed="loadList" @deleted="onDeleted" />
    </div>
  </PageContainer>
</template>
<script setup lang="ts">
import { computed, onActivated, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { BedDouble, Play, Scaling, UsersRound } from '@lucide/vue';
import { ApartmentOutlined, EditOutlined, EyeOutlined, FilterOutlined, HomeOutlined, PlusOutlined } from '@ant-design/icons-vue';
import PageContainer from '@/components/PageContainer.vue';
import { apiRoomHotels, apiRoomList, type MerchantRoom, type RoomHotelOption, type RoomMetrics } from '@/api/rooms';
import { useUserStore } from '@/stores/user';
import { areaLabel, bedLabel, upcomingLabel, upcomingTight, useRoomText } from './presentation';
import RoomEditor from './components/RoomEditor.vue';
import RoomDetail from './components/RoomDetail.vue';
const { t } = useI18n(); const tr = useRoomText(); const route = useRoute(); const router = useRouter(); const user = useUserStore();
const query = reactive({ page: 1, pageSize: 9, propertyId: (Number(route.query.propertyId) || user.selectedPropertyId || undefined) as number | undefined, keyword: '', status: undefined as number | undefined, reviewStatus: undefined as number | undefined, sort: 'updated' });
const loading = ref(false); const failed = ref(false); const hotels = ref<RoomHotelOption[]>([]); const list = ref<MerchantRoom[]>([]); const total = ref(0); const metrics = ref<RoomMetrics>({ totalRooms: 0, roomTypes: [] });
const editorOpen = ref(route.path.endsWith('/create') || route.path.endsWith('/edit')); const editorId = ref(editorOpen.value ? Number(route.params.id || 0) : 0); const detailId = ref(!editorOpen.value ? Number(route.params.id || 0) : 0); const modalPropertyId = ref(Number(route.query.propertyId) || 0); let requestVersion = 0;
const reviewLabels = computed(() => ['draft', 'pending', 'approved', 'rejected', 'withdrawn'].map(k => t(`rooms.review.${k}`)));
const sortOptions = computed(() => [{ value: 'updated', label: tr('Sort by: Latest', '排序：最近更新') }, { value: 'name', label: tr('Name', '房型名称') }, { value: 'priceAsc', label: tr('Price: Low to High', '价格：从低到高') }, { value: 'priceDesc', label: tr('Price: High to Low', '价格：从高到低') }, { value: 'quantity', label: tr('Room Quantity', '客房数量') }]);
function reviewColor(status: number) { return ['default', 'processing', 'success', 'error', 'default'][status]; }
async function loadList() { const version = ++requestVersion; loading.value = true; failed.value = false; try { const data = await apiRoomList({ ...query }); if (version !== requestVersion) return; list.value = data.list; total.value = data.total; metrics.value = data.metrics; } catch { if (version === requestVersion) { failed.value = true; list.value = []; } } finally { if (version === requestVersion) loading.value = false; } }
function search() { query.page = 1; void loadList(); }
function changePage(page: number, pageSize: number) { query.page = page; query.pageSize = pageSize; void loadList(); }
function openEditor(id: number, propertyId?: number) { editorId.value = id; modalPropertyId.value = propertyId || 0; editorOpen.value = true; }
function openDetail(id: number, propertyId: number) { detailId.value = id; modalPropertyId.value = propertyId; }
function editFromDetail(id: number, propertyId: number) { detailId.value = 0; openEditor(id, propertyId); }
function closeModal() { editorOpen.value = false; detailId.value = 0; if (route.path !== '/rooms') void router.replace({ path: '/rooms', query: query.propertyId ? { propertyId: query.propertyId } : {} }); }
async function saved(id: number, propertyId: number) { editorOpen.value = false; detailId.value = id; modalPropertyId.value = propertyId; await loadList(); }
function onDeleted() {
  closeModal();
  if (list.value.length === 1 && query.page > 1) query.page--;
  void loadList();
}
function changeHotel(propertyId?: number) {
  if (propertyId && propertyId !== user.selectedPropertyId) {
    void router.replace({ path: '/rooms', query: { ...route.query, propertyId } });
    return;
  }
  search();
}
watch(() => user.selectedPropertyId, value => { query.propertyId = value || undefined; detailId.value = 0; search(); });
onMounted(async () => { hotels.value = await apiRoomHotels(); await loadList(); });
onActivated(() => { if (hotels.value.length) { query.propertyId = Number(route.query.propertyId) || user.selectedPropertyId || undefined; void loadList(); } });
</script>
<style scoped>
.rooms-page{--room-primary:#4865ed;color:#222632}.page-head{display:flex;justify-content:space-between;align-items:center;gap:24px;margin:4px 0 24px}.page-head h1{margin:0 0 6px;font-size:22px;font-weight:700}.page-head p{margin:0;color:#8790a5;max-width:530px;font-size:14px;line-height:1.6}.rooms-page :deep(.ant-btn-primary){background:var(--room-primary)}.metrics{display:flex;gap:16px;overflow-x:auto;padding-bottom:8px;margin-bottom:16px}.metric{background:#fff;border:1px solid #e9ebf1;border-radius:12px;padding:20px;min-width:calc((100% - 48px)/4);flex:0 0 calc((100% - 48px)/4);box-shadow:0 2px 5px #232d5610}.metric>div{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:24px}.metric span{color:#777f92;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.metric .anticon{padding:8px;background:#fff8e9;color:#dba250;border-radius:8px}.metric.total .anticon{background:#edf5ff;color:#6387ed}.metric strong{font-size:20px;font-weight:650}.toolbar{display:flex;gap:10px;align-items:center;border:1px solid #e9ebf1;border-radius:12px;background:#fff;padding:12px 16px;margin-bottom:20px;flex-wrap:wrap}.toolbar :deep(.room-search){width:260px;height:34px;padding-top:0;padding-bottom:0}.toolbar :deep(.room-search>input.ant-input){height:100%;min-height:0 !important}.toolbar>.ant-select{min-width:150px;max-width:220px}.result-count{margin-left:auto;font-size:12px;color:#92949d}.filter-panel{display:grid;gap:10px;min-width:220px}.filter-panel label{font-size:12px;color:#8790a5}.rooms-panel{padding:20px;border:1px solid #e9ebf1;background:#fff;border-radius:12px;min-height:240px}.room-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px}.room-card{border:1px solid #e9ebf1;border-radius:12px;overflow:hidden;background:#fff}.cover{height:200px;position:relative;overflow:hidden;background:#f0f3fb;display:flex;align-items:center;justify-content:center}.cover img{display:block;width:100%;height:100%;object-fit:cover;object-position:center}.empty-cover{font-size:46px;color:#cad3e8}.status-dot{position:absolute;left:12px;top:12px;width:11px;height:11px;border-radius:50%;background:#a4a9b5;border:2px solid #ffffff88;box-shadow:0 0 0 4px #ffffff25}.status-dot.active{background:#0dca67}.room-body{padding:18px}.room-name{display:flex;justify-content:space-between;align-items:center;gap:8px}.room-name h2{margin:0;font-size:16px;font-weight:650;overflow-wrap:anywhere}.room-name>span{flex-shrink:0;font-size:11px;border-radius:12px;color:#858a94;background:#f0f1f4;padding:3px 7px}.property-name{font-size:11px;color:#9a9eab;margin:6px 0}.room-spec{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:12px 0;font-size:12px;color:#697386}.room-spec>span{display:inline-flex;align-items:center;gap:6px;overflow-wrap:anywhere}.room-spec svg{width:16px;height:16px;flex:none}.room-price{font-size:17px;color:var(--room-primary);font-weight:600}.room-price small{font-size:11px;font-weight:400;color:#979ba6}.review-line{display:flex;align-items:center;justify-content:space-between;gap:6px;margin:12px 0;color:#9a9faa;font-size:10px}.review-line .ant-tag{font-size:10px;margin:0}.review-line .stock-line{display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:flex-end}.review-line .upcoming{color:#9a9faa}.review-line .upcoming.tight{color:#d9822b;font-weight:600}.reject{font-size:11px;color:#d95656;overflow-wrap:anywhere}.card-actions{display:flex;gap:8px;margin-top:16px}.card-actions>.ant-btn{flex:1;min-width:0;font-size:12px;padding-inline:6px}.rooms-panel>.ant-pagination{margin-top:24px;text-align:right}@media(max-width:1100px){.room-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.metric{min-width:210px}.toolbar :deep(.room-search){width:220px}}@media(max-width:650px){.page-head{align-items:flex-start;flex-direction:column;gap:12px}.room-grid{grid-template-columns:1fr}.rooms-panel{padding:12px}.metric{min-width:190px}.toolbar{padding:12px}.toolbar :deep(.room-search){width:100%}.result-count{margin-left:0;width:100%}.cover{height:210px}}
.page-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; flex-shrink: 0; }
.page-actions .ant-btn, .tutorial-link { display: inline-flex; align-items: center; justify-content: center; height: 42px; padding: 0 16px; border-radius: 8px; font-weight: 600; }
.tutorial-link { gap: 8px; color: var(--room-primary); background: #fff; border: 1px solid #dce2ef; }
.tutorial-link:hover { border-color: currentColor; }
@media (max-width: 1050px) {
  .page-head { flex-direction: column; align-items: flex-start; gap: 14px; }
  .page-actions { width: 100%; gap: 8px; }
  .page-actions .ant-btn, .tutorial-link { flex: 1 0 auto; font-size: 12px; padding-inline: 8px; }
}
</style>

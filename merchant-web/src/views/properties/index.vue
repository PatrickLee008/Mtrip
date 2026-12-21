<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { CoffeeOutlined, EnvironmentOutlined, PlusOutlined } from '@ant-design/icons-vue';
import { apiPropertyList, type PropertyRow } from '@/api/properties';
import { useUserStore } from '@/stores/user';
import PromoIcon from '@/views/promotions/components/PromoIcon.vue';
import resortImage from '@/assets/properties/hotel-resort.png';
import boutiqueImage from '@/assets/properties/hotel-boutique.png';
import villasImage from '@/assets/properties/hotel-villas.png';

const { t } = useI18n();
const router = useRouter();
const route = useRoute();
const userStore = useUserStore();
const loading = ref(false);
const properties = ref<PropertyRow[]>([]);
const searchKeyword = computed(() => typeof route.query.search === 'string' ? route.query.search.trim().toLowerCase() : '');
const filteredProperties = computed(() => properties.value.filter((item) =>
  !searchKeyword.value || [item.store_name, item.address, item.merchant_name].some((value) => value?.toLowerCase().includes(searchKeyword.value)),
));
const hotels = computed(() => properties.value.filter((item) => item.business_type === 'hotel'));
const restaurants = computed(() => properties.value.filter((item) => item.business_type === 'restaurant'));

const canAdd = computed(() => userStore.hasPerm('mch:properties:add'));
const canViewTutorials = computed(() => !userStore.profile?.impersonation && userStore.hasPerm('mch:support:guides'));
const summary = computed(() => [
  { label: t('properties.total'), value: properties.value.length, sub: t('properties.acrossPortfolio'), icon: 'house', tone: 'blue' },
  { label: t('sidebar.hotels'), value: hotels.value.length, sub: t('properties.hotelSubtitle'), icon: 'building-2', tone: 'blue' },
  { label: t('sidebar.restaurants'), value: restaurants.value.length, sub: t('properties.restaurantSubtitle'), icon: 'utensils', tone: 'orange' },
  { label: t('properties.activeListings'), value: properties.value.filter((item) => publicationStatus(item) === 'published').length, sub: t('properties.activeSubtitle'), icon: 'circle-check', tone: 'green' },
]);
const groups = computed(() => [
  { key: 'hotel', title: t('sidebar.hotels'), items: filteredProperties.value.filter((item) => item.business_type === 'hotel') },
  { key: 'restaurant', title: t('sidebar.restaurants'), items: filteredProperties.value.filter((item) => item.business_type === 'restaurant') },
  { key: 'other', title: t('sidebar.businessType.other'), items: filteredProperties.value.filter((item) => !['hotel', 'restaurant'].includes(item.business_type)) },
].filter((group) => group.items.length > 0));
const images = [resortImage, boutiqueImage, villasImage];

function imageFor(property: PropertyRow, index: number): string {
  return property.images[0] || (property.business_type === 'hotel' ? images[index % images.length] : '');
}

// 与 StatsController::publicationStatus 一致，已发布的旧版本在修订审核期间仍有效。
function publicationStatus(property: PropertyRow) {
  if ([2, 3].includes(property.kyc_status)) return 'review';
  if (property.kyc_status === 0) return 'draft';
  if (property.kyc_status !== 1) return 'unpublished';
  if (property.publish_status === 1) return 'published';
  if (property.content_approved_version > 0 || property.business_type !== 'hotel') return 'unpublished';
  if ((property.latest_content_review_status ?? property.content_status) === 1) return 'review';
  return property.content_status === 3 ? 'unpublished' : 'draft';
}

function publicationDetail(property: PropertyRow): string {
  if (property.business_type !== 'hotel' || property.kyc_status !== 1) return t(`properties.kycStatus.${property.kyc_status}`);
  if (property.content_approved_version <= 0) {
    if (property.latest_content_review_status === 1) return t('properties.publication.profileReviewPending');
    if (property.latest_content_review_status === 3) return t('properties.publication.profileRejected');
    return t('properties.publication.profileIncomplete');
  }
  if (property.publish_status !== 1) return t('properties.publication.unpublished');
  if (property.status !== 1 || property.operating_status !== 1 || property.live_room_count <= 0) return t('properties.publication.offline');
  if (property.display_enabled !== 1) return t('properties.publication.platformHidden');
  return t('properties.publication.live');
}

function propertyActionLabel(property: PropertyRow): string {
  if (property.business_type !== 'hotel' || property.kyc_status !== 1 || property.content_approved_version > 0) {
    return t('properties.manage');
  }
  if (property.latest_content_review_status === 1) return t('properties.actions.reviewProgress');
  if (property.latest_content_review_status === 3) return t('properties.actions.resubmitProfile');
  return t('properties.actions.completeProfile');
}

function openProperty(property: PropertyRow, path: string): void {
  if (property.business_type === 'hotel' && property.kyc_status !== 1) {
    void router.push({ path: '/properties/new', query: { propertyId: property.id } });
    return;
  }
  void router.push({ path, query: { propertyId: property.id } });
}

function addProperty(): void {
  void router.push('/properties/new');
}

async function load(): Promise<void> {
  loading.value = true;
  try {
    const firstPage = await apiPropertyList({ page: 1, pageSize: 200 });
    const list = [...firstPage.list];
    // 搜索覆盖全部授权物业,避免只搜索前 200 条。
    for (let page = 2; page <= Math.ceil(firstPage.total / firstPage.pageSize); page++) {
      list.push(...(await apiPropertyList({ page, pageSize: firstPage.pageSize })).list);
    }
    properties.value = list;
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <main class="properties-page">
    <div class="page-heading">
      <div>
        <h1>{{ t('sidebar.allProperties') }}</h1>
        <p>{{ t('properties.subtitle') }}</p>
      </div>
      <div v-if="canViewTutorials || canAdd" class="page-actions">
        <RouterLink v-if="canViewTutorials" to="/support/guides" class="tutorial-link">
          <PromoIcon name="play" :size="14" />
          {{ t('properties.tutorialVideos') }}
        </RouterLink>
        <button v-if="canAdd" class="add-button" type="button" @click="addProperty">
          <PlusOutlined /> {{ t('sidebar.addProperty') }}
        </button>
      </div>
    </div>

    <div class="summary-grid">
      <div v-for="card in summary" :key="card.label" class="summary-card">
        <div class="summary-top">
          <span>{{ card.label }}</span>
          <span :class="['summary-icon', card.tone]"><PromoIcon :name="card.icon" :size="14" /></span>
        </div>
        <strong>{{ card.value }}</strong>
        <small>{{ card.sub }}</small>
      </div>
    </div>

    <div v-if="loading" class="empty-state">{{ t('common.loading') }}</div>
    <template v-else-if="groups.length">
      <section v-for="group in groups" :key="group.key" class="property-section">
        <div class="section-heading"><h2>{{ group.title }} ({{ group.items.length }})</h2><span /></div>
        <div class="property-grid">
          <article v-for="(property, index) in group.items" :key="property.id" class="property-card">
            <div :class="['property-image', { placeholder: !imageFor(property, index) }]">
              <img v-if="imageFor(property, index)" :src="imageFor(property, index)" alt="" />
              <CoffeeOutlined v-else />
              <span class="type-tag">{{ t('sidebar.businessType.' + property.business_type) }}</span>
            </div>
            <div class="property-details">
              <div class="property-title">
                <h3 :title="property.store_name">{{ property.store_name }}</h3>
                <span :class="['status-tag', publicationStatus(property)]" :title="publicationDetail(property)">
                  {{ t(`dashboard.propertyStatus.${publicationStatus(property)}`) }}
                </span>
              </div>
              <p class="property-location">
                <EnvironmentOutlined />
                <span class="address" :title="property.address || property.merchant_name">{{ property.address || property.merchant_name }}</span>
                <span v-if="property.business_type === 'hotel'">· {{ t('properties.roomTypeCount', property.live_room_count) }}</span>
              </p>
              <div class="property-actions">
                <button class="manage-button" type="button" @click="openProperty(property, property.business_type === 'hotel' ? `/properties/${property.id}/profile` : '/store')">{{ propertyActionLabel(property) }}</button>
                <button v-if="property.business_type === 'hotel' && property.kyc_status === 0" class="continue-button" type="button" @click="openProperty(property, '/properties/new')">{{ t('properties.continueEdit') }}</button>
                <button v-else class="dashboard-button" type="button" :disabled="property.kyc_status !== 1" @click="openProperty(property, '/dashboard')">{{ t('dashboard.title') }}</button>
              </div>
            </div>
          </article>
          <button v-if="canAdd && group.key === 'hotel'" class="add-card" type="button" @click="addProperty">
            <span><PlusOutlined /></span>
            {{ t('sidebar.addProperty') }}
          </button>
        </div>
      </section>
    </template>
    <div v-else class="empty-state" role="status">{{ t(searchKeyword ? 'properties.noSearchResults' : canAdd ? 'properties.empty' : 'sidebar.noBusinesses') }}</div>
  </main>
</template>

<style scoped lang="less">
.properties-page { min-height: calc(100vh - 56px); padding: 24px 28px 56px; background: #f7f8fa; color: #1b1d30; }
.page-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.page-heading h1 { margin: 0; font-size: 20px; line-height: 30px; font-weight: 700; }
.page-heading p { margin: 0; color: #7b7d89; font-size: 14px; line-height: 22px; }
.page-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 16px; }
.tutorial-link,
.add-button { min-height: 44px; }
.tutorial-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 15px;
  border: 1px solid var(--mtrip-border);
  border-radius: var(--mtrip-radius-control);
  background: #fff;
  color: inherit;
  font: 600 14px/21px Inter, system-ui, 'PingFang SC', sans-serif;
  text-decoration: none;
  white-space: nowrap;

  &:hover { background: #ebf0ff; color: inherit; }
}
.add-button { display: inline-flex; align-items: center; gap: 8px; padding: 0 16px; border: 0; border-radius: 8px; background: #4169ed; color: #fff; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
.add-button:hover, .dashboard-button:hover { background: #335ad9; }
.summary-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin-top: 36px; }
.summary-card { display: flex; flex-direction: column; min-height: 138px; padding: 16px; border: 1px solid #e2e8f0; border-radius: 12px; background: #fff; }
.summary-top { display: flex; align-items: center; justify-content: space-between; color: #7b7d89; font-size: 12px; }
.summary-icon { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 8px; font-size: 14px; }
.summary-icon.blue { color: #4169ed; background: #ebf0ff; }
.summary-icon.orange { color: #e17100; background: #fff2e7; }
.summary-icon.green { color: #00a63e; background: #eaf8ef; }
.summary-card strong { margin-top: 18px; font-size: 24px; line-height: 32px; }
.summary-card small { color: #7b7d89; font-size: 12px; }
.property-section { margin-top: 36px; }
.section-heading { display: flex; align-items: center; gap: 8px; margin-bottom: 16px; }
.section-heading h2 { flex-shrink: 0; margin: 0; font-size: 14px; line-height: 21px; font-weight: 700; text-transform: uppercase; }
.section-heading span { width: 100%; border-top: 1px solid #e2e8f0; }
.property-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px 24px; }
.property-card { min-width: 0; overflow: hidden; border: 1px solid #e2e8f0; border-radius: 12px; background: #fff; }
.property-image { position: relative; height: 140px; background: #ebf0ff; }
.property-image img { width: 100%; height: 100%; object-fit: cover; }
.property-image.placeholder { display: flex; align-items: center; justify-content: center; color: #e17100; font-size: 38px; background: linear-gradient(135deg, #fff5e9, #ebf0ff); }
.type-tag { position: absolute; top: 0; right: 0; max-width: 55%; padding: 4px 12px; overflow: hidden; border-radius: 0 0 0 6px; background: #fff; color: #7b7d89; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.property-details { padding: 20px; }
.property-title { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 24px; }
.property-title h3 { min-width: 0; margin: 0; overflow: hidden; font-size: 16px; line-height: 24px; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
.status-tag { flex-shrink: 0; padding: 2px 8px; border-radius: 30px; background: #eaf8ef; color: #00a63e; font-size: 12px; font-weight: 600; }
.status-tag.review { background: #ffedd5; color: #c2410c; }
.status-tag.draft { background: #f1f2f4; color: #686974; }
.status-tag.unpublished { background: #fef3c7; color: #b45309; }
.property-location { display: flex; align-items: center; gap: 4px; margin: 4px 0 16px; overflow: hidden; color: #7b7d89; font-size: 12px; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; }
.property-location .address { overflow: hidden; text-overflow: ellipsis; }
.property-location :deep(svg) { width: 10px; height: 10px; }
.property-actions { display: flex; gap: 8px; }
.property-actions button { flex: 1; min-height: 34px; border-radius: 6px; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
.manage-button { border: 1px solid #e2e8f0; background: #fff; color: #1b1d30; }
.manage-button:hover { background: #dce5ff; }
.dashboard-button { border: 1px solid #4169ed; background: #4169ed; color: #fff; }
.dashboard-button:disabled { background: #dbe2fd; border-color: #dbe2fd; cursor: not-allowed; }
.continue-button { border: 0; background: #8c8d97; color: #fff; }
.add-card { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; min-height: 265px; border: 1px dashed #d8e1f3; border-radius: 12px; background: #fff; color: #687084; font: inherit; font-size: 13px; cursor: pointer; }
.add-card span { display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; border-radius: 50%; border: 1px solid #e2e8f0; background: #fff; color: #687084; font-size: 20px; }
.add-card:hover { border-color: #4169ed; color: #4169ed; }
.empty-state { margin-top: 28px; padding: 64px 24px; border: 1px dashed #d8e1f3; border-radius: 12px; background: #fff; color: #7b7d89; text-align: center; }
@media (max-width: 1200px) { .property-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 900px) { .properties-page { padding: 16px; } .summary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 960px) { .page-heading { flex-direction: column; } }
@media (max-width: 820px) { .property-grid { grid-template-columns: 1fr; } }
@media (max-width: 480px) {
  .summary-grid, .page-actions { gap: 8px; }
  .summary-card { padding: 12px; }
  .tutorial-link, .add-button { padding: 0 10px; font-size: 12px; }
}
</style>

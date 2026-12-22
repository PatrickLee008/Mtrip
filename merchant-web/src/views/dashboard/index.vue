<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { CalculatorOutlined, ClockCircleOutlined, ExportOutlined, HomeOutlined, BankOutlined } from '@ant-design/icons-vue';
import PageContainer from '@/components/PageContainer.vue';
import EChartCard from '@/components/EChartCard.vue';
import { apiDashboardStats } from '@/api/stats';
import { useUserStore } from '@/stores/user';
import { formatAmount } from '@/utils/format';
import { formatPercent, normalizeStats } from '@/views/earnings/helpers';
import EaIcon from '@/views/earnings/components/EaIcon.vue';
import SettlementsTable from '@/views/earnings/components/SettlementsTable.vue';
import PromoIcon from '@/views/promotions/components/PromoIcon.vue';
import { trendOption } from './trends';
import { dashboardTimestamp, propertyPageSize, propertyRows } from './overview';

const { t, locale } = useI18n();
const user = useUserStore();
const route = useRoute();
const router = useRouter();
const stats = ref(normalizeStats(null));
const loading = ref(false);
const failed = ref(false);
const hotels = computed(() => user.properties.filter(item => item.business_type === 'hotel'));
const canViewTutorials = computed(() => !user.profile?.impersonation && user.hasPerm('mch:support:guides'));
const currency = computed(() => stats.value.currency || '');
const propertyPage = ref(1);
const visibleProperties = computed(() => propertyRows(stats.value.propertyPerformance, propertyPage.value));
const showPropertyTotal = (total: number) => t('common.totalItems', { n: total });
const lastSync = computed(() => dashboardTimestamp(stats.value));
const today = computed(() => {
  if (!stats.value.endDate) return '';
  const date = new Date(stats.value.endDate + 'T00:00:00Z');
  return date.toLocaleDateString(locale.value === 'en-US' ? 'en-GB' : locale.value, {
    timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  }).replace(',', '');
});

let requestId = 0;
let midnightTimer: ReturnType<typeof setTimeout> | undefined;
onUnmounted(() => {
  ++requestId;
  clearTimeout(midnightTimer);
});

async function load() {
  const current = ++requestId;
  clearTimeout(midnightTimer);
  propertyPage.value = 1;
  loading.value = true;
  failed.value = false;
  stats.value = normalizeStats(null);
  try {
    const result = await apiDashboardStats({ period: 'siteWeek' });
    if (current !== requestId) return;
    stats.value = normalizeStats(result);
    // 跨站点午夜时一起刷新日期和数据，避免挂着的页面继续显示昨天的经营情况。
    if (result.refreshAfterSeconds && result.refreshAfterSeconds > 0) {
      midnightTimer = setTimeout(load, result.refreshAfterSeconds * 1000);
    }
  } catch {
    if (current === requestId) failed.value = true;
  } finally {
    if (current === requestId) loading.value = false;
  }
}

// 列表深链、侧栏和页内筛选共用物业上下文。切换后刷新页面不能再选回旧物业。
watch(() => user.selectedPropertyId, id => {
  if (route.path !== '/dashboard') return;
  if (route.query.propertyId && Number(route.query.propertyId) !== id) {
    void router.replace({ query: { ...route.query, propertyId: id ?? undefined } });
  }
  void load();
}, { immediate: true });

function selectHotel(event: Event) {
  user.selectProperty(Number((event.target as HTMLSelectElement).value) || null);
}

function money(value: number, code = currency.value) {
  return `${code} ${formatAmount(value, Number.isInteger(value) ? 0 : 2)}`.trim();
}
function percent(value?: number | null) {
  return formatPercent(value, Number.isInteger(value) ? 0 : 1);
}

const cards = computed(() => {
  const kpi = stats.value.kpi;
  const pending = kpi.pendingBookingCount ?? kpi.pendingConfirmationCount;
  return [
    { key: 'totalRooms', value: kpi.totalRooms ?? '—', icon: HomeOutlined, path: '/properties' },
    { key: 'todayCheckIns', value: t('dashboard.guests', { count: kpi.todayArrivalGuestCount }), icon: EaIcon, glyph: 'log-in', path: '/order' },
    { key: 'availability', value: kpi.availableRooms == null ? '—' : t('dashboard.rooms', { count: kpi.availableRooms }), icon: PromoIcon, glyph: 'check-circle', tone: 'green', path: user.selectedPropertyId ? '/availability' : '/properties' },
    { key: 'occupancyRate', value: percent(kpi.occupancyToday), icon: EaIcon, glyph: 'percent', path: '/earnings' },
    { key: 'revenueToday', value: money(kpi.revenueToday), icon: PromoIcon, glyph: 'banknote', tone: 'green', path: '/earnings' },
    { key: 'pendingBookings', value: t('dashboard.actions', { count: pending }), icon: ClockCircleOutlined, tone: 'orange', path: '/order' },
    { key: 'pendingPayments', value: money(kpi.pendingSettleAmount, stats.value.settlementCurrency), icon: CalculatorOutlined, path: '/earnings' },
  ];
});

const charts = computed(() => {
  const { trend, occupancyTrend } = stats.value;
  const weekday = new Intl.DateTimeFormat(locale.value, { weekday: 'short' });
  return (['revenue', 'occupancy', 'bookings'] as const).map(kind => {
    const title = t(`dashboard.charts.${kind}`);
    const dates = (kind === 'occupancy' ? occupancyTrend : trend).map(item => weekday.format(new Date(item.date + 'T00:00:00')));
    const values = kind === 'occupancy' ? occupancyTrend.map(item => item.occupancyRate)
      : trend.map(item => kind === 'revenue' ? item.salesAmount : item.createdBookingCount ?? item.bookingCount);
    return { title, kind, option: trendOption(kind, title, dates, values, t('dashboard.noData')) };
  });
});
</script>

<template>
  <PageContainer class="dashboard">
    <header class="dash-head">
      <div>
        <h1>{{ t('dashboard.title') }}</h1>
        <p><template v-if="today">{{ today }} · </template>{{ t('dashboard.subtitle') }}</p>
      </div>
      <RouterLink v-if="canViewTutorials" to="/support/guides" class="tutorial">
        <PromoIcon name="play" :size="14" />{{ t('properties.tutorialVideos') }}
      </RouterLink>
    </header>

    <div class="filters">
      <label for="dashboard-hotel">{{ t('dashboard.filter') }}</label>
      <div class="hotel-select">
        <BankOutlined class="hotel-icon" />
        <select id="dashboard-hotel" :value="user.selectedPropertyId ?? 0" @change="selectHotel">
          <option :value="0">{{ t('sidebar.allProperties') }}</option>
          <option v-for="hotel in hotels" :key="hotel.id" :value="hotel.id">{{ hotel.business_name }}</option>
        </select>
        <EaIcon name="chevron-down" :size="14" />
      </div>
      <span v-if="lastSync">{{ t('dashboard.lastSync', { time: lastSync }) }}</span>
      <span v-if="stats.kpi.syncErrorCount" class="sync-error">
        <EaIcon name="alert-triangle" :size="14" />{{ t('dashboard.syncErrors', { count: stats.kpi.syncErrorCount }) }}
      </span>
      <span v-else-if="stats.alerts.some(item => item.type === 'sync')">{{ t('dashboard.syncPending') }}</span>
    </div>

    <a-result v-if="failed" status="warning" :title="t('dashboard.failed')">
      <template #extra><a-button @click="load">{{ t('dashboard.retry') }}</a-button></template>
    </a-result>
    <a-spin v-else :spinning="loading">
      <div class="overview">
        <RouterLink v-for="item in cards" :key="item.key" :to="item.path" class="kpi-card">
          <div class="kpi-top">
            {{ t(`dashboard.kpi.${item.key}`) }}
            <span class="kpi-icon" :class="item.tone">
              <component :is="item.icon" :name="item.glyph" :size="16" />
            </span>
          </div>
          <strong>{{ loading ? '—' : item.value }}</strong>
          <p>{{ t(`dashboard.hints.${item.key}`) }}</p>
        </RouterLink>
        <EChartCard v-for="chart in charts" :key="chart.kind" :title="chart.title"
          :subtitle="t('dashboard.charts.last7Days')" :option="chart.option" :height="106" />
      </div>

      <section class="panel">
        <header>
          <h2>{{ t('dashboard.property.title') }}</h2>
          <RouterLink to="/properties"><ExportOutlined />{{ t('dashboard.viewAllProperties') }}</RouterLink>
        </header>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{{ t('dashboard.property.name') }}</th>
                <th>{{ t('dashboard.property.todayBookings') }}</th>
                <th>{{ t('dashboard.property.occupancy') }}</th>
                <th>{{ t('dashboard.property.revenueToday') }}</th>
                <th>{{ t('common.status') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="hotel in visibleProperties" :key="hotel.propertyId">
                <td><div class="hotel"><BankOutlined class="hotel-icon" />{{ hotel.propertyName }}</div></td>
                <td>{{ hotel.todayBookings }}</td>
                <td>
                  <div class="rate">
                    <progress :value="hotel.occupancyRate ?? 0" max="100" :aria-label="t('dashboard.property.occupancy')" />
                    {{ percent(hotel.occupancyRate) }}
                  </div>
                </td>
                <td>{{ money(hotel.revenueToday, hotel.currency) }}</td>
                <td>
                  <span v-if="hotel.publicationStatus" class="publication" :class="hotel.publicationStatus">
                    {{ t(`dashboard.propertyStatus.${hotel.publicationStatus}`) }}
                  </span>
                  <template v-else>—</template>
                </td>
              </tr>
              <tr v-if="!stats.propertyPerformance.length"><td colspan="5" class="empty">{{ t('dashboard.noData') }}</td></tr>
            </tbody>
          </table>
        </div>
        <a-pagination v-if="stats.propertyPerformance.length > propertyPageSize"
          v-model:current="propertyPage" size="small" :page-size="propertyPageSize"
          :total="stats.propertyPerformance.length" :show-size-changer="false" show-less-items
          :show-total="showPropertyTotal" />
      </section>

      <SettlementsTable class="panel operations" :rows="stats.todayOperations" :currency="currency">
        <template #header>
          <header>
            <div>
              <h2>{{ t('dashboard.operations.title') }}</h2>
              <p>{{ t('dashboard.operations.subtitle', { scope: user.selectedProperty?.business_name || t('dashboard.operations.all') }) }}<template v-if="today"> — {{ today }}</template></p>
            </div>
            <RouterLink to="/order"><ExportOutlined />{{ t('dashboard.viewAllBookings') }}</RouterLink>
          </header>
        </template>
        <template #reference="{ id, label }">
          <RouterLink v-if="user.hasPerm('mch:order:detail')" :to="{ path: '/order', query: { notificationTarget: id } }">{{ label }}</RouterLink>
          <template v-else>{{ label }}</template>
        </template>
      </SettlementsTable>
    </a-spin>
  </PageContainer>
</template>

<style scoped lang="less" src="./dashboard.less"></style>

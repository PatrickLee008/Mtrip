<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { DownloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
import PageContainer from '@/components/PageContainer.vue';
import SiteTreeSelect from '@/components/SiteTreeSelect.vue';
import { apiCampaignAnalytics, type CampaignAnalytics } from '@/api/cops';
import { useUserStore } from '@/stores/user';

const { t } = useI18n();
const user = useUserStore();
const filters = reactive({ siteId: 0, campaignId: undefined as number | undefined, startDate: '', endDate: '' });
const compare = reactive({ campaignId: undefined as number | undefined, startDate: '', endDate: '' });
const comparing = ref(false);
const loading = ref(false);
const first = ref<CampaignAnalytics>();
const second = ref<CampaignAnalytics>();
const fields = ['impressions', 'clicks', 'ctr'] as const;
const totals = [...fields, 'claims', 'bookings', 'completedBookings'] as const;
const result = computed(() => [
  ...(first.value ? [{ label: 'A', data: first.value }] : []),
  ...(second.value ? [{ label: 'B', data: second.value }] : []),
]);
const rows = computed(() => result.value.flatMap(({ label, data }) => data.sources.map((source) => ({ ...source, comparison: label }))));
function rowKey(row: (typeof rows.value)[number]): string {
  return row.comparison + '-' + row.campaign_id + '-' + row.source;
}
const columns = computed(() => [
  ...(second.value ? [{ title: t('marketing.campaignAnalytics.period'), dataIndex: 'comparison' }] : []),
  { title: t('marketing.campaignHistory.name'), dataIndex: 'title' },
  { title: t('marketing.campaignAnalytics.source'), dataIndex: 'source' },
  ...fields.map((field) => ({ title: t('marketing.campaignAnalytics.' + field), dataIndex: field })),
]);
function params(value: typeof compare): Record<string, unknown> {
  return { siteId: filters.siteId, campaignId: value.campaignId, startDate: value.startDate || undefined, endDate: value.endDate || undefined };
}
async function load(): Promise<void> {
  if (loading.value) return;
  loading.value = true;
  try {
    const primary = apiCampaignAnalytics(params(filters));
    const comparison = comparing.value ? apiCampaignAnalytics(params(compare)) : Promise.resolve(undefined);
    [first.value, second.value] = await Promise.all([primary, comparison]);
  } finally {
    loading.value = false;
  }
}
function csvField(value: string | number | null): string {
  const valueText = String(value ?? '');
  const escaped = /^[=+\-@\t\r\n]/.test(valueText) && typeof value === 'string' ? "'" + valueText : valueText;
  return '"' + escaped.replace(/"/g, '""') + '"';
}
function download(): void {
  const header = ['Period', 'Start (UTC)', 'End (UTC)', 'Campaign ID', 'Campaign', 'Source', 'Impressions', 'Clicks', 'CTR (%)',
    'Attributed claims', 'Bookings created', 'Completed bookings'];
  const values = result.value.flatMap(({ label, data }) => [
    [label, data.startDate, data.endDate, '', '', 'Total', data.impressions, data.clicks, data.ctr, data.claims, data.bookings, data.completedBookings],
    ...data.sources.map((row) => [label, data.startDate, data.endDate, row.campaign_id, row.title, row.source, row.impressions, row.clicks, row.ctr, '', '', '']),
  ]);
  const csv = [header, ...values].map((row) => row.map(csvField).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'campaign-analytics.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
onMounted(() => void load());
</script>

<template>
  <PageContainer>
    <div class="analytics-heading">
      <h1>{{ t('menu.marketingAnalytics') }}</h1>
      <a-button :disabled="!first || loading" @click="download"><template #icon><DownloadOutlined /></template>{{ t('marketing.campaignAnalytics.export') }}</a-button>
    </div>
    <a-card class="analytics-section">
      <a-form layout="inline" @submit.prevent="load">
        <a-form-item v-if="user.isSuper" :label="t('common.site')"><SiteTreeSelect v-model:value="filters.siteId" allow-all style="width: 160px" /></a-form-item>
        <a-form-item :label="t('marketing.campaignAnalytics.campaignId')"><a-input-number v-model:value="filters.campaignId" :min="1" :precision="0" /></a-form-item>
        <a-form-item :label="t('marketing.campaignAnalytics.from')"><a-date-picker v-model:value="filters.startDate" value-format="YYYY-MM-DD" /></a-form-item>
        <a-form-item :label="t('marketing.campaignAnalytics.to')"><a-date-picker v-model:value="filters.endDate" value-format="YYYY-MM-DD" /></a-form-item>
        <a-form-item>
          <a-space>
            <a-button type="primary" :loading="loading" html-type="submit"><template #icon><SearchOutlined /></template>{{ t('common.search') }}</a-button>
            <a-checkbox v-model:checked="comparing">{{ t('marketing.campaignAnalytics.compare') }}</a-checkbox>
          </a-space>
        </a-form-item>
      </a-form>
      <a-form v-if="comparing" class="analytics-compare" layout="inline" @submit.prevent="load">
        <a-form-item :label="t('marketing.campaignAnalytics.campaignId')"><a-input-number v-model:value="compare.campaignId" :min="1" :precision="0" /></a-form-item>
        <a-form-item :label="t('marketing.campaignAnalytics.from')"><a-date-picker v-model:value="compare.startDate" value-format="YYYY-MM-DD" /></a-form-item>
        <a-form-item :label="t('marketing.campaignAnalytics.to')"><a-date-picker v-model:value="compare.endDate" value-format="YYYY-MM-DD" /></a-form-item>
      </a-form>
    </a-card>
    <a-row :gutter="[16, 16]" class="analytics-section">
      <a-col v-for="item in result" :key="item.label" :xs="24" :lg="result.length === 1 ? 24 : 12">
        <a-card size="small" :title="(second ? item.label + ' · ' : '') + item.data.startDate + ' → ' + item.data.endDate">
          <a-row :gutter="[12, 12]">
            <a-col v-for="key in totals" :key="key" :xs="12" :sm="8">
              <a-statistic :title="t('marketing.campaignAnalytics.' + key)" :value="item.data[key] ?? '—'"
                           :suffix="key === 'ctr' && item.data.ctr !== null ? '%' : undefined" />
            </a-col>
          </a-row>
        </a-card>
      </a-col>
    </a-row>
    <a-card :title="t('marketing.campaignAnalytics.breakdown')">
      <a-table size="middle" :data-source="rows" :columns="columns" :loading="loading"
               :row-key="rowKey">
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'ctr'">{{ record.ctr === null ? '—' : record.ctr + '%' }}</template>
        </template>
      </a-table>
    </a-card>
  </PageContainer>
</template>

<style scoped>
.analytics-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}
.analytics-heading h1 {
  margin: 0;
  font-size: 22px;
  font-weight: 650;
}
.analytics-section { margin-bottom: 16px; }
.analytics-compare { margin-top: 16px; }
</style>

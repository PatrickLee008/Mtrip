<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { message } from 'ant-design-vue';
import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
import PageContainer from '@/components/PageContainer.vue';
import SiteTreeSelect from '@/components/SiteTreeSelect.vue';
import CampaignFundingPanel from './CampaignFundingPanel.vue';
import FundingRequestModal from './FundingRequestModal.vue';
import { useTable, type TableRow } from '@/composables/useTable';
import { useUserStore } from '@/stores/user';
import { apiMerchantList } from '@/api/merchant';
import { apiCampaignDelete, apiCampaignHistory, apiCampaignList, apiCampaignOverview, apiCampaignSave, apiCampaignToggle, apiCampaignWithdrawals, apiCampaignWithdrawalDecision, type CampaignOverview } from '@/api/cops';

const { t, locale } = useI18n();
const activeTab = ref('campaigns');
const fundingRow = ref<TableRow | null>(null);
const withdrawals = useTable(apiCampaignWithdrawals, { siteId: 0 });
const history = useTable(apiCampaignHistory, { id: 0 });
const historyOpen = ref(false);
const historyColumns = computed(() => [
  { title: t('marketing.campaignHistory.time'), dataIndex: 'created_at' },
  { title: t('marketing.campaignHistory.operator'), dataIndex: 'admin_id' },
  { title: t('common.action'), key: 'action' },
  { title: t('marketing.campaignHistory.changes'), key: 'changes' },
]);
function openHistory(row: TableRow): void {
  history.query.id = row.id;
  historyOpen.value = true;
  history.search();
}

function historyChanges(row: TableRow): string {
  const before = row.previous_rules ?? {};
  const after = row.rules ?? {};
  const labels: Record<string, string> = {
    title: t('marketing.campaignHistory.name'),
    terms: t('marketing.campaignHistory.terms'),
    requirements: t('marketing.campaignHistory.requirements'),
    funding_source: t('marketing.campaignHistory.funding'),
    funding_rules: t('marketing.campaignHistory.fundingRules'),
    invite_mode: t('marketing.campaignHistory.enrollment'),
  };
  return Object.keys(after)
    .filter((key) => !['id', 'site_id', 'created_at', 'updated_at'].includes(key) && before[key] !== after[key])
    .map((key) => `${labels[key] ?? key}  ${before[key] ?? '—'} → ${after[key] ?? '—'}`).join('\n');
}
const review = ref<TableRow | null>(null);
const reviewAction = ref('approve');
const reviewReason = ref('');
const reviewSaving = ref(false);
const withdrawalDetail = ref<TableRow | null>(null);
const withdrawalColumns = computed(() => [
  { title: t('marketing.campaignWithdrawal.campaign'), dataIndex: 'campaign_title' },
  { title: t('marketing.campaignWithdrawal.merchant'), dataIndex: 'merchant_name' },
  { title: t('marketing.campaignHistory.funding'), key: 'funding' },
  { title: t('marketing.campaignWithdrawal.reason'), dataIndex: 'reason' },
  { title: t('marketing.campaignWithdrawal.requestedAt'), dataIndex: 'created_at' },
  { title: t('marketing.campaignWithdrawal.status'), key: 'state' },
  { title: t('marketing.campaignWithdrawal.decision'), dataIndex: 'decision_reason' },
  { title: t('common.action'), key: 'actions' },
]);
function openReview(row: TableRow, action: string): void { review.value = row; reviewAction.value = action; reviewReason.value = ''; }
async function submitReview(): Promise<void> {
  if (!review.value || reviewSaving.value) return;
  reviewSaving.value = true;
  try {
    await apiCampaignWithdrawalDecision({ id: review.value.id, action: reviewAction.value, reason: reviewReason.value.trim() });
    review.value = null;
    await refreshWithdrawals();
    message.success(t('common.opSuccess'));
  } finally { reviewSaving.value = false; }
}

/** 促销中心活动:内嵌落地页 + 关联可领券(PRD 模块6.1) */
const userStore = useUserStore();
const isSuper = userStore.profile?.isSuper === true;

const { loading, list, query, load, search, reset, pagination } = useTable(apiCampaignList, {
  title: '',
  status: undefined,
  campaignType: undefined,
  siteId: 0,
});
const overview = ref<CampaignOverview>();
let overviewRequest = 0;
async function refreshOverview(): Promise<void> {
  const request = ++overviewRequest;
  const result = await apiCampaignOverview(query.siteId);
  if (request === overviewRequest) overview.value = result;
}
async function refreshWithdrawals(): Promise<void> {
  await Promise.all([withdrawals.load(), refreshOverview()]);
}
const overviewCards = computed(() => {
  const { activeCampaigns, claims, budget } = overview.value ?? {};
  const format = new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 });
  return [
    { title: t('marketing.campaignFunding.total'), value: budget?.total },
    { title: t('marketing.campaignFunding.reserved'), value: budget?.reserved },
    { title: t('marketing.campaignFunding.available'), value: budget?.available },
    { title: t('marketing.campaignHistory.activeCount'), value: activeCampaigns },
    { title: t('marketing.campaignHistory.claimCount'), value: claims },
  ].map(({ title, value }) => ({ title, value: value == null ? '—' : format.format(value) }));
});
watch(() => query.siteId, (siteId) => {
  overview.value = undefined;
  withdrawals.query.siteId = siteId;
  withdrawals.search();
  void refreshOverview();
}, { immediate: true });
watch(activeTab, (tab) => {
  if (tab !== 'funding') void refreshOverview();
});

const STATUS: Record<number, { text: string; color: string }> = {
  0: { text: '草稿', color: 'default' },
  1: { text: '上架', color: 'success' },
  2: { text: '下架', color: 'warning' },
};

/** 活动类型(App 促销中心按它分页签,PRD 6.1 季节 / 每周 / 每月 / 节日特别活动) */
const CAMPAIGN_TYPES: Record<number, string> = {
  0: '常规',
  1: '季节活动',
  2: '每周活动',
  3: '每月活动',
  4: '节日/特别活动',
};

const columns = [
  { title: 'ID', dataIndex: 'id', width: 70 },
  { title: '标题', dataIndex: 'title', ellipsis: true },
  { title: '副标题', dataIndex: 'subtitle', width: 200, ellipsis: true },
  { title: '类型', dataIndex: 'campaign_type', width: 120 },
  { title: '排序', dataIndex: 'sort', width: 70 },
  { title: '状态', dataIndex: 'status', width: 90 },
  { title: '更新时间', dataIndex: 'updated_at', width: 170 },
  { title: '操作', key: 'action_col', width: 350, fixed: 'right' as const },
];

const modalOpen = ref(false);
const submitting = ref(false);
const editingId = ref(0);
const couponIdsText = ref('');
const merchants = ref<{ value: number; label: string }[]>([]);
const merchantsLoading = ref(false);
let merchantLoad = 0;
const initialForm = {
  title: '',
  subtitle: '',
  campaignType: 0,
  banner: '',
  landingUrl: '',
  startTime: '',
  endTime: '',
  sort: 0,
  priority: 0,
  status: 0,
  requirements: '',
  terms: '',
  inviteMode: 2,
  siteId: 0,
  fundingSource: 1,
  fundingRulesText: '',
  goal: '',
  rewardType: 'coupon',
  merchantIds: undefined as number[] | undefined,
};
const form = reactive({ ...initialForm });
let original: Record<string, unknown> = {};

async function searchMerchants(name = ''): Promise<void> {
  const current = ++merchantLoad;
  merchantsLoading.value = true;
  try {
    const result = await apiMerchantList({ merchantName: name, siteId: form.siteId, status: 3, page: 1, pageSize: 20 });
    if (current !== merchantLoad) return;
    const choices = new Map((form.merchantIds ?? []).map((id) => [id, { value: id, label: '#' + id }]));
    for (const row of result.list) choices.set(Number(row.id), { value: Number(row.id), label: row.merchant_name });
    merchants.value = [...choices.values()];
  } finally {
    if (current === merchantLoad) merchantsLoading.value = false;
  }
}
function changeCampaignSite(): void {
  form.merchantIds = undefined;
  merchants.value = [];
  merchantLoad++;
  merchantsLoading.value = false;
}
function openCreate(): void {
  editingId.value = 0;
  Object.assign(form, initialForm);
  form.siteId = query.siteId;
  original = {};
  couponIdsText.value = '';
  changeCampaignSite();
  modalOpen.value = true;
}
function openEdit(row: TableRow): void {
  editingId.value = row.id;
  Object.assign(form, {
    title: row.title,
    subtitle: row.subtitle,
    campaignType: row.campaign_type ?? 0,
    banner: row.banner,
    landingUrl: row.landing_url,
    startTime: row.start_time || '',
    endTime: row.end_time || '',
    sort: row.sort,
    priority: Number(row.priority ?? 0),
    status: row.status,
    requirements: row.requirements ?? '',
    terms: row.terms ?? '',
    inviteMode: Number(row.invite_mode ?? 1),
    siteId: Number(row.site_id),
    fundingSource: Number(row.funding_source ?? 1),
    fundingRulesText: typeof row.funding_rules === 'string' ? row.funding_rules : JSON.stringify(row.funding_rules ?? null),
    goal: row.goal ?? '',
    rewardType: row.reward_type ?? 'coupon',
    merchantIds: Array.isArray(row.merchant_ids) ? row.merchant_ids.map(Number) : undefined,
  });
  merchants.value = (form.merchantIds ?? []).map((id) => ({ value: id, label: '#' + id }));
  couponIdsText.value = Array.isArray(row.coupon_ids) ? row.coupon_ids.join(',') : '';
  original = { ...form, couponIdsText: couponIdsText.value };
  modalOpen.value = true;
}
async function submit(): Promise<void> {
  const couponIds = couponIdsText.value
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  const { fundingRulesText, ...fields } = form;
  const changes: Record<string, unknown> = Object.fromEntries(Object.entries(fields)
    .filter(([key, value]) => !editingId.value || value !== original[key]));
  if (!editingId.value || couponIdsText.value !== original.couponIdsText) changes.couponIds = couponIds;
  if (!editingId.value || fundingRulesText !== original.fundingRulesText) {
    try {
      const rules: unknown = JSON.parse(fundingRulesText.trim() || 'null');
      if (rules !== null && (typeof rules !== 'object' || Array.isArray(rules))) throw new Error();
      changes.fundingRules = rules;
    } catch {
      message.warning(t('marketing.campaignHistory.invalidFundingRules'));
      return;
    }
  }
  submitting.value = true;
  try {
    await apiCampaignSave({ id: editingId.value || undefined, ...changes });
    message.success('已保存');
    modalOpen.value = false;
    void Promise.all([load(), refreshOverview()]);
  } finally {
    submitting.value = false;
  }
}
async function toggle(row: TableRow): Promise<void> {
  await apiCampaignToggle({ id: row.id, status: row.status === 1 ? 2 : 1 });
  message.success('已更新');
  void Promise.all([load(), refreshOverview()]);
}
async function remove(row: TableRow): Promise<void> {
  await apiCampaignDelete({ id: row.id });
  message.success('已删除');
  void Promise.all([load(), refreshOverview()]);
}

onMounted(() => { void load(); });
</script>

<template>
  <PageContainer>
    <h1 class="campaign-heading">{{ t('marketing.campaignHistory.heading') }}</h1>
    <a-tabs v-model:activeKey="activeTab" type="card">
      <a-tab-pane key="campaigns" :tab="t('marketing.campaignHistory.all')" />
      <a-tab-pane key="withdrawals">
        <template #tab>
          <a-space :size="6">
            {{ t('marketing.campaignWithdrawal.title') }}
            <a-badge :count="overview?.pendingWithdrawals ?? 0" />
          </a-space>
        </template>
      </a-tab-pane>
      <a-tab-pane key="funding" :tab="t('marketing.campaignFunding.requests')" />
    </a-tabs>
    <CampaignFundingPanel v-if="activeTab === 'funding'" :initial-site="query.siteId" />
    <div v-show="activeTab === 'campaigns'" class="campaign-overview">
      <a-card v-for="card in overviewCards" :key="card.title" size="small">
        <a-statistic :title="card.title" :value="card.value" />
      </a-card>
    </div>
    <a-card v-show="activeTab === 'campaigns'" :bordered="false" class="mtrip-card-shadow" style="margin-bottom: 16px">
      <a-form layout="inline">
        <a-form-item label="标题">
          <a-input v-model:value="query.title" placeholder="活动标题" allow-clear style="width: 180px" @press-enter="search" />
        </a-form-item>
        <a-form-item label="状态">
          <a-select v-model:value="query.status" placeholder="全部" allow-clear style="width: 120px">
            <a-select-option :value="0">草稿</a-select-option>
            <a-select-option :value="1">上架</a-select-option>
            <a-select-option :value="2">下架</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="类型">
          <a-select v-model:value="query.campaignType" placeholder="全部" allow-clear style="width: 140px">
            <a-select-option v-for="(text, key) in CAMPAIGN_TYPES" :key="key" :value="Number(key)">{{ text }}</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item v-if="isSuper" label="站点">
          <SiteTreeSelect v-model:value="query.siteId" allow-all style="width: 160px" />
        </a-form-item>
        <a-form-item>
          <a-space>
            <a-button type="primary" @click="search"><template #icon><SearchOutlined /></template>查询</a-button>
            <a-button @click="reset"><template #icon><ReloadOutlined /></template>重置</a-button>
          </a-space>
        </a-form-item>
      </a-form>
    </a-card>

    <a-card v-show="activeTab === 'campaigns'" :bordered="false" class="mtrip-card-shadow">
      <template #extra>
        <a-button v-perm="'marketing:campaign:save'" type="primary" @click="openCreate"><template #icon><PlusOutlined /></template>新增活动</a-button>
      </template>
      <a-table :columns="columns" :data-source="list" :loading="loading" :pagination="pagination" row-key="id" size="middle" :scroll="{ x: 1000 }">
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'campaign_type'">{{ CAMPAIGN_TYPES[record.campaign_type] ?? '常规' }}</template>
          <template v-else-if="column.dataIndex === 'status'">
            <a-tag :color="STATUS[record.status]?.color">{{ STATUS[record.status]?.text ?? record.status }}</a-tag>
          </template>
          <template v-else-if="column.key === 'action_col'">
            <a-space>
              <a-button type="link" size="small" @click="openHistory(record)">{{ t('marketing.campaignHistory.history') }}</a-button>
              <a-button v-if="Number(record.status) !== 1 && [1, 4].includes(Number(record.funding_source))"
                        v-perm="'marketing:campaign:save'" type="link" size="small" @click="fundingRow = record">{{ t('marketing.campaignFunding.request') }}</a-button>
              <a-button v-perm="'marketing:campaign:save'" type="link" size="small" @click="openEdit(record)">编辑</a-button>
              <a-button v-perm="'marketing:campaign:save'" type="link" size="small" @click="toggle(record)">{{ record.status === 1 ? '下架' : '上架' }}</a-button>
              <a-popconfirm title="确认删除该活动?" @confirm="remove(record)">
                <a-button v-perm="'marketing:campaign:delete'" type="link" size="small" danger>删除</a-button>
              </a-popconfirm>
            </a-space>
          </template>
        </template>
      </a-table>
    </a-card>

    <a-card v-show="activeTab === 'withdrawals'" :title="t('marketing.campaignWithdrawal.title')">
      <template #extra><a-button @click="refreshWithdrawals">{{ t('common.refresh') }}</a-button></template>
      <a-table :columns="withdrawalColumns" :data-source="withdrawals.list.value" :loading="withdrawals.loading.value" :pagination="withdrawals.pagination.value" row-key="id" :scroll="{ x: 1100 }">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'state'">{{ t(`marketing.campaignWithdrawal.state${record.status}`) }}</template>
          <template v-else-if="column.key === 'funding'">{{ record.participation_snapshot?.funding_source ? t('marketing.campaignHistory.funding' + record.participation_snapshot.funding_source) : '—' }}</template>
          <template v-else-if="column.key === 'actions'">
            <a-button type="link" @click="withdrawalDetail = record">{{ t('marketing.campaignWithdrawal.view') }}</a-button>
            <template v-if="Number(record.status) === 0">
              <a-button v-perm="'marketing:campaign:withdrawal-review'" type="link" @click="openReview(record, 'approve')">{{ t('marketing.campaignWithdrawal.approve') }}</a-button>
              <a-button v-perm="'marketing:campaign:withdrawal-review'" type="link" danger @click="openReview(record, 'reject')">{{ t('marketing.campaignWithdrawal.reject') }}</a-button>
            </template>
          </template>
        </template>
      </a-table>
    </a-card>
    <a-modal :open="review !== null" :title="t(`marketing.campaignWithdrawal.${reviewAction}`)" :confirm-loading="reviewSaving" @cancel="review = null" @ok="submitReview">
      <p>{{ t('marketing.campaignWithdrawal.impact') }}</p>
      <a-textarea v-model:value="reviewReason" :rows="3" :maxlength="500" :placeholder="t('marketing.campaignWithdrawal.optionalReason')" :disabled="reviewSaving" />
    </a-modal>
    <a-drawer :open="withdrawalDetail !== null" :title="t('marketing.campaignWithdrawal.title')" width="576" @close="withdrawalDetail = null">
      <a-descriptions v-if="withdrawalDetail" bordered :column="1">
        <a-descriptions-item :label="t('marketing.campaignWithdrawal.campaign')">{{ withdrawalDetail.campaign_title }}</a-descriptions-item>
        <a-descriptions-item :label="t('marketing.campaignWithdrawal.merchant')">{{ withdrawalDetail.merchant_name }}</a-descriptions-item>
        <a-descriptions-item :label="t('marketing.campaignHistory.terms')">{{ withdrawalDetail.participation_snapshot?.terms ?? '—' }}</a-descriptions-item>
        <a-descriptions-item :label="t('marketing.campaignHistory.requirements')">{{ withdrawalDetail.participation_snapshot?.requirements ?? '—' }}</a-descriptions-item>
        <a-descriptions-item :label="t('marketing.campaignWithdrawal.requestedAt')">{{ withdrawalDetail.created_at }}</a-descriptions-item>
        <a-descriptions-item :label="t('marketing.campaignWithdrawal.reason')">{{ withdrawalDetail.reason }}</a-descriptions-item>
        <a-descriptions-item :label="t('marketing.campaignWithdrawal.status')">{{ t('marketing.campaignWithdrawal.state' + withdrawalDetail.status) }}</a-descriptions-item>
        <a-descriptions-item :label="t('marketing.campaignHistory.operator')">{{ withdrawalDetail.decided_by ?? '—' }}</a-descriptions-item>
        <a-descriptions-item :label="t('marketing.campaignWithdrawal.decidedAt')">{{ withdrawalDetail.decided_at ?? '—' }}</a-descriptions-item>
        <a-descriptions-item :label="t('marketing.campaignWithdrawal.decision')">{{ withdrawalDetail.decision_reason || '—' }}</a-descriptions-item>
      </a-descriptions>
    </a-drawer>
    <a-drawer v-model:open="modalOpen" :title="editingId ? '编辑活动' : '新增活动'" :width="576">
      <a-form layout="vertical">
        <a-form-item v-if="isSuper && !editingId" :label="t('common.site')"><SiteTreeSelect v-model:value="form.siteId" allow-all @change="changeCampaignSite" /></a-form-item>
        <a-form-item label="标题" required><a-input v-model:value="form.title" /></a-form-item>
        <a-form-item label="副标题"><a-input v-model:value="form.subtitle" /></a-form-item>
        <a-form-item :label="t('marketing.campaignHistory.goal')"><a-input v-model:value="form.goal" :maxlength="500" /></a-form-item>
        <a-form-item :label="t('marketing.campaignHistory.rewardType')">
          <a-select v-model:value="form.rewardType">
            <a-select-option v-for="value in ['coupon','voucher','code']" :key="value" :value="value">{{ t('marketing.campaignHistory.reward_' + value) }}</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="活动类型">
          <a-select v-model:value="form.campaignType" style="width: 200px">
            <a-select-option v-for="(text, key) in CAMPAIGN_TYPES" :key="key" :value="Number(key)">{{ text }}</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item v-if="form.inviteMode === 1" :label="t('marketing.campaignHistory.merchantSelection')">
          <a-select v-model:value="form.merchantIds" mode="multiple" show-search :filter-option="false" :options="merchants"
                    :loading="merchantsLoading" @focus="searchMerchants()" @search="searchMerchants" />
        </a-form-item>
        <a-form-item label="头图URL"><a-input v-model:value="form.banner" /></a-form-item>
        <a-form-item label="落地页URL"><a-input v-model:value="form.landingUrl" placeholder="内嵌 Web 促销落地页" /></a-form-item>
        <a-form-item label="关联券ID"><a-input v-model:value="couponIdsText" placeholder="优惠券模板ID,逗号分隔" /></a-form-item>
        <a-form-item :label="t('marketing.campaignHistory.requirements')"><a-textarea v-model:value="form.requirements" :maxlength="1000" :rows="2" /></a-form-item>
        <a-form-item :label="t('marketing.campaignHistory.terms')"><a-textarea v-model:value="form.terms" :maxlength="1000" :rows="2" /></a-form-item>
        <a-form-item :label="t('marketing.campaignHistory.enrollment')">
          <a-select v-model:value="form.inviteMode">
            <a-select-option :value="1">{{ t('marketing.campaignHistory.inviteOnly') }}</a-select-option>
            <a-select-option :value="2">{{ t('marketing.campaignHistory.openEnrollment') }}</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item :label="t('marketing.campaignHistory.funding')">
          <a-select v-model:value="form.fundingSource">
            <a-select-option v-for="value in [1, 2, 3, 4]" :key="value" :value="value">{{ t('marketing.campaignHistory.funding' + value) }}</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item :label="t('marketing.campaignHistory.fundingRules')">
          <a-textarea v-model:value="form.fundingRulesText" :rows="2" :placeholder="'{ &quot;platform&quot;: 40, &quot;merchant&quot;: 60 }'" />
        </a-form-item>
        <a-form-item :label="t('marketing.promotionWorkspace.from')"><a-date-picker v-model:value="form.startTime" show-time value-format="YYYY-MM-DD HH:mm:ss" /></a-form-item>
        <a-form-item :label="t('marketing.promotionWorkspace.to')"><a-date-picker v-model:value="form.endTime" show-time value-format="YYYY-MM-DD HH:mm:ss" /></a-form-item>
        <a-form-item label="排序"><a-input-number v-model:value="form.sort" :min="0" style="width: 120px" /></a-form-item>
        <a-form-item :label="t('marketing.campaignHistory.priority')" :extra="t('marketing.campaignHistory.priorityHint')">
          <a-input-number v-model:value="form.priority" :min="0" :max="2147483647" :precision="0" />
        </a-form-item>
        <a-form-item label="状态">
          <a-radio-group v-model:value="form.status">
            <a-radio :value="0">草稿</a-radio>
            <a-radio :value="1">上架</a-radio>
            <a-radio :value="2">下架</a-radio>
          </a-radio-group>
        </a-form-item>
      </a-form>
      <template #extra>
        <a-button type="primary" :loading="submitting" @click="submit">{{ t('common.save') }}</a-button>
      </template>
    </a-drawer>
    <FundingRequestModal :target="fundingRow ? { type: 'campaign', id: fundingRow.id, title: fundingRow.title } : null" @close="fundingRow = null" />
    <a-drawer v-model:open="historyOpen" :title="t('marketing.campaignHistory.history')" :width="720">
      <a-table :columns="historyColumns" :data-source="history.list.value" :loading="history.loading.value" :pagination="history.pagination.value" row-key="id" size="middle">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'action'">{{ t('marketing.campaignHistory.' + record.action) }}</template>
          <div v-else-if="column.key === 'changes'" class="campaign-history-changes">{{ historyChanges(record) }}</div>
        </template>
      </a-table>
    </a-drawer>
  </PageContainer>
</template>

<style scoped>
.campaign-heading {
  margin: 0 0 16px;
  font-size: 22px;
  font-weight: 650;
}
.campaign-history-changes {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.campaign-overview {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}
</style>

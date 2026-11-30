<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { useI18n } from 'vue-i18n';
import {
  apiCampaignBudget, apiCampaignBudgetSave, apiCampaignFundingDecision, apiCampaignFundingList,
  type CampaignBudget,
} from '@/api/cops';
import { useTable, type TableRow } from '@/composables/useTable';
import { useUserStore } from '@/stores/user';
import SiteTreeSelect from '@/components/SiteTreeSelect.vue';

const props = defineProps<{ initialSite: number }>();
const { t, locale } = useI18n();
const user = useUserStore();
const site = ref(props.initialSite);
const budget = ref<CampaignBudget>();
const requests = useTable(apiCampaignFundingList, { siteId: site.value });
const modal = ref<'budget' | 'approve' | 'reject' | null>(null);
const selected = ref<TableRow>();
const amount = ref<number>();
const reason = ref('');
const saving = ref(false);
const budgetFields = ['total', 'reserved', 'available'] as const;
let budgetLoad = 0;
const columns = computed(() => [
  { title: t('marketing.campaignFunding.target'), key: 'target' },
  { title: t('marketing.campaignFunding.amount'), key: 'amount' },
  { title: t('marketing.campaignFunding.reason'), dataIndex: 'request_reason' },
  { title: t('marketing.campaignWithdrawal.requestedAt'), dataIndex: 'created_at' },
  { title: t('marketing.campaignWithdrawal.status'), key: 'status' },
  { title: t('marketing.campaignFunding.decision'), key: 'decision' },
  { title: t('common.action'), key: 'actions' },
]);
function money(value: number | undefined): string {
  return value === undefined ? '—' : new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }).format(value);
}
async function refreshBudget(): Promise<void> {
  const sequence = ++budgetLoad;
  const result = await apiCampaignBudget(site.value);
  if (sequence === budgetLoad) budget.value = result;
}
watch(site, (value) => {
  budget.value = undefined;
  requests.query.siteId = value;
  requests.search();
  void refreshBudget();
}, { immediate: true });
function openBudget(): void {
  amount.value = budget.value?.total;
  modal.value = 'budget';
}
function openDecision(row: TableRow, action: 'approve' | 'reject'): void {
  selected.value = row;
  reason.value = '';
  modal.value = action;
}
async function submit(): Promise<void> {
  if (!modal.value || saving.value) return;
  if (modal.value === 'budget' && amount.value == null) return;
  saving.value = true;
  try {
    if (modal.value === 'budget' && amount.value != null) {
      budget.value = await apiCampaignBudgetSave(site.value, amount.value);
    } else if (selected.value) {
      await apiCampaignFundingDecision(selected.value.id, modal.value, reason.value.trim());
      void requests.load();
      void refreshBudget();
    }
    modal.value = null;
    message.success(t('common.opSuccess'));
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <a-space class="funding-tools">
    <SiteTreeSelect v-if="user.isSuper" v-model:value="site" allow-all style="width: 200px" :disabled="modal !== null" />
    <a-button v-perm="'marketing:campaign:funding-review'" @click="openBudget">{{ t('marketing.campaignFunding.editBudget') }}</a-button>
  </a-space>
  <a-row :gutter="[12, 12]" class="funding-summary">
    <a-col v-for="key in budgetFields" :key="key" :xs="24" :sm="8">
      <a-card size="small"><a-statistic :title="t('marketing.campaignFunding.' + key)" :value="money(budget?.[key])" /></a-card>
    </a-col>
  </a-row>
  <a-card :title="t('marketing.campaignFunding.requests')">
    <a-table :columns="columns" :data-source="requests.list.value" :loading="requests.loading.value"
             :pagination="requests.pagination.value" row-key="id" size="middle" :scroll="{ x: 1040 }">
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'target'">
          {{ record.target_title ?? '#' + record.target_id }}
          <div>{{ t('marketing.campaignFunding.type_' + record.target_type) }}</div>
        </template>
        <template v-else-if="column.key === 'amount'">{{ money(Number(record.amount_cents) / 100) }}</template>
        <template v-else-if="column.key === 'status'">
          <a-tag :color="['orange', 'green', 'red'][record.status]">{{ t('marketing.campaignWithdrawal.state' + record.status) }}</a-tag>
        </template>
        <template v-else-if="column.key === 'decision' && record.decided_at">
          {{ record.decided_at }} · #{{ record.decided_by }}
          <div>{{ record.decision_reason }}</div>
        </template>
        <template v-else-if="column.key === 'actions' && Number(record.status) === 0">
          <a-button v-perm="'marketing:campaign:funding-review'" type="link" @click="openDecision(record, 'approve')">{{ t('marketing.campaignFunding.approve') }}</a-button>
          <a-button v-perm="'marketing:campaign:funding-review'" type="link" danger @click="openDecision(record, 'reject')">{{ t('marketing.campaignFunding.reject') }}</a-button>
        </template>
      </template>
    </a-table>
  </a-card>
  <a-modal :open="modal !== null" :title="modal && t('marketing.campaignFunding.' + (modal === 'budget' ? 'editBudget' : modal))"
           :confirm-loading="saving" @cancel="modal = null" @ok="submit">
    <a-form layout="vertical">
      <a-form-item v-if="modal === 'budget'" :label="t('marketing.campaignFunding.total')">
        <a-input-number v-model:value="amount" :min="0" :precision="2" style="width: 100%" />
      </a-form-item>
      <template v-else>
        <p v-if="selected">{{ selected.target_title ?? '#' + selected.target_id }} · {{ money(Number(selected.amount_cents) / 100) }}</p>
        <a-form-item :label="t('marketing.campaignFunding.decision')">
          <a-textarea v-model:value="reason" :maxlength="500" :rows="3" />
        </a-form-item>
      </template>
    </a-form>
  </a-modal>
</template>

<style scoped>
.funding-tools,
.funding-summary {
  margin-bottom: 16px;
}
</style>

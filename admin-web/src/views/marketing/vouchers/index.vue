<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { message } from 'ant-design-vue';
import { PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons-vue';
import PageContainer from '@/components/PageContainer.vue';
import StatusTag from '@/components/StatusTag.vue';
import { useTable, type TableRow } from '@/composables/useTable';
import type { StatusItem } from '@/components/StatusTag.vue';
import { apiVouchers, apiVoucherSave, apiVoucherDelete } from '@/api/promotion';
import { apiCouponList } from '@/api/marketing';

/** 代金券(Super Admin Portal 模块 05) */
const { t } = useI18n();

const V_STATUS: Record<number, StatusItem> = {
  1: { text: 'Active', color: 'success' }, 2: { text: 'Paused', color: 'warning' },
  3: { text: 'Expired', color: 'default' }, 4: { text: 'Scheduled', color: 'processing' },
  5: { text: 'Draft', color: 'default' },
};
const TYPES = ['fixed', 'percentage', 'free_night', 'upgrade'];

const { loading, list, query, load, search, reset, pagination } = useTable(apiVouchers, {
  keyword: '', status: undefined,
});

const columns = computed(() => [
  { title: t('common.id'), dataIndex: 'id', width: 70 },
  { title: 'Name', dataIndex: 'name', ellipsis: true },
  { title: 'Type', dataIndex: 'voucher_type', width: 110 },
  { title: 'Value', dataIndex: 'value_display', width: 110 },
  { title: t('marketing.promoCodeBinding.template'), key: 'template', width: 110 },
  { title: 'Qty', dataIndex: 'quantity', width: 90 },
  { title: 'Claimed', dataIndex: 'claimed', width: 90 },
  { title: 'Redeemed', dataIndex: 'redeemed', width: 90 },
  { title: 'Status', dataIndex: 'status', width: 110 },
  { title: t('common.action'), key: 'action_col', width: 130, fixed: 'right' as const },
]);

const modalOpen = ref(false);
const saving = ref(false);
const editingId = ref(0);
const bound = ref(false);
const templates = ref<{ value: number; label: string }[]>([]);
let templateQuery = 0;
const selectedMerchants = ref('');
const selectedLevels = ref('');
const form = reactive({
  name: '', voucherType: 'fixed', value: 0, valueDisplay: '', status: 1,
  startDate: '', endDate: '', quantity: 0, minSpend: 0, perUserLimit: 0, totalRedemptionLimit: 0,
  merchantScope: 'all', couponId: undefined as number | undefined,
});
async function searchTemplates(keyword = ''): Promise<void> {
  const current = ++templateQuery;
  const data = await apiCouponList({ couponName: keyword, status: 0, merchantOwned: 0, page: 1, pageSize: 30 });
  if (current === templateQuery) {
    templates.value = data.list.map((row) => ({ value: Number(row.id), label: `${row.coupon_name} · #${row.id}` }));
  }
}
function ids(value: string): number[] {
  return value.split(',').map((part) => Number(part.trim())).filter((id) => Number.isInteger(id) && id > 0);
}
function openCreate(): void {
  editingId.value = 0;
  bound.value = false;
  selectedMerchants.value = '';
  selectedLevels.value = '';
  Object.assign(form, { name: '', voucherType: 'fixed', value: 0, valueDisplay: '', status: 5, startDate: '', endDate: '', quantity: 0, minSpend: 0, perUserLimit: 0, totalRedemptionLimit: 0, merchantScope: 'all', couponId: undefined });
  modalOpen.value = true;
  void searchTemplates();
}
function openEdit(row: TableRow): void {
  editingId.value = row.id;
  bound.value = Number(row.coupon_id) > 0;
  selectedMerchants.value = (row.merchant_ids ? JSON.parse(row.merchant_ids) : []).join(', ');
  selectedLevels.value = (row.member_level_ids ? JSON.parse(row.member_level_ids) : []).join(', ');
  Object.assign(form, {
    name: row.name, voucherType: row.voucher_type, value: Number(row.value ?? 0), valueDisplay: row.value_display ?? '',
    status: Number(row.status) || 1, startDate: row.start_date ?? '', endDate: row.end_date ?? '',
    quantity: Number(row.quantity ?? 0), minSpend: Number(row.min_spend ?? 0), perUserLimit: Number(row.per_user_limit ?? 0),
    totalRedemptionLimit: Number(row.total_redemption_limit ?? 0), merchantScope: row.merchant_scope ?? 'all',
    couponId: Number(row.coupon_id) || undefined,
  });
  modalOpen.value = true;
  if (!bound.value) void searchTemplates();
}
async function save(): Promise<void> {
  if (!form.name.trim()) { message.warning('Name is required'); return; }
  saving.value = true;
  try {
    await apiVoucherSave({ id: editingId.value || undefined, ...form,
      merchantIds: form.merchantScope === 'selected' ? ids(selectedMerchants.value) : [],
      memberLevelIds: ids(selectedLevels.value),
    });
    message.success(t('tip.saveSuccess'));
    modalOpen.value = false;
    await load();
  } finally { saving.value = false; }
}
async function remove(row: TableRow): Promise<void> {
  await apiVoucherDelete(row.id);
  message.success(t('common.delete'));
  await load();
}

onMounted(() => { void load(); });
</script>

<template>
  <PageContainer>
    <a-card :bordered="false" class="mtrip-card-shadow" style="margin-bottom: 16px">
      <a-form layout="inline">
        <a-form-item label="Keyword"><a-input v-model:value="query.keyword" allow-clear style="width: 180px" @press-enter="search" /></a-form-item>
        <a-form-item label="Status">
          <a-select v-model:value="query.status" allow-clear placeholder="All" style="width: 130px">
            <a-select-option :value="1">Active</a-select-option>
            <a-select-option :value="2">Paused</a-select-option>
            <a-select-option :value="4">Scheduled</a-select-option>
            <a-select-option :value="5">Draft</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item>
          <a-space>
            <a-button type="primary" @click="search"><template #icon><SearchOutlined /></template>{{ t('common.search') }}</a-button>
            <a-button @click="reset"><template #icon><ReloadOutlined /></template>{{ t('common.reset') }}</a-button>
          </a-space>
        </a-form-item>
      </a-form>
    </a-card>

    <a-card :bordered="false" class="mtrip-card-shadow">
      <template #extra>
        <a-button v-perm="'marketing:voucher:save'" type="primary" @click="openCreate"><template #icon><PlusOutlined /></template>New Voucher</a-button>
      </template>
      <a-table :columns="columns" :data-source="list" :loading="loading" :pagination="pagination" row-key="id" size="middle" :scroll="{ x: 1050 }">
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'status'"><StatusTag :value="record.status" :map="V_STATUS" /></template>
          <template v-else-if="column.key === 'template'">{{ record.coupon_id ? '#' + record.coupon_id : t('marketing.promoCodeBinding.unbound') }}</template>
          <template v-else-if="column.key === 'action_col'">
            <a-space :size="0">
              <a-button v-perm="'marketing:voucher:save'" type="link" size="small" @click="openEdit(record)">{{ t('common.edit') }}</a-button>
              <a-popconfirm title="Delete this voucher?" @confirm="remove(record)">
                <a-button v-perm="'marketing:voucher:save'" type="link" size="small" danger>{{ t('common.delete') }}</a-button>
              </a-popconfirm>
            </a-space>
          </template>
        </template>
      </a-table>
    </a-card>

    <a-drawer v-model:open="modalOpen" :title="editingId ? t('common.edit') : 'New Voucher'" :width="576">
      <a-form layout="vertical">
        <a-form-item :label="t('marketing.promoCodeBinding.template')" :extra="t('marketing.promoCodeBinding.templateHint')">
          <a-input v-if="bound" :value="'#' + form.couponId" disabled />
          <a-select v-else v-model:value="form.couponId" show-search :filter-option="false" :options="templates" @search="searchTemplates" />
        </a-form-item>
        <a-row :gutter="12">
          <a-col :span="12"><a-form-item label="Name" required><a-input v-model:value="form.name" /></a-form-item></a-col>
          <a-col :span="12"><a-form-item label="Type"><a-select v-model:value="form.voucherType"><a-select-option v-for="tp in TYPES" :key="tp" :value="tp">{{ tp }}</a-select-option></a-select></a-form-item></a-col>
          <a-col :span="12"><a-form-item label="Value"><a-input-number v-model:value="form.value" :min="0" style="width: 100%" /></a-form-item></a-col>
          <a-col :span="12"><a-form-item label="Display"><a-input v-model:value="form.valueDisplay" placeholder="e.g. MMK 100 OFF" /></a-form-item></a-col>
          <a-col :span="12"><a-form-item label="Start"><a-date-picker v-model:value="form.startDate" value-format="YYYY-MM-DD" /></a-form-item></a-col>
          <a-col :span="12"><a-form-item label="End"><a-date-picker v-model:value="form.endDate" value-format="YYYY-MM-DD" /></a-form-item></a-col>
          <a-col :span="12"><a-form-item label="Quantity"><a-input-number v-model:value="form.quantity" :min="0" style="width: 100%" /></a-form-item></a-col>
          <a-col :span="12"><a-form-item label="Min Spend"><a-input-number v-model:value="form.minSpend" :min="0" style="width: 100%" /></a-form-item></a-col>
          <a-col :span="12"><a-form-item label="Per User Limit"><a-input-number v-model:value="form.perUserLimit" :min="0" style="width: 100%" /></a-form-item></a-col>
          <a-col :span="12"><a-form-item label="Total Redeem Limit"><a-input-number v-model:value="form.totalRedemptionLimit" :min="0" style="width: 100%" /></a-form-item></a-col>
          <a-col :span="12">
            <a-form-item label="Merchants">
              <a-select v-model:value="form.merchantScope"><a-select-option value="all">All</a-select-option><a-select-option value="selected">Selected</a-select-option></a-select>
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="Status">
              <a-select v-model:value="form.status">
                <a-select-option :value="1">Active</a-select-option>
                <a-select-option :value="2">Paused</a-select-option>
                <a-select-option :value="4">Scheduled</a-select-option>
                <a-select-option :value="5">Draft</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item v-if="form.merchantScope === 'selected'" :label="t('marketing.voucherAudience.merchants')" required>
          <a-input v-model:value="selectedMerchants" :placeholder="t('marketing.voucherAudience.ids')" />
        </a-form-item>
        <a-form-item :label="t('marketing.voucherAudience.levels')" :extra="t('marketing.voucherAudience.levelHint')">
          <a-input v-model:value="selectedLevels" :placeholder="t('marketing.voucherAudience.ids')" />
        </a-form-item>
      </a-form>
      <template #extra><a-button type="primary" :loading="saving" @click="save">{{ t('common.save') }}</a-button></template>
    </a-drawer>
  </PageContainer>
</template>

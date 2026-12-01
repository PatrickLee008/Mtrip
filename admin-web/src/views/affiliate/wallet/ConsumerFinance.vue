<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { message } from 'ant-design-vue';
import { get, post } from '@/utils/http';
import { exportCsv } from '@/utils/exportCsv';
import type { PageData } from '@/api/types';

type Row = Record<string, string | number>;
const api = '/admin/affiliate/consumer-finance/';
const kind = ref('withdrawal');
const page = ref(1);
const total = ref(0);
const siteId = ref<number>();
const rows = ref<Row[]>([]);
const report = ref<Row>({});
const filters = reactive({ affiliateId: undefined as number | undefined, status: undefined as string | undefined, start: '', end: '' });
const statuses = ['pending','approved','processing','paid','failed','rejected','cancelled'];
const busy = ref(false);
const editing = ref('');
const selected = ref<Row>({});
const reason = ref('');
const reference = ref('');
const destination = ref('');
const rule = reactive({ affiliateType: 'agent', effectiveAt: '', referralMode: 'percent', referralValue: undefined as number | undefined,
  bookingMode: 'percent', bookingValue: undefined as number | undefined, freezeDays: 0, allowStack: false,
  minimum: undefined as number | undefined, maximum: undefined as number | undefined, eta: '', campaignId: undefined as number | undefined });
const promo = reactive({ promoCodeId: undefined as number | undefined, affiliateId: undefined as number | undefined });
const labels: Record<string,string> = { withdrawal:'Withdrawals', earning:'Earnings', adjustment:'Refund adjustments', rule:'Program rules', promo:'Promo attribution', finance_log:'Audit history' };
const fields: Record<string,string[]> = {
  withdrawal:['id','site_id','affiliate_id','amount','provider','number_suffix','status','reference','reason'],
  earning:['id','site_id','affiliate_id','order_no','kind','source','base','rate','original','amount','held','ready_at'],
  adjustment:['id','site_id','affiliate_id','order_id','amount','reason','status'],
  rule:['id','site_id','affiliate_type','effective_at','referral_mode','referral_value','booking_mode','booking_value','freeze_days','allow_stack','minimum','maximum','eta'],
  promo:['site_id','promo_code_id','affiliate_id'], finance_log:['site_id','entity','entity_id','action','reason','operator_id','created_at'],
};
const columns = computed(() => [...fields[kind.value].map(key => ({ title:key.replace(/_/g,' '),dataIndex:key,key })),{ title:'Action',key:'actions',dataIndex:'actions' }]);
let request = 0;
async function load() {
  const id = ++request;
  busy.value = true;
  try {
    const [result, totals] = await Promise.all([
      get<PageData<Row>>(api + 'index',{ ...filters,kind:kind.value,siteId:siteId.value,page:page.value,pageSize:20 }),
      get<Row>(api + 'report',{ siteId:siteId.value }),
    ]);
    if (request === id) report.value = totals;
    if (request === id) { rows.value = result.list; total.value = result.total; }
  } finally { if (request === id) busy.value = false; }
}
async function download() {
  const query = { ...filters, siteId:siteId.value, kind:'withdrawal', pageSize:200 };
  const data: Row[] = [];
  for (let index=1; ; index++) {
    const chunk = await get<PageData<Row>>(api+'index',{...query,page:index});
    for (const row of chunk.list) {
      data.push(Object.fromEntries(Object.entries(row).map(([key,value]) =>
        [key, typeof value === 'string' && /^[=+@\-\t\r]/.test(value) ? "'" + value : value])));
    }
    if (!chunk.list.length || data.length >= chunk.total) break;
  }
  exportCsv('affiliate-withdrawals.csv',fields.withdrawal.map(key=>({ key,label:key })),data);
}
function search() { page.value = 1; void load(); }
function changePage(p: { current?: number }) { page.value = p.current || 1; void load(); }
function start(action:string, row:Row = {}) { selected.value = row; reason.value = ''; reference.value = ''; destination.value = ''; editing.value = action; }
async function inspect(row:Row) {
  const data = await post<{holderName:string;accountNumber:string}>(api + 'inspect',{ id:row.id });
  start('destination',row);
  destination.value = data.holderName + ' · ' + data.accountNumber;
}
async function save() {
  const action = editing.value;
  if (action === 'destination') { editing.value = ''; destination.value = ''; return; }
  const id = selected.value.id;
  if ((action === 'rule' || action === 'promo') && !siteId.value) { message.warning('Select a site ID'); return; }
  if (action === 'rule') await post(api+'rule',{ ...rule,siteId:siteId.value,allowStack:Number(rule.allowStack) });
  else if (action === 'promo') await post(api+'promo',{ ...promo,siteId:siteId.value });
  else if (kind.value === 'withdrawal') await post(api+'transfer',{ id,status:action,reason:reason.value,reference:reference.value });
  else await post(api+'review',{ id,kind:kind.value,status:action,reason:reason.value });
  editing.value = ''; message.success('Saved'); await load();
}
onMounted(load);
</script>
<template>
  <a-space wrap>
    <a-select v-model:value="kind" style="width:180px" :options="Object.entries(labels).map(([value,label]) => ({value,label}))" @change="search" />
    <a-input-number v-model:value="siteId" :min="1" placeholder="Site ID" />
    <template v-if="kind==='withdrawal'">
      <a-input-number v-model:value="filters.affiliateId" :min="1" placeholder="Affiliate ID" />
      <a-select v-model:value="filters.status" allow-clear placeholder="Status" style="width:120px" :options="statuses.map(value=>({value}))" />
      <a-input v-model:value="filters.start" type="date" aria-label="From" style="width:145px" />
      <a-input v-model:value="filters.end" type="date" aria-label="To" style="width:145px" />
      <a-button @click="download">Export CSV</a-button>
    </template>
    <a-button @click="search">Search</a-button>
    <a-button v-if="kind === 'rule' || kind === 'promo'" v-perm="'affiliate:program:save'" @click="start(kind)">
      {{ kind === 'rule' ? 'Add effective rule' : 'Set promo attribution' }}</a-button>
  </a-space>
  <a-collapse ghost><a-collapse-panel key="report" header="Affiliate totals">
    <a-descriptions size="small" bordered><a-descriptions-item v-for="(value,key) in report" :key="key" :label="String(key).replace(/([A-Z])/g,' $1')">{{ value }}</a-descriptions-item></a-descriptions>
  </a-collapse-panel></a-collapse>
  <a-table size="small" :loading="busy" :data-source="rows" :columns="columns" :scroll="{ x:'max-content' }"
    :row-key="(r: Row) => String(r.id || r.promo_code_id)" :pagination="{current:page,total,pageSize:20,showSizeChanger:false}"
    @change="changePage">
    <template #bodyCell="{column,record}"><a-space v-if="column.key === 'actions'">
      <template v-if="kind === 'withdrawal'">
        <a-button v-for="action in (record.status === 'pending' ? ['approved','rejected'] : ['approved','processing'].includes(record.status) ? ['paid','failed'] : [])"
          :key="action" v-perm="'affiliate:withdraw:pay'" size="small" @click="start(action,record)">{{ action }}</a-button>
        <a-button v-if="['approved','processing'].includes(record.status)" v-perm="'affiliate:withdraw:pay'" size="small" @click="inspect(record)">Transfer destination</a-button>
      </template>
      <template v-if="(kind==='earning' && Number(record.held)) || (kind==='adjustment' && record.status==='pending')">
        <a-button v-for="action in ['approved','rejected']" :key="action" v-perm="'affiliate:wallet:adjust'" size="small" @click="start(action,record)">{{ action }}</a-button>
      </template>
    </a-space></template>
  </a-table>
  <a-modal :open="!!editing" :title="editing" destroy-on-close @cancel="editing=''; destination=''" @ok="save">
    <a-form layout="vertical">
      <template v-if="editing==='rule'">
        <a-form-item label="Affiliate type"><a-select v-model:value="rule.affiliateType" :options="['agent','merchant'].map(value=>({value}))" /></a-form-item>
        <a-form-item label="Effective from (UTC)"><a-input v-model:value="rule.effectiveAt" placeholder="YYYY-MM-DD HH:mm:ss" /></a-form-item>
        <a-form-item label="Registration reward"><a-select v-model:value="rule.referralMode" :options="['fixed','percent'].map(value=>({value}))" /><a-input-number v-model:value="rule.referralValue" :min="0" /></a-form-item>
        <a-form-item label="Booking commission"><a-select v-model:value="rule.bookingMode" :options="['fixed','percent'].map(value=>({value}))" /><a-input-number v-model:value="rule.bookingValue" :min="0" /></a-form-item>
        <a-form-item label="Verification period (days)"><a-input-number v-model:value="rule.freezeDays" :min="0" /></a-form-item>
        <a-checkbox v-model:checked="rule.allowStack">Allow both rewards in one campaign</a-checkbox>
        <a-form-item v-if="rule.allowStack" label="Eligible campaign ID"><a-input-number v-model:value="rule.campaignId" :min="1" /></a-form-item>
        <a-form-item label="Withdrawal limits (MMK)"><a-input-number v-model:value="rule.minimum" placeholder="Min" /> – <a-input-number v-model:value="rule.maximum" placeholder="Max" /></a-form-item>
        <a-form-item label="Processing time shown to affiliates"><a-input v-model:value="rule.eta" /></a-form-item>
      </template>
      <template v-else-if="editing==='promo'"><a-form-item label="Promo code ID"><a-input-number v-model:value="promo.promoCodeId" :min="1" /></a-form-item>
        <a-form-item label="Consumer affiliate ID (0 removes attribution)"><a-input-number v-model:value="promo.affiliateId" :min="0" /></a-form-item></template>
      <a-form-item v-else-if="editing==='destination'" label="Verified destination at submission">{{ destination }}</a-form-item>
      <template v-else>
        <a-form-item v-if="editing==='paid' || editing==='failed'" label="Bank transfer reference"><a-input v-model:value="reference" /></a-form-item>
        <a-form-item label="Review reason"><a-textarea v-model:value="reason" :maxlength="500" /></a-form-item>
      </template>
    </a-form>
  </a-modal>
</template>

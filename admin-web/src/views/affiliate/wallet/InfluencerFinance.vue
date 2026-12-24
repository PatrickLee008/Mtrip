<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { message } from 'ant-design-vue';
import { get, post } from '@/utils/http';
import { formatAmount } from '@/utils/format';
import type { TableRow } from '@/composables/useTable';

interface Policy {
  siteId: number;
  rule: { tier: string; minimum: number; maximum: number; freeze_days: number } | null;
  tiers: string[];
  balances: { reserved: number; frozen: number; offset: number; available: number };
  events: TableRow[];
  recoveries: TableRow[];
}
const { t } = useI18n();
const emit = defineEmits<{ changed: [] }>();
const base = '/admin/affiliate/wallet/';
const partner = ref<number>();
const policy = ref<Policy>();
const busy = ref(false);
const rule = reactive({ tier: '', minimum: 0, maximum: 0, freezeDays: 0 });
const request = reactive({ amount: 0, reference: '' });
const selected = ref<TableRow>();
const reason = ref('');
const labels = ['available', 'reserved', 'frozen', 'offset'] as const;
const columns = (fields: string[]) => fields.map(key => ({ key, dataIndex: key, title: t('influencer.' + key) }));
const eventColumns = computed(() => columns(['withdrawal_id','action','amount','reference','reason','operator_id','created_at']));
const recoveryColumns = computed(() => columns(['order_id','refund_no','amount','status','reason','operator_id','review']));
async function load() {
  const partnerId = partner.value;
  if (!partnerId) return;
  policy.value = undefined;
  const data = await get<Policy>(base + 'policy', { partnerId });
  if (partner.value !== partnerId) return;
  policy.value = data;
  Object.assign(rule, { tier: data.rule?.tier ?? '', minimum: Number(data.rule?.minimum ?? 0),
    maximum: Number(data.rule?.maximum ?? 0), freezeDays: data.rule?.freeze_days ?? 0 });
}
async function save(path: string, body: Record<string, unknown>) {
  if (busy.value || !policy.value) return;
  busy.value = true;
  try {
    await post(base + path, { partnerId: partner.value, siteId: policy.value.siteId, ...body });
    message.success(t('common.success'));
    selected.value = undefined;
    request.amount = 0;
    request.reference = '';
    emit('changed');
    await load();
  } finally {
    busy.value = false;
  }
}
function review(row: TableRow, status: string) {
  selected.value = { id: row.id, status, amount: row.amount, refund: row.refund_no };
  reason.value = '';
}
</script>

<template>
  <a-space>
    <a-input-number v-model:value="partner" :disabled="busy" :min="1" :precision="0" :placeholder="t('influencer.partner')" style="width: 170px"
      @change="policy = undefined; request.amount = 0; request.reference = ''" @press-enter="load" />
    <a-button :disabled="!partner || busy" @click="load">{{ t('common.search') }}</a-button>
  </a-space>
  <template v-if="policy">
    <a-divider>{{ t('influencer.partner') }} #{{ partner }} · {{ t('common.site') }} #{{ policy.siteId }} · {{ policy.rule?.tier || t('influencer.noTier') }}</a-divider>
    <a-row>
      <a-col v-for="key in labels" :key="key" :span="6">
        <a-statistic :title="t('influencer.' + key)" :value="formatAmount(policy.balances[key], 0)" />
      </a-col>
    </a-row>
    <a-form v-perm="'affiliate:program:save'" layout="vertical" style="margin-top: 16px">
      <a-space wrap align="end">
        <a-form-item :label="t('influencer.tier')">
          <a-auto-complete v-model:value="rule.tier" @change="rule.minimum = 0; rule.maximum = 0; rule.freezeDays = 0" :options="policy.tiers.map(value => ({ value }))" style="width: 180px" />
        </a-form-item>
        <a-form-item><a-button :disabled="busy || !policy.tiers.includes(rule.tier)" @click="save('policy',{tier:rule.tier,publish:0})">{{ t('influencer.assign') }}</a-button></a-form-item>
        <a-form-item :label="t('influencer.minimum')"><a-input-number v-model:value="rule.minimum" :precision="0" :min="1" style="width: 140px" /></a-form-item>
        <a-form-item :label="t('influencer.maximum')"><a-input-number v-model:value="rule.maximum" :precision="0" :min="1" style="width: 140px" /></a-form-item>
        <a-form-item :label="t('influencer.freezeDays')"><a-input-number v-model:value="rule.freezeDays" :precision="0" :min="0" :max="3650" /></a-form-item>
        <a-form-item>
          <a-popconfirm :title="t('influencer.publishHint',{tier:rule.tier,site:policy.siteId})" @confirm="save('policy',{...rule,publish:1})">
            <a-button :disabled="busy || !rule.tier.trim() || !rule.minimum || rule.maximum < rule.minimum">{{ t('influencer.publish') }}</a-button>
          </a-popconfirm>
        </a-form-item>
      </a-space>
    </a-form>
    <a-space v-if="policy.rule" v-perm="'affiliate:withdraw:pay'" wrap>
      <span>{{ policy.rule.minimum }} – {{ policy.rule.maximum }}</span>
      <a-input-number v-model:value="request.amount" :min="1" :precision="0" style="width: 140px" />
      <a-input v-model:value="request.reference" :maxlength="120" :placeholder="t('influencer.reference')" />
      <a-popconfirm :title="t('influencer.reserveHint',{amount:request.amount,id:partner})" @confirm="save('withdraw-request',request)">
        <a-button type="primary" :disabled="busy || !request.reference.trim() || !request.amount || request.amount < policy.rule.minimum || request.amount > policy.rule.maximum || request.amount > policy.balances.available">{{ t('influencer.request') }}</a-button>
      </a-popconfirm>
    </a-space>
    <a-divider orientation="left">{{ t('influencer.recovery') }}</a-divider>
    <a-table size="small" :columns="recoveryColumns" :data-source="policy.recoveries" row-key="id" :scroll="{ x: 920 }">
      <template #bodyCell="{ column, record }">
        <a-space v-if="column.key === 'review' && record.status === 'pending'" v-perm="'affiliate:withdraw:pay'">
          <a-button size="small" @click="review(record,'approved')">{{ t('influencer.approve') }}</a-button>
          <a-button size="small" @click="review(record,'rejected')">{{ t('influencer.reject') }}</a-button>
        </a-space>
      </template>
    </a-table>
    <a-divider orientation="left">{{ t('influencer.history') }}</a-divider>
    <a-table size="small" :columns="eventColumns" :data-source="policy.events" row-key="id" :scroll="{ x: 960 }" />
  </template>
  <a-modal v-if="selected" open :title="t('influencer.recovery')" :confirm-loading="busy" :ok-button-props="{disabled:!reason.trim()}"
    @cancel="selected = undefined" @ok="save('recovery',{id:selected.id,status:selected.status,reason})">
    <p>{{ selected.refund }} · {{ selected.amount }} · {{ selected.status }}</p>
    <a-textarea v-model:value="reason" :maxlength="255" :placeholder="t('influencer.reason')" />
  </a-modal>
</template>

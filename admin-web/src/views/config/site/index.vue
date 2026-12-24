<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { message } from 'ant-design-vue';
import { PlusOutlined, ReloadOutlined, SearchOutlined, SettingOutlined } from '@ant-design/icons-vue';
import { useI18n } from 'vue-i18n';
import WeekendDays from '../WeekendDays.vue';
import PageContainer from '@/components/PageContainer.vue';
import SiteTreeSelect from '@/components/SiteTreeSelect.vue';
import StatusTag from '@/components/StatusTag.vue';
import { useTable, type TableRow } from '@/composables/useTable';
import {
  apiSiteAdd,
  apiSiteConfigs,
  apiSiteDelete,
  apiSiteList,
  apiSiteSaveConfigs,
  apiSiteToggleStatus,
  apiSiteUpdate,
  type GroupedConfigs,
} from '@/api/config';

/** 站点管理:SaaS 多站点(国家/区域/城市)+ 站点差异化配置 */
const { t } = useI18n();
const weekendReason = ref('');

const SITE_TYPE = computed<Record<number, { text: string; color: string }>>(() => ({
  1: { text: t('config.site.typeCountry'), color: 'blue' },
  2: { text: t('config.site.typeRegion'), color: 'purple' },
  3: { text: t('config.site.typeCity'), color: 'green' },
}));

const { loading, list, query, load, search, reset, pagination } = useTable(apiSiteList, {
  siteName: '',
  siteType: undefined,
  status: undefined,
});

const columns = computed(() => [
  { title: t('common.id'), dataIndex: 'id', width: 70 },
  { title: t('config.site.name'), dataIndex: 'site_name', width: 140 },
  { title: t('config.site.type'), dataIndex: 'site_type', width: 90 },
  { title: t('config.site.domain'), dataIndex: 'site_domain', ellipsis: true },
  { title: t('config.site.countryCode'), dataIndex: 'country_code', width: 80 },
  { title: t('config.site.timezone'), dataIndex: 'timezone', width: 130 },
  { title: t('config.site.currency'), dataIndex: 'currency', width: 70 },
  { title: t('config.site.language'), dataIndex: 'language', width: 90 },
  { title: t('common.status'), dataIndex: 'status', width: 80 },
  { title: t('common.sort'), dataIndex: 'sort', width: 70 },
  { title: t('common.action'), key: 'action_col', width: 240, fixed: 'right' as const },
]);

// ---------- 新增/编辑 ----------
const modalOpen = ref(false);
const modalSaving = ref(false);
const editingId = ref(0);
const form = reactive({
  parentId: 0,
  siteName: '',
  siteType: 3,
  siteDomain: '',
  countryCode: '',
  timezone: 'UTC',
  currency: 'EUR',
  language: 'en-US',
  contactName: '',
  contactEmail: '',
  sort: 0,
  remark: '',
});

function openCreate(): void {
  editingId.value = 0;
  Object.assign(form, {
    parentId: 0,
    siteName: '',
    siteType: 3,
    siteDomain: '',
    countryCode: '',
    timezone: 'UTC',
    currency: 'EUR',
    language: 'en-US',
    contactName: '',
    contactEmail: '',
    sort: 0,
    remark: '',
  });
  modalOpen.value = true;
}

function openEdit(row: TableRow): void {
  editingId.value = row.id;
  Object.assign(form, {
    parentId: row.parent_id ?? 0,
    siteName: row.site_name ?? '',
    siteType: row.site_type ?? 3,
    siteDomain: row.site_domain ?? '',
    countryCode: row.country_code ?? '',
    timezone: row.timezone ?? 'UTC',
    currency: row.currency ?? 'EUR',
    language: row.language ?? 'en-US',
    contactName: row.contact_name ?? '',
    contactEmail: row.contact_email ?? '',
    sort: row.sort ?? 0,
    remark: row.remark ?? '',
  });
  modalOpen.value = true;
}

async function saveSite(): Promise<void> {
  if (!form.siteName.trim()) {
    message.warning(t('common.pleaseInput'));
    return;
  }
  modalSaving.value = true;
  try {
    if (editingId.value) {
      await apiSiteUpdate({ id: editingId.value, ...form });
      message.success(t('config.site.updated'));
    } else {
      await apiSiteAdd({ ...form });
      message.success(t('config.site.created'));
    }
    modalOpen.value = false;
    await load();
  } finally {
    modalSaving.value = false;
  }
}

async function toggleStatus(row: TableRow): Promise<void> {
  const result = await apiSiteToggleStatus(row.id);
  message.success(result.status === 1 ? t('config.site.enabled') : t('config.site.disabled'));
  await load();
}

async function removeSite(row: TableRow): Promise<void> {
  // 后端校验:有下级站点/有绑定管理员时拒绝删除
  await apiSiteDelete(row.id);
  message.success(t('config.site.deleted'));
  await load();
}

// ---------- 差异化配置抽屉(local本地化/page页面/operate运营/push推送) ----------
const CFG_GROUPS = computed(() => [
  { key: 'local', label: t('config.site.configLocal') },
  { key: 'page', label: t('config.site.configPage') },
  { key: 'operate', label: t('config.site.configOperate') },
  { key: 'push', label: t('config.site.configPush') },
]);

const cfgOpen = ref(false);
const cfgLoading = ref(false);
const cfgSaving = ref(false);
const cfgSite = ref<TableRow | null>(null);
const cfgGroup = ref('local');
/** 编辑中的配置行:{group,key,value,name} */
const cfgRows = ref<{ group: string; key: string; value: string; name: string }[]>([]);

/**
 * 支付窗口站点覆盖(sys_site_config.payment_window_minutes):单独成字段,不进通用键值行。
 * 留空 = 继承全局 sys_config(默认 30)。save-configs 只做 upsert 不删除,
 * 所以「清空已有覆盖」提交空串,由读取方把空值视为未覆盖。
 */
const weekendPrefix = 'hotel_weekend_merchant_';
type Override = { id: number | null; original: string; value: string; existing: boolean };
const overrides = ref<Override[]>([]);
const changedOverrides = computed(() => overrides.value.filter(row => row.value !== row.original));
function addWeekend() {
  overrides.value.push({ id: null, original: '', value: 'none', existing: false });
}

const PAYMENT_WINDOW_KEY = 'payment_window_minutes';
const paymentWindow = ref<number | null>(null);
const paymentWindowGroup = ref('operate');
const paymentWindowExisted = ref(false);

async function openConfigs(row: TableRow): Promise<void> {
  cfgSite.value = row;
  cfgGroup.value = 'local';
  cfgOpen.value = true;
  cfgLoading.value = true;
  overrides.value = [];
  weekendReason.value = '';
  paymentWindow.value = null;
  paymentWindowGroup.value = 'operate';
  paymentWindowExisted.value = false;
  try {
    const grouped: GroupedConfigs = await apiSiteConfigs(row.id);
    const all = Object.entries(grouped).flatMap(([group, rows]) =>
      rows.map((item) => ({
        group,
        key: String(item.config_key ?? ''),
        value: String(item.config_value ?? ''),
        name: String(item.config_name ?? ''),
      })),
    );
    const windowRow = all.find((item) => item.key === PAYMENT_WINDOW_KEY);
    if (windowRow) {
      paymentWindowExisted.value = true;
      paymentWindowGroup.value = windowRow.group || 'operate';
      const minutes = Number(windowRow.value);
      paymentWindow.value = windowRow.value.trim() !== '' && Number.isInteger(minutes) ? minutes : null;
    }
    overrides.value = all.filter(item => item.key.startsWith(weekendPrefix)).map(item => ({
      id: Number(item.key.slice(weekendPrefix.length)), original: item.value, value: item.value, existing: true,
    }));
    cfgRows.value = all.filter(item => item.key !== PAYMENT_WINDOW_KEY && !item.key.startsWith(weekendPrefix));
  } finally {
    cfgLoading.value = false;
  }
}

function addCfgRow(): void {
  cfgRows.value.push({ group: cfgGroup.value, key: '', value: '', name: '' });
}

function removeCfgRow(row: { group: string; key: string }): void {
  cfgRows.value = cfgRows.value.filter((item) => item !== row);
}

async function saveConfigs(): Promise<void> {
  if (!cfgSite.value) {
    return;
  }
  const rows = cfgRows.value.filter((item) => item.key.trim());
  if (rows.some((item) => !/^[a-z][a-z0-9_]*$/i.test(item.key.trim()))) {
    message.warning(t('config.site.configKeyRule'));
    return;
  }
  if (rows.some(row => row.key.trim().toLowerCase().startsWith(weekendPrefix))
      || changedOverrides.value.some(row => !row.id || overrides.value.filter(other => other.id === row.id).length > 1)) {
    message.warning(t('config.site.weekendMerchant'));
    return;
  }
  if (changedOverrides.value.length && !weekendReason.value.trim()) {
    message.warning(t('config.site.weekendReason'));
    return;
  }
  const minutes = paymentWindow.value;
  if (minutes !== null && minutes !== undefined && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)) {
    message.warning(t('config.global.paymentWindowRange'));
    return;
  }
  // 通用行里手填的同名键以专用字段为准
  const payload = rows
    .filter((item) => item.key.trim() !== PAYMENT_WINDOW_KEY)
    .map((item) => ({ group: item.group, key: item.key.trim(), value: item.value, name: item.name }));
  const hasWindow = minutes !== null && minutes !== undefined;
  if (hasWindow || paymentWindowExisted.value) {
    payload.push({
      group: paymentWindowGroup.value,
      key: PAYMENT_WINDOW_KEY,
      value: hasWindow ? String(minutes) : '',
      name: t('config.site.paymentWindow'),
    });
  }
  for (const row of changedOverrides.value) {
    payload.push({ group: 'operate', key: weekendPrefix + row.id, value: row.value, name: t('config.site.weekendOverride') });
  }
  if (!payload.length) {
    cfgOpen.value = false;
    return;
  }
  cfgSaving.value = true;
  try {
    const result = await apiSiteSaveConfigs(cfgSite.value.id, payload, weekendReason.value.trim());
    message.success(t('config.site.configSaved', { count: result.saved }));
    cfgOpen.value = false;
  } finally {
    cfgSaving.value = false;
  }
}

onMounted(() => {
  void load();
});
</script>

<template>
  <PageContainer>
    <a-card :bordered="false" class="mtrip-card-shadow" style="margin-bottom: 16px">
      <a-form layout="inline">
        <a-form-item :label="t('config.site.name')">
          <a-input v-model:value="query.siteName" :placeholder="t('common.pleaseInput')" allow-clear style="width: 180px" @press-enter="search" />
        </a-form-item>
        <a-form-item :label="t('config.site.type')">
          <a-select v-model:value="query.siteType" allow-clear :placeholder="t('common.all')" style="width: 120px">
            <a-select-option :value="1">{{ t('config.site.typeCountry') }}</a-select-option>
            <a-select-option :value="2">{{ t('config.site.typeRegion') }}</a-select-option>
            <a-select-option :value="3">{{ t('config.site.typeCity') }}</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item :label="t('common.status')">
          <a-select v-model:value="query.status" allow-clear :placeholder="t('common.all')" style="width: 100px">
            <a-select-option :value="1">{{ t('status.enabled') }}</a-select-option>
            <a-select-option :value="2">{{ t('status.disabled') }}</a-select-option>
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
      <template #title>{{ t('config.site.title') }}</template>
      <template #extra>
        <a-button v-perm="'config:site:add'" type="primary" @click="openCreate">
          <template #icon><PlusOutlined /></template>{{ t('config.site.add') }}
        </a-button>
      </template>
      <a-table
        :columns="columns"
        :data-source="list"
        :loading="loading"
        :pagination="pagination"
        row-key="id"
        size="middle"
        :scroll="{ x: 1300 }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'site_type'">
            <a-tag :color="SITE_TYPE[record.site_type]?.color">{{ SITE_TYPE[record.site_type]?.text ?? record.site_type }}</a-tag>
          </template>
          <template v-else-if="column.dataIndex === 'status'">
            <StatusTag :value="record.status" />
          </template>
          <template v-else-if="column.key === 'action_col'">
            <a-space :size="0">
              <a-button v-perm="'config:site:edit'" type="link" size="small" @click="openEdit(record)">{{ t('common.edit') }}</a-button>
              <a-button v-perm="'config:site:edit'" type="link" size="small" @click="openConfigs(record)">
                <SettingOutlined />{{ t('config.site.configDiff') }}
              </a-button>
              <a-popconfirm
                :title="record.status === 1 ? t('config.site.confirmDisable') : t('config.site.confirmEnable')"
                @confirm="toggleStatus(record)"
              >
                <a-button v-perm="'config:site:status'" type="link" size="small" :danger="record.status === 1">
                  {{ record.status === 1 ? t('status.disabled') : t('status.enabled') }}
                </a-button>
              </a-popconfirm>
              <a-popconfirm :title="t('config.site.confirmDelete')" @confirm="removeSite(record)">
                <a-button v-perm="'config:site:delete'" type="link" size="small" danger>{{ t('common.delete') }}</a-button>
              </a-popconfirm>
            </a-space>
          </template>
        </template>
      </a-table>
    </a-card>

    <!-- 新增/编辑 -->
    <a-modal
      v-model:open="modalOpen"
      :title="editingId ? t('config.site.edit') : t('config.site.add')"
      width="640px"
      :confirm-loading="modalSaving"
      @ok="saveSite"
    >
      <a-form :label-col="{ style: { width: '100px' } }" style="margin-top: 16px">
        <a-divider orientation="left" style="margin-top: 0">{{ t('config.site.sectionBasic') }}</a-divider>
        <a-row :gutter="12">
          <a-col :span="12">
            <a-form-item :label="t('config.site.parent')">
              <SiteTreeSelect v-model:value="form.parentId" allow-all :placeholder="t('config.site.globalRoot')" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item :label="t('config.site.name')" required>
              <a-input v-model:value="form.siteName" :placeholder="t('config.site.namePlaceholder')" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item :label="t('config.site.type')" required>
              <a-select v-model:value="form.siteType">
                <a-select-option :value="1">{{ t('config.site.typeCountry') }}</a-select-option>
                <a-select-option :value="2">{{ t('config.site.typeRegion') }}</a-select-option>
                <a-select-option :value="3">{{ t('config.site.typeCity') }}</a-select-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item :label="t('config.site.domain')">
              <a-input v-model:value="form.siteDomain" :placeholder="t('config.site.domainPlaceholder')" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-divider orientation="left">{{ t('config.site.sectionLocalization') }}</a-divider>
        <a-row :gutter="12">
          <a-col :span="12">
            <a-form-item :label="t('config.site.countryCode')">
              <a-input v-model:value="form.countryCode" :placeholder="t('config.site.countryCodePlaceholder')" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item :label="t('config.site.timezone')">
              <a-input v-model:value="form.timezone" :placeholder="t('config.site.timezonePlaceholder')" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item :label="t('config.site.currency')">
              <a-input v-model:value="form.currency" :placeholder="t('config.site.currencyPlaceholder')" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item :label="t('config.site.language')">
              <a-input v-model:value="form.language" :placeholder="t('config.site.languagePlaceholder')" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-divider orientation="left">{{ t('config.site.sectionContact') }}</a-divider>
        <a-row :gutter="12">
          <a-col :span="12">
            <a-form-item :label="t('config.site.contactName')">
              <a-input v-model:value="form.contactName" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item :label="t('config.site.contactEmail')">
              <a-input v-model:value="form.contactEmail" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item :label="t('common.sort')">
              <a-input-number v-model:value="form.sort" :min="0" style="width: 100%" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item :label="t('common.remark')">
              <a-input v-model:value="form.remark" />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
    </a-modal>

    <!-- 差异化配置抽屉 -->
    <a-drawer
      v-model:open="cfgOpen"
      :title="t('config.site.configDiffTitle', { name: cfgSite?.site_name ?? '' })"
      width="680px"
      destroy-on-close
    >
      <a-spin :spinning="cfgLoading">
        <a-form layout="vertical" class="cfg-payment-window">
          <a-form-item :label="t('config.site.paymentWindow')" :extra="t('config.site.paymentWindowTip')" style="margin-bottom: 8px">
            <a-input-number
              v-model:value="paymentWindow"
              :min="1"
              :max="1440"
              :precision="0"
              :placeholder="t('config.site.paymentWindowPlaceholder')"
              style="width: 220px"
            />
          </a-form-item>
          <a-form-item :label="t('config.site.weekendOverride')" :extra="t('config.site.weekendHelp')">
            <div v-for="(row, index) in overrides" :key="index" style="margin-bottom: 12px">
              <a-space>
                <a-input-number v-model:value="row.id" :min="1" :precision="0" :disabled="row.existing"
                  :placeholder="t('config.site.weekendMerchant')" style="width: 180px" />
                <a-button v-if="row.existing" @click="row.value = ''">{{ t('config.site.inheritWeekend') }}</a-button>
                <a-button v-else @click="overrides.splice(index, 1)">{{ t('common.delete') }}</a-button>
                <span v-if="!row.value">{{ t('config.site.inherited') }}</span>
              </a-space>
              <div><WeekendDays :value="row.value === 'none' ? '' : row.value" @update:value="row.value = $event || 'none'" /></div>
            </div>
            <a-button type="dashed" @click="addWeekend">+ {{ t('config.site.weekendOverride') }}</a-button>
            <a-input v-if="changedOverrides.length" v-model:value="weekendReason" :maxlength="255" :placeholder="t('config.site.weekendReason')" />
          </a-form-item>
        </a-form>
        <a-tabs v-model:active-key="cfgGroup">
          <a-tab-pane v-for="group in CFG_GROUPS" :key="group.key" :tab="group.label">
            <div
              v-for="row in cfgRows.filter((item) => item.group === group.key)"
              :key="cfgRows.indexOf(row)"
              class="cfg-row"
            >
              <a-input v-model:value="row.key" :placeholder="t('config.site.configKeyPlaceholder')" style="width: 180px" />
              <a-input v-model:value="row.value" :placeholder="t('config.site.configValue')" style="flex: 1" />
              <a-input v-model:value="row.name" :placeholder="t('config.site.configNamePlaceholder')" style="width: 160px" />
              <a-button type="text" danger size="small" @click="removeCfgRow(row)">{{ t('common.delete') }}</a-button>
            </div>
            <a-button type="dashed" block style="margin-top: 8px" @click="addCfgRow">
              <PlusOutlined />{{ t('config.site.addConfig', { group: group.label }) }}
            </a-button>
          </a-tab-pane>
        </a-tabs>
      </a-spin>
      <template #footer>
        <a-space>
          <a-button @click="cfgOpen = false">{{ t('common.cancel') }}</a-button>
          <a-button v-perm="'config:site:edit'" type="primary" :loading="cfgSaving" @click="saveConfigs">{{ t('common.save') }}</a-button>
        </a-space>
      </template>
    </a-drawer>
  </PageContainer>
</template>

<style scoped lang="less">
.cfg-row {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}
</style>

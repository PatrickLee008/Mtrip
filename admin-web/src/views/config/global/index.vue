<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { Modal, message } from 'ant-design-vue';
import { ReloadOutlined, SaveOutlined } from '@ant-design/icons-vue';
import { useI18n } from 'vue-i18n';
import WeekendDays from '../WeekendDays.vue';
import PageContainer from '@/components/PageContainer.vue';
import { apiConfigList, apiConfigReset, apiConfigSave, type GroupedConfigs, type Row } from '@/api/config';
import { useUserStore } from '@/stores/user';

/** 全局参数:按分组 Tab 展示,按 value_type 渲染控件,仅提交变更项;支持按组恢复默认 */
const { t } = useI18n();
const weekendReason = ref('');
const userStore = useUserStore();

const KNOWN_GROUPS = ['base', 'security', 'upload', 'client'];

/** 固定四组 + 后端返回的其他分组(如 order / payment)自动追加 Tab,避免新增分组的配置项无入口 */
const GROUP_TABS = computed(() => [
  { key: 'base', label: t('config.global.sectionBase') },
  { key: 'security', label: t('config.global.sectionSecurity') },
  { key: 'upload', label: t('config.global.sectionUpload') },
  { key: 'client', label: t('config.global.sectionClient') },
  ...Object.keys(groups.value)
    .filter((key) => !KNOWN_GROUPS.includes(key))
    .map((key) => ({ key, label: t('config.global.tabs.' + key, key) })),
]);

/** 支付窗口(分钟):整数 1–1440,站点可在站点差异化配置中覆盖 */
const PAYMENT_WINDOW_KEY = 'payment_window_minutes';
const PAYMENT_WINDOW_MIN = 1;
const PAYMENT_WINDOW_MAX = 1440;

function numberLimit(key: string): { min?: number; max?: number; precision?: number } {
  if (key.startsWith('wallet_max_use_')) return { min: 0.01, max: 9999999999.99, precision: 2 };
  if (key === 'jwt_expire_minutes') return { min: 5, max: 120, precision: 0 };
  if (key === 'jwt_refresh_days') return { min: 1, max: 30, precision: 0 };
  return key === PAYMENT_WINDOW_KEY ? { min: PAYMENT_WINDOW_MIN, max: PAYMENT_WINDOW_MAX, precision: 0 } : {};
}

const VALUE_TYPE_TEXT = computed<Record<number, string>>(() => ({
  1: t('config.global.valueTypeString'),
  2: t('config.global.valueTypeNumber'),
  3: t('config.global.valueTypeBoolean'),
  4: t('config.global.valueTypeJSON'),
}));

const loading = ref(false);
const saving = ref(false);
const activeGroup = ref('base');
const groups = ref<GroupedConfigs>({});
/** 编辑值(key=config_key):布尔转 boolean、数字转 number,其余保持字符串 */
const model = reactive<Record<string, string | number | boolean>>({});
/** 原始字符串值,保存时 diff 用 */
const original: Record<string, string> = {};

function parseValue(row: Row): string | number | boolean {
  const raw = String(row.config_value ?? '');
  if (row.value_type === 2) {
    return raw === '' ? 0 : Number(raw);
  }
  if (row.value_type === 3) {
    return raw === '1';
  }
  return raw;
}

function toStr(value: string | number | boolean): string {
  if (typeof value === 'boolean') {
    return value ? '1' : '0';
  }
  return String(value ?? '');
}

async function load(): Promise<void> {
  loading.value = true;
  try {
    groups.value = await apiConfigList();
    Object.keys(model).forEach((key) => delete model[key]);
    Object.values(groups.value).forEach((rows) => {
      rows.forEach((row) => {
        model[row.config_key] = parseValue(row);
        original[row.config_key] = toStr(parseValue(row));
      });
    });
  } finally {
    loading.value = false;
  }
}

/** 注册强制短信验证开关的键名(与 sys_config.config_key 一致) */
const SMS_REQUIRED_KEY = 'register_sms_required';
const MERCHANT_TEST_MODE_KEY = 'merchant_auth_test_mode';

/** 二次确认;用户点「取消」返回 false,调用方据此中止保存 */
function confirmSmsSwitch(turningOn: boolean): Promise<boolean> {
  return new Promise((resolve) => {
    Modal.confirm({
      title: t('config.global.smsConfirmTitle'),
      content: turningOn ? t('config.global.smsConfirmOn') : t('config.global.smsConfirmOff'),
      okText: t('common.confirm'),
      cancelText: t('common.cancel'),
      okType: turningOn ? 'primary' : 'danger',
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
}

function confirmMerchantTestMode(turningOn: boolean): Promise<boolean> {
  return new Promise((resolve) => {
    Modal.confirm({
      title: t('config.global.merchantTestConfirmTitle'),
      content: turningOn ? t('config.global.merchantTestConfirmOn') : t('config.global.merchantTestConfirmOff'),
      okText: t('common.confirm'),
      cancelText: t('common.cancel'),
      okType: turningOn ? 'danger' : 'primary',
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    });
  });
}

function merchantTestModeDisabled(row: Row): boolean {
  if (row.config_key !== MERCHANT_TEST_MODE_KEY) return false;
  if (!userStore.isSuper) return true;
  return row.environment_allowed !== true && model[row.config_key] !== true;
}

async function save(): Promise<void> {
  // 仅提交有变更的配置项(value 统一转字符串)
  const changed: { key: string; value: string }[] = [];
  for (const rows of Object.values(groups.value)) {
    for (const row of rows) {
      const current = toStr(model[row.config_key]);
      if (current === original[row.config_key]) {
        continue;
      }
      if (['wallet_credit_validity_days', 'wallet_referral_validity'].includes(row.config_key)
        && current !== '6M' && !(row.config_key === 'wallet_referral_validity' && current === 'inherit')
        && !(/^[1-9][0-9]{0,3}$/.test(current) && Number(current) <= 3650)) {
        message.error(t('config.global.walletPeriodRange'));
        return;
      }
      // JSON 类型先做本地校验,避免脏数据入库
      if (row.value_type === 4 && current !== '') {
        try {
          JSON.parse(current);
        } catch {
          message.error(`「${row.config_name}」${t('config.global.valueTypeJSON')}`);
          return;
        }
      }
      if (row.config_key === PAYMENT_WINDOW_KEY) {
        const minutes = Number(current);
        if (!Number.isInteger(minutes) || minutes < PAYMENT_WINDOW_MIN || minutes > PAYMENT_WINDOW_MAX) {
          message.error(t('config.global.paymentWindowRange'));
          return;
        }
      }
      changed.push({ key: row.config_key, value: current });
    }
  }
  if (changed.some(item => item.key === 'hotel_weekend_days') && !weekendReason.value.trim()) {
    message.warning(t('config.site.weekendReason'));
    return;
  }
  if (!changed.length) {
    message.info(t('common.info'));
    return;
  }
  /*
   * 安全开关必须二次确认(开、关都确认)。
   * 关闭它 = 短信渠道不可用时放行注册,是削弱安全的动作,文案要把后果说清楚;
   * 开启它 = 收紧,但渠道一旦不可用注册会全面拒绝,同样值得让人停一下。
   * 留痕依赖 `OperationLogMiddleware`:本页只提交变更项,所以日志里就只有这一个键。
   */
  const smsSwitch = changed.find((item) => item.key === SMS_REQUIRED_KEY);
  if (smsSwitch && !(await confirmSmsSwitch(smsSwitch.value === '1'))) {
    return;
  }
  const merchantTestSwitch = changed.find((item) => item.key === MERCHANT_TEST_MODE_KEY);
  if (merchantTestSwitch && !(await confirmMerchantTestMode(merchantTestSwitch.value === '1'))) {
    return;
  }
  saving.value = true;
  try {
    const result = await apiConfigSave(changed, weekendReason.value.trim());
    weekendReason.value = '';
    message.success(`${t('config.global.saved')} ${result.updated}`);
    await load();
  } finally {
    saving.value = false;
  }
}

async function resetGroup(): Promise<void> {
  const result = await apiConfigReset({ group: activeGroup.value });
  message.success(`${t('config.global.saved')} ${result.reset}`);
  await load();
}

function isLogoKey(key: string): boolean {
  return key.includes('logo');
}

onMounted(() => {
  void load();
});
</script>

<template>
  <PageContainer>
    <a-card :bordered="false" class="mtrip-card-shadow">
      <template #title>{{ t('config.global.title') }}</template>
      <template #extra>
        <a-space>
          <a-popconfirm
            :title="`${GROUP_TABS.find((tab) => tab.key === activeGroup)?.label} - ${t('common.confirm')}?`"
            :ok-text="t('common.confirm')"
            :ok-button-props="{ danger: true }"
            @confirm="resetGroup"
          >
            <a-button v-perm="'config:global:reset'" danger>
              <template #icon><ReloadOutlined /></template>{{ t('common.refresh') }}
            </a-button>
          </a-popconfirm>
          <a-button v-perm="'config:global:edit'" type="primary" :loading="saving" @click="save">
            <template #icon><SaveOutlined /></template>{{ t('config.global.actions.save') }}
          </a-button>
        </a-space>
      </template>

      <a-spin :spinning="loading">
        <a-tabs v-model:active-key="activeGroup">
          <a-tab-pane v-for="tab in GROUP_TABS" :key="tab.key" :tab="tab.label">
            <a-form :label-col="{ style: { width: '200px' } }" style="max-width: 760px; margin-top: 8px">
              <a-form-item v-for="row in groups[tab.key] ?? []" :key="row.config_key" :label="t('config.global.item.' + row.config_key, row.config_name ?? '')">
                <template v-if="row.config_key === 'hotel_weekend_days'">
                  <WeekendDays :value="String(model[row.config_key] || '')" @update:value="model[row.config_key] = $event" />
                  <a-input v-if="model[row.config_key] !== original[row.config_key]" v-model:value="weekendReason"
                    :maxlength="255" :placeholder="t('config.site.weekendReason')" />
                </template>
                <template v-else-if="row.value_type === 3">
                  <a-switch
                    v-model:checked="model[row.config_key]"
                    :disabled="merchantTestModeDisabled(row)"
                    :checked-children="t('common.enable')"
                    :un-checked-children="t('common.disable')"
                  />
                  <a-tag
                    v-if="row.config_key === MERCHANT_TEST_MODE_KEY"
                    :color="row.effective ? 'error' : row.environment_allowed ? 'default' : 'warning'"
                    style="margin-left: 8px"
                  >
                    {{ row.effective ? t('config.global.merchantTestEffective') : row.environment_allowed ? t('config.global.merchantTestInactive') : t('config.global.merchantTestBlocked') }}
                  </a-tag>
                </template>
                <!-- 数字 -->
                <a-input-number
                  v-else-if="row.value_type === 2"
                  v-model:value="model[row.config_key]"
                  v-bind="numberLimit(row.config_key)"
                  style="width: 220px"
                />
                <!-- JSON:多行文本 -->
                <a-textarea
                  v-else-if="row.value_type === 4"
                  v-model:value="model[row.config_key]"
                  :rows="4"
                  :placeholder="t('config.global.valueTypeJSON')"
                />
                <!-- 字符串(Logo 类附带图片预览) -->
                <template v-else>
                  <a-input v-model:value="model[row.config_key]" :placeholder="row.remark || undefined" />
                  <div v-if="isLogoKey(row.config_key) && model[row.config_key]" class="logo-preview">
                    <a-image :src="String(model[row.config_key])" :height="48" />
                  </div>
                </template>
                <div class="cfg-meta">
                  <span>{{ t('config.global.configKey') }}:{{ row.config_key }}</span>
                  <span>{{ t('config.global.valueType') }}:{{ VALUE_TYPE_TEXT[row.value_type] ?? row.value_type }}</span>
                  <span v-if="row.remark">{{ t('common.remark') }}:{{ t('config.global.item.remark.' + row.config_key, row.remark) }}</span>
                </div>
              </a-form-item>
            </a-form>
          </a-tab-pane>
        </a-tabs>
      </a-spin>
    </a-card>
  </PageContainer>
</template>

<style scoped lang="less">
.cfg-meta {
  display: flex;
  gap: 16px;
  margin-top: 4px;
  font-size: 12px;
  color: var(--mtrip-text-aux);
}

.logo-preview {
  margin-top: 8px;
  padding: 8px;
  display: inline-block;
  border-radius: 4px;
  background: var(--mtrip-bg-page);
}
</style>

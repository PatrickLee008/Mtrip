<script setup lang="ts">
/**
 * 酒店资料 · 附加服务页签(视图 + 编辑态)
 *
 * 服务项固定 7 个(早餐 / 机场接送 / SPA / 洗衣 / 客房服务 / 加床 / 延迟退房),商户逐项开关、填价格、
 * 选计价方式(按人 / 按晚 / 按间,可多选,金额 = 单价 × 选中维度的乘积;都不选 = 按次收一次)。
 * 配置随物业资料一起提交审核、审核通过后对住客生效;规则唯一实现是后端 shared `HotelAddons`。
 *
 * 契约与其它页签一致:modelValue / editing / disabled + editRequested。
 */
import { computed } from 'vue';
import { EditOutlined } from '@ant-design/icons-vue';
import { useI18n } from 'vue-i18n';
import { ADDON_KEYS, ADDON_UNITS, type AddonUnit, type PropertyAddon } from '@/api/properties';

const props = defineProps<{
  modelValue: PropertyAddon[];
  editing?: boolean;
  disabled?: boolean;
}>();
const emit = defineEmits<{
  'update:modelValue': [value: PropertyAddon[]];
  editRequested: [];
}>();
const { t } = useI18n();

/** 固定 7 行,接口缺的项补成停用,顺序以 ADDON_KEYS 为准 */
const rows = computed<PropertyAddon[]>(() => ADDON_KEYS.map((key) => {
  const row = props.modelValue.find((item) => item.key === key);
  return row ? { ...row, units: [...row.units] } : { key, enabled: false, price: 0, units: [], description: '' };
}));
const enabledCount = computed(() => rows.value.filter((row) => row.enabled).length);
// 附加服务统一以 MMK 标价，不继承历史房型的币种。
const currency = 'MMK';

function patch(key: string, value: Partial<PropertyAddon>): void {
  emit('update:modelValue', rows.value.map((row) => (row.key === key ? { ...row, ...value } : row)));
}

/** 多选结果按固定顺序(人 → 晚 → 间)存,与后端归一化一致 */
function setUnits(key: string, value: unknown): void {
  const picked = Array.isArray(value) ? value.map(String) : [];
  patch(key, { units: ADDON_UNITS.filter((unit) => picked.includes(unit)) });
}

function unitsLabel(units: AddonUnit[]): string {
  return units.length ? units.map((unit) => t(`properties.profile.addonsTab.units.${unit}`)).join(' × ') : t('properties.profile.addonsTab.perTime');
}

const priceFormat = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
</script>

<template>
  <section class="ad-panel">
    <header class="panel-head">
      <h2>{{ t('properties.profile.addons') }}</h2>
      <span class="ad-count">{{ t('properties.profile.addonsTab.enabledCount', { count: enabledCount, total: rows.length }) }}</span>
      <button v-if="!editing" v-perm="['mch:properties:profile-edit', 'mch:properties:profile-submit']" type="button" class="mtrip-edit-pill" :disabled="disabled" @click="emit('editRequested')"><EditOutlined />{{ t('common.edit') }}</button>
    </header>
    <p class="ad-hint">{{ t('properties.profile.addonsTab.hint') }}</p>

    <div class="ad-list">
      <article v-for="row in rows" :key="row.key" :class="['ad-card', { inactive: !row.enabled }]">
        <div class="ad-head">
          <h3>{{ t(`properties.profile.addonsTab.items.${row.key}`) }}</h3>
          <a-switch v-if="editing" :checked="row.enabled" :aria-label="t(`properties.profile.addonsTab.items.${row.key}`)"
            @change="patch(row.key, { enabled: Boolean($event) })" />
          <span v-else class="ad-status">{{ t(row.enabled ? 'properties.profile.addonsTab.on' : 'properties.profile.addonsTab.off') }}</span>
        </div>

        <div v-if="editing" class="ad-fields">
          <label class="ad-field" :for="'addon-price-' + row.key">
            <span class="ad-label"><span class="required" aria-hidden="true">*</span>{{ t('properties.profile.addonsTab.price') }}</span>
            <span class="ad-money">
              <a-input-number :id="'addon-price-' + row.key" :value="row.price" :min="0" :max="99999999.99" :precision="2"
                :bordered="false" :controls="false" :disabled="!row.enabled" :aria-required="row.enabled"
                inputmode="decimal" @update:value="patch(row.key, { price: Number($event || 0) })" />
              <span class="ad-currency">{{ currency }}</span>
            </span>
          </label>
          <div class="ad-field ad-pricing" role="group" :aria-labelledby="'addon-pricing-' + row.key">
            <span :id="'addon-pricing-' + row.key" class="ad-label">{{ t('properties.profile.addonsTab.pricing') }}</span>
            <a-checkbox-group :value="row.units" :disabled="!row.enabled" @update:value="setUnits(row.key, $event)">
              <a-checkbox v-for="unit in ADDON_UNITS" :key="unit" :value="unit">{{ t(`properties.profile.addonsTab.units.${unit}`) }}</a-checkbox>
            </a-checkbox-group>
          </div>
          <label class="ad-field ad-description">
            <span class="ad-label">{{ t('properties.profile.addonsTab.description') }}</span>
            <a-input :value="row.description" :maxlength="200" :disabled="!row.enabled" @update:value="patch(row.key, { description: String($event || '') })" />
          </label>
        </div>
        <template v-else>
          <div class="ad-summary">
            <strong>{{ row.enabled ? priceFormat.format(row.price) + ' ' + currency : '—' }}</strong>
            <span v-if="row.enabled">{{ unitsLabel(row.units) }}</span>
          </div>
          <p v-if="row.description" class="ad-note">{{ row.description }}</p>
        </template>
      </article>
    </div>
    <p class="ad-help">{{ t('properties.profile.addonsTab.pricingHint') }}</p>
  </section>
</template>

<style scoped lang="less">
.ad-panel {
  margin-bottom: 20px;
  padding: 20px;
  border: 1px solid var(--profile-border);
  border-radius: 10px;
  background: #fff;
  box-shadow: var(--mtrip-shadow-card);
}
.panel-head, .ad-head, .ad-field, .ad-summary { display: flex; align-items: center; gap: 8px; }
.panel-head { flex-wrap: wrap; }
.panel-head h2, .ad-head h3 { margin: 0; font-size: 14px; line-height: 22px; font-weight: 700; }
.panel-head button { margin-left: auto; }
.ad-count, .ad-status { padding: 2px 10px; border-radius: 16px; color: #8728b9; background: #f6edff; font-size: 12px; font-weight: 600; }
.ad-hint, .ad-help, .ad-note { margin: 0; color: #697386; line-height: 1.5; }
.ad-hint { margin: 8px 0 16px; padding-bottom: 10px; border-bottom: 1px solid var(--mtrip-border); font-size: 14px; }
.ad-help { margin-top: 16px; font-size: 12px; }
.ad-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; }
.ad-card { container-type: inline-size; padding: 16px; border: 1px solid var(--profile-primary); border-radius: 10px; }
.ad-card.inactive { border-color: var(--mtrip-border); }
.inactive .ad-status { color: #667085; background: #f1f3f6; }
.ad-head, .ad-summary { justify-content: space-between; }
.ad-head h3 { font-weight: 600; }
.ad-head :deep(.ant-switch-checked) { background: var(--profile-primary); }
.ad-fields { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 12px 24px; margin-top: 12px; }
.ad-field { min-width: 0; font-size: 12px; }
.ad-label { flex: none; color: #697080; }
.ad-label::after { content: ' :'; }
.required { margin-right: 4px; color: var(--mtrip-danger); }
.inactive .required { visibility: hidden; }
.ad-pricing :deep(.ant-checkbox-group) { display: flex; gap: 12px; flex-wrap: wrap; }
.ad-pricing :deep(.ant-checkbox-wrapper) { margin: 0; font-size: 12px; white-space: nowrap; }
.ad-pricing :deep(.ant-checkbox + span) { padding: 0 0 0 5px; }
.ad-description { grid-column: 1 / -1; }
.ad-description :deep(.ant-input) { flex: 1; min-width: 0; min-height: 32px !important; }
.ad-card:not(.inactive) .ad-description :deep(.ant-input) { background: white !important; }
.ad-summary { flex-wrap: wrap; margin-top: 12px; color: var(--mtrip-text-secondary); font-size: 12px; }
.ad-summary strong { color: var(--profile-text); font-size: 14px; font-variant-numeric: tabular-nums; }
.ad-note { margin-top: 8px; overflow-wrap: anywhere; font-size: 13px; }

/* 由外层控制完整边框和焦点环，金额与币种之间只有一条直线。 */
.ad-money {
  display: flex;
  flex: 1;
  min-width: 0;
  height: 32px;
  border: 1px solid #d5d9e2;
  border-radius: 8px;
  background: white;
  overflow: hidden;
  cursor: text;
  transition: border-color .15s, box-shadow .15s;
}
.ad-money :deep(.ant-input-number) {
  flex: 1;
  min-width: 0;
  min-height: 0 !important;
  border: 0;
  border-radius: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
}
.ad-money :deep(.ant-input-number-input) { height: 30px !important; padding: 0 8px; font-variant-numeric: tabular-nums; }
.ad-currency { display: grid; place-items: center; flex: 0 0 48px; border-left: 1px solid #d5d9e2; font-weight: 600; }
.ad-card:not(.inactive) .ad-money:hover { border-color: #94a3b8; }
.ad-card:not(.inactive) .ad-money:focus-within { border-color: var(--profile-primary); box-shadow: 0 0 0 3px var(--mtrip-primary-ring); }
.inactive .ad-money :deep(.ant-input-number-input) { color: #8891a2; }
.inactive .ad-money { color: #8891a2; background: var(--mtrip-bg-soft); cursor: not-allowed; }

@container (max-width: 526px) {
  .ad-fields { grid-template-columns: minmax(0, 1fr); }
}
@container (max-width: 390px) {
  .ad-field { align-items: stretch; flex-direction: column; gap: 6px; }
  .ad-money, .ad-description :deep(.ant-input) { flex: none; }
  .ad-label::after { content: none; }
}
@media (max-width: 1110px) { .ad-list { grid-template-columns: 1fr; gap: 16px; } }
@media (max-width: 600px) {
  .ad-panel, .ad-card { padding: 14px; }
  .ad-hint { font-size: 13px; }
  .ad-list { gap: 12px; }
}
</style>

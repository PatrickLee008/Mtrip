<script setup lang="ts">
import { computed, h, reactive, ref } from 'vue';
import { message } from 'ant-design-vue';
import { DeleteFilled, EditOutlined, PlusOutlined } from '@ant-design/icons-vue';
import HotelAmenityList from './HotelAmenityList.vue';
import { iconComponents, iconFor } from './amenityIcons';
import { useI18n } from 'vue-i18n';
import type { AmenityCategory, PropertyAmenity } from '@/api/properties';

const props = defineProps<{
  modelValue: PropertyAmenity[];
  editing?: boolean;
  disabled?: boolean;
}>();
const emit = defineEmits<{
  'update:modelValue': [value: PropertyAmenity[]];
  editRequested: [];
}>();
const { t } = useI18n();

const categoryKeys: AmenityCategory[] = ['essential', 'reception', 'dining', 'tags'];
const iconOptions = computed(() => Object.keys(iconComponents).map((key) => ({
  key,
  label: t(`properties.profile.amenityIcons.${key}`),
})));
const groups = computed(() => categoryKeys.map((key) => ({
  key,
  label: t(`properties.profile.amenityGroups.${key}`),
  items: props.modelValue.filter((item) => item.category === key),
})));
const amenityGroups = computed(() => groups.value.filter((group) => group.key !== 'tags'));
const tagGroup = computed(() => groups.value.find((group) => group.key === 'tags')!);
/** 图标下拉:选中项按稿面只显示图标(居中),下拉列表里再带名称 */
const iconSelectOptions = computed(() => iconOptions.value.map((option) => ({ value: option.key, label: h(iconFor(option.key)) })));
const modalOpen = ref(false);
const editingId = ref('');
const amenityForm = reactive<PropertyAmenity>(emptyAmenity('essential'));

function emptyAmenity(category: AmenityCategory): PropertyAmenity {
  return { id: '', category, name: '', icon: 'sparkles', description: '', enabled: true, highlighted: true };
}

function count(group: AmenityCategory, key: 'enabled' | 'highlighted'): number {
  return props.modelValue.filter((item) => item.category === group && item[key]).length;
}

function emitItems(items: PropertyAmenity[]): void {
  emit('update:modelValue', items.map((item) => ({ ...item })));
}

function openCreate(category: AmenityCategory): void {
  editingId.value = '';
  Object.assign(amenityForm, emptyAmenity(category));
  modalOpen.value = true;
}

function openEdit(item: PropertyAmenity): void {
  editingId.value = item.id;
  Object.assign(amenityForm, item);
  modalOpen.value = true;
}

function saveAmenity(): void {
  const name = amenityForm.name.trim();
  if (!name) {
    message.warning(t('properties.profile.amenityNameRequired'));
    return;
  }
  const duplicate = props.modelValue.some((item) => item.id !== editingId.value
    && item.category === amenityForm.category && item.name.trim().toLowerCase() === name.toLowerCase());
  if (duplicate) {
    message.warning(t('properties.profile.amenityDuplicate'));
    return;
  }
  const current = props.modelValue.find((item) => item.id === editingId.value);
  const existingEnabled = count(amenityForm.category, 'enabled') - (current?.enabled ? 1 : 0);
  const existingHighlighted = count(amenityForm.category, 'highlighted') - (current?.highlighted ? 1 : 0);
  if ((amenityForm.enabled && existingEnabled >= 5) || (amenityForm.highlighted && existingHighlighted >= 5)) {
    message.warning(t('properties.profile.amenityLimitReached'));
    return;
  }
  const item: PropertyAmenity = {
    ...amenityForm,
    id: editingId.value || `amenity-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    description: amenityForm.description.trim(),
    highlighted: amenityForm.enabled && amenityForm.highlighted,
  };
  const items = editingId.value
    ? props.modelValue.map((current) => current.id === editingId.value ? item : current)
    : [...props.modelValue, item];
  emitItems(items);
  modalOpen.value = false;
}

function removeAmenity(item: PropertyAmenity): void {
  emitItems(props.modelValue.filter((current) => current.id !== item.id));
}

function changeFlag(item: PropertyAmenity, key: 'enabled' | 'highlighted', checkedValue: boolean | string | number): void {
  const checked = Boolean(checkedValue);
  if (checked && key === 'highlighted' && !item.enabled) {
    message.warning(t('properties.profile.enableBeforeHighlight'));
    return;
  }
  if (checked && count(item.category, key) >= 5) {
    message.warning(t('properties.profile.amenityLimitReached'));
    return;
  }
  emitItems(props.modelValue.map((current) => current.id === item.id
    ? { ...current, [key]: checked, ...(key === 'enabled' && !checked ? { highlighted: false } : {}) }
    : current));
}

function changeModalEnabled(checkedValue: boolean | string | number): void {
  amenityForm.enabled = Boolean(checkedValue);
  if (!amenityForm.enabled) amenityForm.highlighted = false;
}
</script>

<template>
  <template v-if="!editing">
    <section class="amenities-panel">
      <div class="panel-head">
        <h2>{{ t('properties.profile.amenities') }}</h2>
        <button v-perm="['mch:properties:profile-edit', 'mch:properties:profile-submit']" type="button" class="mtrip-edit-pill" :disabled="disabled" @click="emit('editRequested')"><EditOutlined />{{ t('common.edit') }}</button>
      </div>
      <template v-if="amenityGroups.some((group) => group.items.length)">
        <div v-for="group in amenityGroups" :key="group.key" class="view-group">
          <h3>{{ group.label }}</h3>
          <HotelAmenityList v-if="group.items.length" :items="group.items" />
          <p v-else class="empty-row">{{ t('properties.profile.noAmenitiesInGroup') }}</p>
        </div>
      </template>
      <p v-else class="empty-row">{{ t('properties.profile.noAmenities') }}</p>
    </section>

    <section class="amenities-panel tags-panel">
      <div class="panel-head">
        <h2>{{ tagGroup.label }}</h2>
        <button v-perm="['mch:properties:profile-edit', 'mch:properties:profile-submit']" type="button" class="mtrip-edit-pill" :disabled="disabled" @click="emit('editRequested')"><EditOutlined />{{ t('common.edit') }}</button>
      </div>
      <HotelAmenityList v-if="tagGroup.items.length" :items="tagGroup.items" tags />
      <p v-else class="empty-row">{{ t('properties.profile.noHotelTags') }}</p>
    </section>
  </template>

  <template v-else>
    <section v-for="group in groups" :key="group.key" class="amenity-edit-section">
      <div class="edit-section-head">
        <h2>{{ group.label }} <em>{{ t('properties.profile.amenityLimit', { active: count(group.key, 'enabled'), highlight: count(group.key, 'highlighted') }) }}</em></h2>
        <div><a-button type="primary" @click="openCreate(group.key)"><PlusOutlined />{{ t('properties.profile.addNewAmenity') }}</a-button><span>⌄</span></div>
      </div>
      <div v-if="group.items.length" :class="['amenity-edit-grid', { 'tag-edit-grid': group.key === 'tags' }]">
        <article v-for="item in group.items" :key="item.id" :class="['amenity-edit-card', { muted: !item.enabled }]">
          <div class="card-tools">
            <button type="button" :aria-label="t('common.edit')" @click="openEdit(item)"><EditOutlined /></button>
            <button type="button" :aria-label="t('common.delete')" @click="removeAmenity(item)"><DeleteFilled /></button>
          </div>
          <div class="card-identity">
            <component :is="iconFor(item.icon)" class="amenity-icon" />
            <strong :title="item.name">{{ item.name }}</strong>
          </div>
          <div class="card-switch"><span>{{ t('properties.profile.amenityStatus') }}</span><a-switch :checked="item.enabled" @change="changeFlag(item, 'enabled', $event)" /></div>
          <div class="card-switch"><span>{{ t('properties.profile.addHighlight') }}</span><a-switch :checked="item.highlighted" :disabled="!item.enabled" @change="changeFlag(item, 'highlighted', $event)" /></div>
        </article>
      </div>
      <p v-else class="empty-row edit-empty">{{ t('properties.profile.noAmenitiesInGroup') }}</p>
    </section>
  </template>

  <a-modal v-model:open="modalOpen" :footer="null" width="980px">
    <template #title><span class="mtrip-modal-title">{{ t(editingId ? 'properties.profile.editAmenity' : 'properties.profile.createAmenity', { category: t(`properties.profile.amenityModalGroups.${amenityForm.category}`) }) }}</span></template>
    <div class="modal-switches">
      <label><span>{{ t('properties.profile.amenityStatus') }}</span><a-switch :checked="amenityForm.enabled" @change="changeModalEnabled" /></label>
      <label><span>{{ t('properties.profile.addHighlight') }}</span><a-switch v-model:checked="amenityForm.highlighted" :disabled="!amenityForm.enabled" /></label>
    </div>
    <a-form layout="vertical" class="amenity-form">
      <a-form-item :label="t('properties.profile.amenityIcon')">
        <a-select v-model:value="amenityForm.icon" class="amenity-icon-select" :options="iconSelectOptions" :dropdown-match-select-width="false">
          <template #option="{ value }"><component :is="iconFor(value)" /> {{ t(`properties.profile.amenityIcons.${value}`) }}</template>
        </a-select>
      </a-form-item>
      <a-form-item :label="t('properties.profile.amenityName')" required><a-input v-model:value="amenityForm.name" :maxlength="80" /></a-form-item>
      <a-form-item v-if="amenityForm.category === 'tags'" :label="t('properties.profile.tagDescription')"><a-input v-model:value="amenityForm.description" :maxlength="160" /></a-form-item>
    </a-form>
    <div class="modal-actions"><a-button @click="modalOpen = false">{{ t('common.cancel') }}</a-button><a-button type="primary" @click="saveAmenity">{{ t(editingId ? 'properties.profile.saveAmenity' : 'properties.profile.createNow') }} →</a-button></div>
  </a-modal>
</template>

<style scoped lang="less">
.amenities-panel, .amenity-edit-section { margin-bottom: 16px; padding: 15px 16px; border: 1px solid #e9ebf2; border-radius: 10px; background: #fff; box-shadow: 0 2px 6px rgb(24 27 42 / 3%); }
.panel-head, .edit-section-head, .card-tools, .card-switch, .modal-switches label, .modal-actions { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
.panel-head { min-height: 32px; padding-bottom: 10px; border-bottom: 1px solid #eef0f4; }
.panel-head h2, .edit-section-head h2 { margin: 0; font-size: 14px; line-height: 22px; }
.view-group { padding-top: 16px; }.view-group h3 { margin: 0 0 12px; color: rgb(25 26 37 / 50%); font-size: 16px; font-weight: 500; }
.amenity-edit-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }.tag-edit-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.tags-panel { margin-top: 18px; }
.empty-row { margin: 14px 0 0; color: #a5a8b1; font-size: 12px; }.edit-empty { padding-bottom: 4px; }
.edit-section-head { padding-bottom: 12px; border-bottom: 1px solid #edf0f4; }.edit-section-head h2 { display: flex; align-items: center; gap: 12px; }.edit-section-head em { color: #c87542; font-size: 11px; font-style: normal; font-weight: 600; }.edit-section-head > div { display: flex; align-items: center; gap: 20px; color: #9699a4; }
/* Figma 743:4446 的编辑和删除按钮位于卡片两角，不额外占用一行。 */
.amenity-edit-grid { margin-top: 16px; }
.amenity-edit-card { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; padding: 0 0 24px; overflow: hidden; border: 1.5px solid #4169ed; border-radius: 8px; background: #fff; }
.amenity-edit-card.muted { border-color: #e1e4ec; }
.card-tools { position: absolute; inset: 0 0 auto; justify-content: space-between; }
.card-tools button { display: grid; padding: 12px; border: 0; background: transparent; color: #bb4d00; cursor: pointer; place-items: center; }
.card-tools button:last-child { color: #ff303f; }
.card-tools :deep(svg) { font-size: 24px; }
.card-identity { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 24px 0; border-bottom: 1px solid #e2e8f0; justify-items: center; color: #204dda; text-align: center; }
.card-identity .amenity-icon { display: inline-flex; font-size: 36px; }
.card-identity strong { max-width: calc(100% - 32px); overflow: hidden; font-size: 24px; font-weight: 600; line-height: 36px; letter-spacing: 0.14px; text-overflow: ellipsis; white-space: nowrap; }
.card-switch { padding: 0 16px; color: #1b1d30; font-size: 16px; font-weight: 600; }
/* 开关行按稿(Figma 869:12478):Amenity Status 与 Add Highlight **同一行左右分列**,中间 1px 竖分隔 */
.modal-switches { display: flex; gap: 24px; align-items: center; margin: -8px 0 20px; padding: 3px 0 16px; border-bottom: 1px solid #eceef3; }
.modal-switches label { flex: 1; color: #1b1d30; font-size: 16px; font-weight: 600; }
/* 中间那根竖线两侧要各留 24:label 用 space-between 时开关是贴右的,只加 padding-left 会让线紧贴开关(用户截图报的缺陷) */
.modal-switches label + label { padding-left: 24px; border-left: 1px solid #eceef3; }
.amenity-form :deep(.ant-form-item-label > label) { color: #686c78; font-size: 12px; font-weight: 600; }
.amenity-form :deep(.ant-select) { width: 100%; }
/* 图标下拉:稿面是一只 **60 高**的框,选中项**只显示图标**(32px 居中、主色),右侧才是 chevron */
.amenity-form :deep(.ant-input) { height: 44px !important; min-height: 44px !important; border-radius: 8px; }
.amenity-icon-select :deep(.ant-select-selector) {
  display: flex;
  height: 60px !important;
  min-height: 60px !important;
  align-items: center;
  justify-content: center;
  border-color: #e2e8f0 !important;
  border-radius: 8px !important;
  background: #fff !important;
}
.amenity-icon-select :deep(.ant-select-selection-item) { display: flex; align-items: center; justify-content: center; color: #4d6cf4 !important; font-size: 32px !important; line-height: 1 !important; }
.modal-actions { justify-content: flex-end; padding-top: 10px; border-top: 1px solid #eceef3; }
@media (max-width: 900px) { .amenity-edit-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 600px) { .amenity-edit-grid { grid-template-columns: 1fr; }.edit-section-head { align-items: flex-start; flex-direction: column; }.edit-section-head > div { width: 100%; justify-content: space-between; }.modal-switches { gap: 0; align-items: stretch; flex-direction: column; }.modal-switches label + label { padding: 12px 0 0; border-top: 1px solid #eceef3; border-left: 0; } }
</style>

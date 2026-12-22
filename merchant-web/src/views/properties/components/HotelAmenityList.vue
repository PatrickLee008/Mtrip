<script setup lang="ts">
import { StarFilled, StarOutlined } from '@ant-design/icons-vue';
import { useI18n } from 'vue-i18n';
import type { PropertyAmenity } from '@/api/properties';
import { iconFor } from './amenityIcons';

defineProps<{ items: PropertyAmenity[]; tags?: boolean }>();
const { t } = useI18n();
</script>

<template>
  <div :class="tags ? 'tag-grid' : 'view-grid'">
    <article v-for="item in items" :key="item.id" :class="tags ? 'tag-card' : 'view-amenity'">
      <component :is="iconFor(item.icon)" />
      <div v-if="tags"><strong>{{ item.name }}</strong><small>{{ item.description || t('properties.profile.noTagDescription') }}</small></div>
      <span v-else>{{ item.name }}</span>
      <i class="flags">
        <StarFilled v-if="item.highlighted" class="on" />
        <StarOutlined v-else class="off" />
        <i :class="{ inactive: !item.enabled }" />
      </i>
    </article>
  </div>
</template>

<style scoped lang="less">
.view-grid, .tag-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }.tag-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
/* 设施胶囊(Figma EL-802870b8):padding 12x16 / gap 16 / 圆角 32 / 白底 1px #E2E8F0;名称 600/16 主色(字距 .0088em) */
.view-amenity, .tag-card { position: relative; display: flex; align-items: center; gap: 16px; padding: 12px 16px; border: 1px solid #e2e8f0; border-radius: 32px; background: #fefefe; color: #4d6cf4; font-size: 16px; font-weight: 600; letter-spacing: .0088em; }
.view-amenity > .anticon, .tag-card > .anticon { flex: 0 0 auto; }.view-amenity > svg, .view-amenity > .anticon { font-size: 24px; }.view-amenity > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* 行尾「星 + 状态点」(Figma EL-235879b0:row gap 8;星 12x12 —— 加亮=实心主色、未加亮=描边灰;点 12x12 绿 #00A63E / 停用红 #EC1317) */
.flags { display: inline-flex; flex: 0 0 auto; align-items: center; gap: 8px; margin-left: auto; }
.flags > .on, .flags > .off { font-size: 12px; }.flags > .on { color: #4d6cf4; }.flags > .off { color: #a5a8b1; }
.flags > i { width: 12px; height: 12px; border-radius: 50%; background: #00a63e; }
.flags > i.inactive { background: #ec1317; }
/* 标签卡(Figma EL-2deb2dc1):padding 16 / gap 16 / 高 84 / 圆角 32 / 白底 1px 边 + 0 1 2 阴影 */
.tag-card { min-height: 84px; border-radius: 32px; box-shadow: 0 1px 2px rgb(0 0 0 / 8%); }
.tag-card > svg, .tag-card > .anticon { font-size: 40px; opacity: .18; }
.tag-card div { display: grid; flex: 1; gap: 2px; min-width: 0; }
.tag-card strong { overflow: hidden; font-size: 16px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.tag-card small { overflow: hidden; color: rgb(25 26 37 / 50%); font-size: 14px; font-weight: 400; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 900px) { .view-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 600px) { .view-grid, .tag-grid { grid-template-columns: 1fr; } }
</style>

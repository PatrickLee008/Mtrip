<template>
  <div class="snapshot">
    <header class="room-title">
      <h2>
        {{ room.room_name }}
        <span v-if="room.status" :class="['sale-dot', { active: room.status === 1 }]" role="img"
          :title="saleLabel" :aria-label="saleLabel" />
      </h2>
      <strong>{{ Number(room.base_price || 0).toLocaleString() }} {{ room.currency }} <small>/ {{ tr('night', '晚') }}</small></strong>
    </header>
    <section>
      <div class="gallery-head">
        <h3>{{ tr('Room Images Gallery', '房型图库') }}</h3>
        <span>{{ tr(photos.length === 1 ? '1 Photo Total' : `${photos.length} Photos Total`, `共 ${photos.length} 张照片`) }}</span>
      </div>
      <a-image-preview-group v-if="photos.length">
        <div class="gallery">
          <a-image v-for="(url, i) in photos" :key="i" :src="url" :alt="`${room.room_name} ${i + 1}`" />
        </div>
      </a-image-preview-group>
      <p v-else class="empty">{{ tr('No photos added', '暂无图片') }}</p>
    </section>
    <section class="room-info">
      <div>
        <h3>{{ tr('Room Specifications', '客房规格') }}</h3>
        <dl class="specs">
          <div v-for="[label, value] in specs" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></div>
        </dl>
      </div>
      <div>
        <h3>{{ tr('Room Amenities', '客房设施') }}</h3>
        <div v-if="room.facilities?.length" class="amenities">
          <span v-for="item in amenities" :key="item.key">
            <component :is="item.icon" :size="18" aria-hidden="true" />
            {{ item.label }}
          </span>
        </div>
        <p v-else class="empty">{{ tr('No amenities added', '暂无设施') }}</p>
      </div>
    </section>
    <section v-if="room.description">
      <h3>{{ tr('Room Description', '房型介绍') }}</h3>
      <p>{{ room.description }}</p>
    </section>
    <section v-if="room.video_url"><h3>{{ tr('Room Video', '客房视频') }}</h3><video :src="room.video_url" controls preload="metadata" /></section>
    <section v-if="room.panorama?.enabled && room.panorama.url"><h3>{{ tr('360° Room View', '360° 客房全景') }}</h3><RoomPanorama :src="room.panorama.url" :hint="tr('Drag to look around · Scroll to zoom', '拖动查看全景，滚动缩放')" :error-text="tr('Panorama could not be loaded', '全景加载失败')" /></section>
    <section v-if="room.vr_tour?.url"><h3>{{ tr('VR Tour', 'VR 导览') }}</h3><a-image v-if="room.vr_tour.cover" :src="room.vr_tour.cover" :width="240" /><p>{{ tr('External VR provider is not connected.', '外部 VR 服务商尚未接入。') }}</p><p class="url">{{ room.vr_tour.url }}</p></section>
    <section v-if="room.floor_plan?.enabled && room.floor_plan.image"><h3>{{ tr('3D Floor Plan', '交互平面图') }}</h3><p>{{ tr('Select a pin to explore the room.', '点击定位点查看客房细节。') }}</p><RoomFloorPlan :image="room.floor_plan.image" :hotspots="room.floor_plan.hotspots || []" :label="tr('Room floor plan', '客房平面图')" /></section>
    <section><h3>{{ tr('Policies & Additional Information', '政策及补充信息') }}</h3><div class="specs"><div><span>{{ t('rooms.fields.mealPlan') }}</span><strong>{{ mealLabel }}</strong></div><div><span>{{ t('rooms.fields.weekendPrice') }}</span><strong>{{ room.currency }} {{ room.weekend_price || room.base_price }}</strong></div><div><span>{{ t('rooms.fields.extraBedPrice') }}</span><strong>{{ room.currency }} {{ room.extra_bed_price || 0 }}</strong></div><div><span>{{ t('rooms.fields.roomCode') }}</span><strong>{{ room.room_code || '-' }}</strong></div></div><p>{{ room.refund_policy ? policyLabel : room.cancellation_policy || '-' }}</p><ul v-if="room.refund_policy?.ruleType === 2"><li v-for="rule in room.refund_policy.rules" :key="rule.hours_before">{{ tr('At least', '至少提前') }} {{ rule.hours_before }} {{ tr('hours: refund', '小时：退还') }} {{ rule.refund_rate }}%</li></ul><p>{{ room.refund_policy?.remark }}</p><p>{{ room.checkin_notes }}</p></section>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { AirVent, Bath, Blinds, CircleCheck, Coffee, CookingPot, Fence, Tv, Vault, WavesLadder, Wifi, Wind, Wine } from '@lucide/vue';
import type { MerchantRoom } from '@/api/rooms';
import { amenityLabels, areaLabel, bedLabel, useRoomText } from '../presentation';
import RoomPanorama from './RoomPanorama.vue';
import RoomFloorPlan from './RoomFloorPlan.vue';
const props = defineProps<{ room: Partial<MerchantRoom> }>(); const tr = useRoomText(); const { t } = useI18n();
const saleLabel = computed(() => t(props.room.status === 1 ? 'rooms.status.active' : 'rooms.status.inactive'));
const photos = computed(() => props.room.images?.length ? props.room.images : props.room.image_gallery?.map(item => item.url) ?? []);
const amenityIcons: Record<string, typeof Wifi> = {
  wifi: Wifi, WiFi: Wifi, air_conditioning: AirVent, tv: Tv, mini_bar: Wine, safe: Vault, balcony: Fence,
  bathtub: Bath, kitchenette: CookingPot, pool_access: WavesLadder, coffee_machine: Coffee, hair_dryer: Wind, blackout_curtains: Blinds,
};
const amenities = computed(() => (props.room.facilities ?? []).map(key => {
  const label = Object.prototype.hasOwnProperty.call(amenityLabels, key) ? amenityLabels[key] : undefined;
  const icon = Object.prototype.hasOwnProperty.call(amenityIcons, key) ? amenityIcons[key] : CircleCheck;
  return { key, icon, label: label ? tr(...label) : key };
}));
const specs = computed(() => [[tr('Max Guests', '最多入住人数'), String(props.room.max_guests || 0)], [tr('Room Size', '客房面积'), areaLabel(props.room)], [tr('Bedding Setup', '床型配置'), bedLabel(props.room)], [t('rooms.fields.bedroomCount'), String(props.room.bedroom_count || 1)], [tr('Room Quantity', '客房总数'), String(props.room.base_stock || 0)], [tr('Default Sellable Quota', '默认可售配额'), String(props.room.launch_stock || 0)], [tr('Breakfast Included', '包含早餐'), Number(props.room.breakfast) > 0 ? tr('Yes', '是') : tr('No', '否')], [t('rooms.fields.floorName'), props.room.floor_name || '-'], [t('rooms.fields.roomView'), props.room.room_view || '-'], [t('rooms.fields.smoking'), Number(props.room.smoking) === 1 ? t('rooms.fields.smokingAllowed') : t('rooms.fields.noSmoking')]]);
const mealLabel = computed(() => ({ room_only: t('rooms.meal.roomOnly'), breakfast: t('rooms.meal.breakfast'), half_board: t('rooms.meal.halfBoard'), full_board: t('rooms.meal.fullBoard'), all_inclusive: t('rooms.meal.allInclusive') }[props.room.meal_plan || ''] || props.room.meal_plan || '-'));
const policyLabel = computed(() => props.room.refund_policy?.ruleType === 1 ? tr('Free cancellation', '免费取消') : props.room.refund_policy?.ruleType === 3 ? tr('Non-refundable', '不可退款') : tr('Tiered cancellation policy', '阶梯退款政策'));
</script>
<style scoped>
.snapshot { color: #191a25; overflow-wrap: anywhere; }
.room-title, .gallery-head { display: flex; justify-content: space-between; align-items: center; gap: 16px; }
.room-title h2 { display: flex; align-items: center; gap: 16px; margin: 0; font-size: 28px; font-weight: 700; line-height: 42px; }
.sale-dot { width: 12px; height: 12px; border-radius: 50%; flex: none; background: #94a3b8; }
.sale-dot.active { background: #00bf54; box-shadow: 0 0 8px #00bf5480; }
.room-title strong { font-size: 24px; font-weight: 700; color: #4d6cf4; white-space: nowrap; }
.room-title small, .gallery-head span, .empty { font-size: 14px; font-weight: 500; color: #858993; }
section { border-top: 1px solid #e2e8f0; margin-top: 32px; padding-top: 32px; }
h3 { font-size: 16px; line-height: 24px; font-weight: 700; margin: 0 0 16px; }
.gallery-head { margin-bottom: 16px; }
.gallery-head h3 { margin: 0; }
.gallery { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.gallery :deep(.ant-image) { width: 100%; aspect-ratio: 388 / 220; border-radius: 12px; overflow: hidden; background: #f1f5f9; }
.gallery :deep(.ant-image-img) { display: block; width: 100%; height: 100%; object-fit: cover; }
.room-info { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 32px; }
.room-info > div { border: 1px solid #e2e8f0; padding: 20px; border-radius: 12px; }
.specs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; margin: 0; }
.specs span, dt { display: block; font-size: 12px; color: #757d90; margin-bottom: 4px; }
.specs strong, dd { font-size: 14px; font-weight: 600; margin: 0; }
.amenities { display: flex; gap: 12px; flex-wrap: wrap; }
.amenities > span { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: #f5f7ff; color: #344dc1; border-radius: 8px; }
.amenities svg { flex: none; }
.snapshot video { width: 100%; max-height: 400px; border-radius: 10px; }
p { white-space: pre-wrap; margin: 12px 0 0; }
.url { color: #757d90; }
@media (max-width: 840px) {
  .room-info { grid-template-columns: 1fr; gap: 16px; }
  .room-info > div { padding: 14px; }
}
@media (max-width: 650px) {
  .room-title { align-items: flex-start; flex-direction: column; gap: 4px; }
  .room-title h2 { font-size: 22px; line-height: 30px; }
  .room-title strong { font-size: 18px; }
  .gallery-head { flex-wrap: wrap; gap: 4px 12px; }
  .gallery { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .gallery :deep(.ant-image:only-child) { grid-column: 1/-1; }
  section { margin-top: 20px; padding-top: 20px; }
}
</style>

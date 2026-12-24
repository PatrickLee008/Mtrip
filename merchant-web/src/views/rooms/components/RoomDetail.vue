<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Modal, message } from 'ant-design-vue';
import { CopyOutlined, DeleteOutlined, DownOutlined, EditOutlined, PoweroffOutlined } from '@ant-design/icons-vue';
import { apiRoomCopy, apiRoomDelete, apiRoomDetail, apiRoomToggleStatus, apiRoomWithdraw, type RoomDetailResult } from '@/api/rooms';
import { useUserStore } from '@/stores/user';
import { useRoomText } from '../presentation';
import RoomSnapshot from './RoomSnapshot.vue';

const props = defineProps<{ id: number; propertyId?: number }>();
const emit = defineEmits<{ close: []; edit: [id: number, propertyId: number]; changed: []; deleted: [] }>();
const { t } = useI18n();
const tr = useRoomText();
const user = useUserStore();
const loading = ref(false);
const detail = ref<RoomDetailResult>();
const tab = ref('effective');
const latest = computed(() => detail.value?.latestRevision);
const room = computed(() => detail.value?.room);
const hasSubmitted = computed(() => latest.value != null && latest.value.status !== 2);
const canManage = computed(() => user.hasPerm('mch:rooms:add') || user.hasPerm('mch:rooms:delete')
  || (Boolean(room.value?.approved_version) && user.hasPerm('mch:rooms:status')));

function reviewLabel(status: number) {
  return [t('rooms.review.draft'), t('rooms.review.pending'), t('rooms.review.approved'), t('rooms.review.rejected'), t('rooms.review.withdrawn')][status] || '-';
}

async function load() {
  loading.value = true;
  try {
    detail.value = await apiRoomDetail(props.id, props.propertyId);
    tab.value = !detail.value.room.approved_version && hasSubmitted.value ? 'submitted' : 'effective';
  } finally {
    loading.value = false;
  }
}

async function withdraw() {
  if (!latest.value || !room.value) return;
  await apiRoomWithdraw(latest.value.id, room.value.property_id);
  await load();
  emit('changed');
}

async function copyRoom() {
  if (!room.value) return;
  const { id, property_id } = room.value;
  const result = await apiRoomCopy(id, property_id);
  message.success(t('rooms.messages.copied'));
  emit('changed');
  emit('edit', result.id, property_id);
}

async function toggleRoom() {
  if (!room.value) return;
  const current = room.value;
  const result = await apiRoomToggleStatus(current.id, current.property_id);
  current.status = result.status;
  emit('changed');
}

function removeRoom() {
  if (!room.value) return;
  const { id, property_id, room_name } = room.value;
  Modal.confirm({
    title: t('rooms.actions.deleteConfirm'), content: room_name, okType: 'danger',
    onOk: async () => {
      const result = await apiRoomDelete(id, property_id);
      message.success(result.reviewRequired ? t('rooms.messages.deleteSubmitted') : t('rooms.messages.deleted'));
      emit('deleted');
    },
  });
}
onMounted(load);
</script>

<template>
  <a-modal :open="true" centered :width="1260" :closable="false" class="room-detail-modal"
    :title="t('rooms.detail.title')" @cancel="emit('close')">
    <a-spin :spinning="loading">
      <div v-if="detail && room" :key="tab" class="detail-scroll" tabindex="0">
        <a-alert v-if="latest?.status === 3" type="error" :message="latest.reject_reason" show-icon />
        <a-alert v-if="latest?.status === 1" :message="t('rooms.detail.pendingTip')" type="info" show-icon />
        <RoomSnapshot v-if="tab === 'effective'" :room="{ ...room, refund_policy: room.refund_policy?.ruleType ? room.refund_policy : detail.currentRefundPolicy }" />
        <RoomSnapshot v-else-if="tab === 'submitted' && latest" :room="latest.payload" />
        <template v-else>
          <h2>{{ t('rooms.detail.history') }}</h2>
          <a-empty v-if="!detail.history.length" />
          <a-collapse v-else>
            <a-collapse-panel v-for="item in detail.history" :key="item.id"
              :header="[`v${item.version}`, reviewLabel(item.status), item.action === 'delete' && t('rooms.review.deleteRequest'), item.submitted_at].filter(Boolean).join(' · ')">
              <p>{{ item.reject_reason || item.review_remark }}</p>
              <RoomSnapshot :room="item.payload" />
            </a-collapse-panel>
          </a-collapse>
        </template>
      </div>
      <a-result v-else-if="!loading" status="error" :title="tr('Unable to load room', '无法加载房型')">
        <template #extra><a-button @click="load">{{ tr('Retry', '重试') }}</a-button></template>
      </a-result>
    </a-spin>
    <template #footer>
      <div class="detail-footer">
        <div v-if="room" class="version-controls">
          <a-select v-model:value="tab" :aria-label="tr('Room version', '房型版本')">
            <a-select-option v-if="room.approved_version || !hasSubmitted" value="effective">{{ room.approved_version ? t('rooms.detail.effective') : t('rooms.review.draft') }}</a-select-option>
            <a-select-option v-if="hasSubmitted" value="submitted">{{ t('rooms.detail.submitted') }}</a-select-option>
            <a-select-option value="history">{{ t('rooms.detail.history') }}</a-select-option>
          </a-select>
          <a-tag>{{ reviewLabel(latest?.status ?? (room.approved_version ? 2 : 0)) }}</a-tag>
        </div>
        <div class="detail-buttons">
          <a-dropdown v-if="room && canManage && tab !== 'history'" :trigger="['click']" placement="topRight">
            <a-button>{{ tr('Actions', '更多操作') }} <DownOutlined /></a-button>
            <template #overlay>
              <a-menu>
                <a-menu-item v-perm="'mch:rooms:add'" @click="copyRoom"><CopyOutlined /> {{ tr('Copy as Draft', '复制为草稿') }}</a-menu-item>
                <a-menu-item v-if="room.approved_version > 0" v-perm="'mch:rooms:status'" @click="toggleRoom"><PoweroffOutlined /> {{ room.status === 1 ? tr('Deactivate', '停用') : tr('Activate', '启用') }}</a-menu-item>
                <a-menu-item v-perm="'mch:rooms:delete'" danger @click="removeRoom"><DeleteOutlined /> {{ tr('Delete / Request Delisting', '删除 / 申请下线') }}</a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
          <a-button @click="emit('close')">{{ tr('Close', '关闭') }}</a-button>
          <template v-if="room && tab !== 'history'">
            <a-button v-if="latest?.status === 1" v-perm="'mch:rooms:edit'" @click="withdraw">{{ t('rooms.actions.withdraw') }}</a-button>
            <a-button v-else v-perm="'mch:rooms:edit'" type="primary" @click="emit('edit', room.id, room.property_id)"><EditOutlined />{{ tr('Edit Room', '编辑客房') }}</a-button>
          </template>
        </div>
      </div>
    </template>
  </a-modal>
</template>

<style lang="less">
.room-detail-modal {
  .ant-modal-header { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .ant-modal-content { overflow: hidden; padding: 0; border: 1px solid #e2e8f0; border-radius: 16px; box-shadow: 0 4px 20px #0f172a1a; }
  .ant-modal-body { min-height: 100px; }
  .detail-scroll { max-height: min(700px, calc(100dvh - 150px)); overflow: auto; padding: 32px; }
  .detail-scroll > .ant-alert { margin-bottom: 20px; }
  .ant-modal-footer { margin: 0; padding: 16px 32px; border-top: 1px solid #e2e8f0; }
  .detail-footer, .version-controls, .detail-buttons { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .version-controls .ant-select { width: 220px; text-align: left; }
  .detail-buttons { margin-left: auto; justify-content: flex-end; }
  .detail-buttons .ant-btn { margin-inline-start: 0 !important; height: 40px; border-radius: 8px; font-weight: 600; }
  @media (max-width: 760px) {
    .detail-scroll { padding: 16px; max-height: calc(100dvh - 210px); }
    .ant-modal-footer { padding: 12px 16px; }
    .version-controls { width: 100%; }
    .version-controls .ant-select { flex: 1; min-width: 0; }
    .detail-buttons { gap: 6px; }
    .detail-buttons .ant-btn { font-size: 12px; padding-inline: 8px; }
  }
}
</style>

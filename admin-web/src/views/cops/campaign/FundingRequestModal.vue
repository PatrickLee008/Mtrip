<script setup lang="ts">
import { ref, watch } from 'vue';
import { message } from 'ant-design-vue';
import { useI18n } from 'vue-i18n';
import { apiCampaignFundingRequest } from '@/api/cops';

const props = defineProps<{
  target: { type: 'campaign' | 'coupon' | 'longstay'; id: number; title: string } | null;
}>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const amount = ref<number>();
const reason = ref('');
const saving = ref(false);
watch(() => props.target, () => {
  amount.value = undefined;
  reason.value = '';
});
async function submit(): Promise<void> {
  if (!props.target || !amount.value || !reason.value.trim() || saving.value) return;
  saving.value = true;
  try {
    await apiCampaignFundingRequest(props.target.type, props.target.id, amount.value, reason.value.trim());
    emit('close');
    message.success(t('common.opSuccess'));
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <a-modal :open="target !== null" :title="t('marketing.campaignFunding.request')" :confirm-loading="saving"
           :ok-button-props="{ disabled: !amount || !reason.trim() }" :closable="!saving"
           :mask-closable="!saving" @cancel="!saving && $emit('close')" @ok="submit">
    <p>{{ target?.title }}</p>
    <a-form layout="vertical">
      <a-form-item :label="t('marketing.campaignFunding.amount')" required>
        <a-input-number v-model:value="amount" :min="0.01" :precision="2" :disabled="saving" style="width: 100%" />
      </a-form-item>
      <a-form-item :label="t('marketing.campaignFunding.reason')" required>
        <a-textarea v-model:value="reason" :rows="3" :maxlength="500" :disabled="saving" />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

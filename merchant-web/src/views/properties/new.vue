<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { message } from 'ant-design-vue';
import { ArrowLeftOutlined, ArrowRightOutlined, CheckCircleFilled, CloseOutlined, DownOutlined, FileAddOutlined, FileOutlined, FileTextOutlined, IdcardOutlined, LeftOutlined, LoadingOutlined, RightOutlined, UndoOutlined, UploadOutlined, WarningFilled } from '@ant-design/icons-vue';
import { useI18n } from 'vue-i18n';
import { apiPropertyKyc, apiPropertyKycSubmit, apiPropertyKycUpload, apiPropertySave, type PropertyKycDocument } from '@/api/properties';
import { useUserStore } from '@/stores/user';

const route = useRoute();
const router = useRouter();
const userStore = useUserStore();
const { t } = useI18n();
const step = ref<1 | 2>(1);
const saving = ref(false);
const submitting = ref(false);
const uploading = ref<string[]>([]);
const propertyId = ref(Number(route.query.propertyId) || 0);
const propertyName = ref('');
const propertyType = ref('');
const merchantId = ref(userStore.profile?.merchantId ?? 0);
const roomTypes = ref(0);
const location = ref('');
const imageInput = ref<HTMLInputElement | null>(null);
const imageFile = ref<File>();
const previewUrl = ref('');
const kycStatus = ref(0);
const rejectReason = ref('');
const documents = ref<PropertyKycDocument[]>([]);

const merchantOptions = computed(() => {
  const seen = new Set<number>();
  return userStore.properties.filter((item) => {
    if (seen.has(item.merchant_id)) return false;
    seen.add(item.merchant_id);
    return true;
  });
});
const lockedKyc = computed(() => [1, 2, 3].includes(kycStatus.value));
const canSubmit = computed(() => !lockedKyc.value && !submitting.value && !uploading.value.length
  && documents.value.length > 0 && documents.value.every((doc) => !doc.required || documentReady(doc)));

function setImage(file?: File): void {
  if (!file || saving.value) return;
  if (!['image/png', 'image/jpeg', 'image/gif'].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024) {
    message.warning(t('properties.new.invalidImage'));
    return;
  }
  removeImage();
  imageFile.value = file;
  previewUrl.value = URL.createObjectURL(file);
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  setImage(input.files?.[0]);
  input.value = '';
}

function blockFraction(event: InputEvent): void {
  if (event.data && /[.,eE+]/.test(event.data)) event.preventDefault();
}

function onRoomTypesInput(event: Event): void {
  const input = event.target as HTMLInputElement;
  if (input.validity.rangeUnderflow || /\D/.test(input.value)) input.value = '';
}

function onDrop(event: DragEvent): void {
  event.preventDefault();
  setImage(event.dataTransfer?.files?.[0]);
}

function removeImage(): void {
  if (imageFile.value) URL.revokeObjectURL(previewUrl.value);
  imageFile.value = undefined;
  previewUrl.value = '';
}

async function loadKyc(): Promise<void> {
  if (!propertyId.value) return;
  const data = await apiPropertyKyc(propertyId.value);
  propertyName.value = data.propertyName;
  propertyType.value = data.businessType;
  merchantId.value = data.merchantId;
  location.value = data.location;
  roomTypes.value = data.roomTypes || 0;
  removeImage();
  previewUrl.value = data.image || '';
  kycStatus.value = data.kycStatus;
  rejectReason.value = data.rejectReason;
  documents.value = data.documents;
  const complete = propertyName.value.trim() && propertyType.value && roomTypes.value > 0 && location.value.trim() && previewUrl.value;
  step.value = lockedKyc.value || complete ? 2 : 1;
}

async function next(): Promise<void> {
  if (saving.value) return;
  const name = propertyName.value.trim();
  if (!name) {
    message.warning(t('properties.new.nameRequired'));
    return;
  }
  if (!propertyType.value) {
    message.warning(t('properties.new.typeRequired'));
    return;
  }
  if (userStore.accountType === 1 && merchantId.value <= 0) {
    message.warning(t('properties.new.merchantRequired'));
    return;
  }
  if (!Number.isInteger(roomTypes.value) || roomTypes.value < 1 || roomTypes.value > 4294967295) {
    message.warning(t('properties.new.invalidRoomTypes'));
    return;
  }
  if (!location.value.trim()) {
    message.warning(t('properties.new.locationRequired'));
    return;
  }
  if (!previewUrl.value) {
    message.warning(t('properties.new.imageRequired'));
    return;
  }
  saving.value = true;
  try {
    const result = await apiPropertySave({
      propertyId: propertyId.value || undefined,
      merchantId: merchantId.value || undefined,
      propertyName: name,
      businessType: propertyType.value,
      roomTypes: roomTypes.value,
      location: location.value.trim(),
      image: imageFile.value,
    });
    propertyId.value = result.propertyId;
    await router.replace({ path: route.path, query: { propertyId: result.propertyId } });
    await loadKyc();
  } finally {
    saving.value = false;
  }
}

async function uploadDocument(doc: PropertyKycDocument, event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || !propertyId.value || lockedKyc.value || submitting.value || uploading.value.includes(doc.docType)) return;
  if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type) || file.size > 10 * 1024 * 1024) {
    message.warning(t('properties.new.invalidDocument'));
    return;
  }
  uploading.value = [...uploading.value, doc.docType];
  try {
    // 按上传回执更新当前行，避免并行上传时较早的清单覆盖新文件。
    const result = await apiPropertyKycUpload(propertyId.value, doc.docType, file);
    Object.assign(doc, { uploaded: true, fileName: result.fileName, fileSize: result.fileSize, status: 0, rejectReason: '' });
    kycStatus.value = 0;
    rejectReason.value = '';
    message.success(t('properties.new.uploaded'));
  } finally {
    uploading.value = uploading.value.filter((item) => item !== doc.docType);
  }
}

async function submitReview(): Promise<void> {
  if (!propertyId.value || !canSubmit.value) return;
  submitting.value = true;
  try {
    await apiPropertyKycSubmit(propertyId.value);
    message.success(t('properties.new.submitted'));
    await router.push('/properties');
  } finally {
    submitting.value = false;
  }
}

function documentReady(doc: PropertyKycDocument): boolean {
  return doc.uploaded && !doc.rejectReason;
}

function documentIcon(doc: PropertyKycDocument) {
  if (documentReady(doc)) return FileTextOutlined;
  if (doc.docType === 'id_doc') return IdcardOutlined;
  if (doc.docType === 'hotel_license') return FileAddOutlined;
  return FileOutlined;
}

onMounted(async () => {
  if (propertyId.value) {
    saving.value = true;
    try {
      await loadKyc();
    } finally {
      saving.value = false;
    }
  }
});
onBeforeUnmount(removeImage);
</script>

<template>
  <main class="new-property-page">
    <div class="page-content">
      <nav class="breadcrumb" :aria-label="t('sidebar.addProperty')">
        <button type="button" @click="router.push('/properties')"><LeftOutlined />{{ t('sidebar.allProperties') }}</button>
        <RightOutlined class="breadcrumb-separator" />
        <strong>{{ t('sidebar.addProperty') }}</strong>
      </nav>

      <div class="step-card" :aria-label="step === 1 ? 'Step 1 of 2' : 'Step 2 of 2'">
        <div :class="['step', { active: step === 1, complete: step === 2 }]">
          <span class="step-number"><CheckCircleFilled v-if="step === 2" /><template v-else>1</template></span>
          <span>{{ t('properties.new.basic') }}</span>
        </div>
        <span :class="['step-line', { complete: step === 2 }]" />
        <div :class="['step', { active: step === 2 }]">
          <span class="step-number">2</span><span>{{ t('properties.new.documents') }}</span>
        </div>
      </div>

      <section v-if="step === 1" class="information-card">
        <h1>{{ t('properties.new.basic') }}</h1>
        <fieldset class="field-grid" :disabled="saving">
          <label v-if="userStore.accountType === 1" class="field">
            <span>{{ t('properties.new.merchant') }}</span>
            <select v-model="merchantId" :class="{ placeholder: !merchantId }" required>
              <option :value="0" disabled>{{ t('properties.new.merchantPlaceholder') }}</option>
              <option v-for="merchant in merchantOptions" :key="merchant.merchant_id" :value="merchant.merchant_id">{{ merchant.merchant_name }}</option>
            </select>
          </label>
          <label class="field">
            <span>{{ t('properties.new.name') }}</span>
            <input v-model="propertyName" type="text" :placeholder="t('properties.new.namePlaceholder')" maxlength="100" required />
          </label>
          <label class="field">
            <span>{{ t('properties.new.type') }}</span>
            <span class="type-select">
              <select v-model="propertyType" :class="{ placeholder: !propertyType }" required>
                <option disabled value="">{{ t('properties.new.typePlaceholder') }}</option>
                <option value="hotel">{{ t('sidebar.hotel') }}</option>
              </select>
              <DownOutlined aria-hidden="true" />
            </span>
          </label>
          <label class="field">
            <span>{{ t('properties.new.roomTypes') }}</span>
            <input v-model.number="roomTypes" type="number" min="0" step="1" inputmode="numeric" required @beforeinput="blockFraction" @input.capture="onRoomTypesInput" />
          </label>
          <label class="field">
            <span>{{ t('properties.new.location') }}</span>
            <input v-model="location" type="text" :placeholder="t('properties.new.locationPlaceholder')" maxlength="255" required />
          </label>
          <div class="field image-field">
            <span>{{ t('properties.new.image') }}</span>
            <div class="upload-zone" @dragover.prevent @drop="onDrop">
              <template v-if="previewUrl">
                <img :src="previewUrl" :alt="t('properties.new.image')" />
                <button class="remove-image" type="button" :aria-label="t('common.delete')" @click="removeImage"><CloseOutlined /></button>
              </template>
              <button v-else class="upload-button" type="button" @click="imageInput?.click()">
                <UploadOutlined />
                <strong>{{ t('properties.new.upload') }}</strong>
                <small>{{ t('properties.new.uploadHint') }}</small>
              </button>
            </div>
            <input ref="imageInput" hidden type="file" :aria-label="t('properties.new.image')" :required="!previewUrl" accept="image/png,image/jpeg,image/gif" @change="onFileChange" />
          </div>
        </fieldset>
      </section>

      <section v-else class="kyc-card">
        <div class="kyc-heading">
          <div><h1>{{ t('properties.new.documents') }}</h1><p>{{ t('properties.new.documentsSubtitle') }}</p></div>
          <span v-if="kycStatus > 0" class="kyc-state">{{ t(`properties.kycStatus.${kycStatus}`) }}</span>
        </div>
        <div class="review-warning"><WarningFilled /><span>{{ t('properties.new.reviewWarning') }}</span></div>
        <div v-if="rejectReason" class="reject-warning"><strong>{{ t('properties.new.reviewReason') }}</strong>{{ rejectReason }}</div>
        <div class="document-list">
          <article v-for="doc in documents" :key="doc.docType" :class="['document-row', { ready: documentReady(doc) }]">
            <span class="document-icon" aria-hidden="true">
              <component :is="documentIcon(doc)" />
              <CheckCircleFilled v-if="documentReady(doc)" class="uploaded-mark" />
            </span>
            <div class="document-copy">
              <strong>{{ doc.name }}</strong>
              <small v-if="doc.uploaded" :title="doc.fileName">{{ doc.fileName }}</small>
              <em v-else-if="doc.required">{{ t('properties.new.requiredBadge') }}</em>
              <span v-if="doc.rejectReason" class="doc-reason">{{ doc.rejectReason }}</span>
            </div>
            <span class="document-formats" :title="t('properties.new.documentFormats')">PDF/JPG/PNG</span>
            <label v-if="!lockedKyc" v-perm="'mch:properties:kyc-upload'" class="document-upload"
              :aria-busy="uploading.includes(doc.docType)"
              :title="t(doc.uploaded ? 'properties.new.replace' : 'properties.new.chooseFile')">
              <LoadingOutlined v-if="uploading.includes(doc.docType)" />
              <UndoOutlined v-else-if="doc.uploaded" />
              <UploadOutlined v-else />
              <input type="file" accept="application/pdf,image/jpeg,image/png"
                :aria-label="t(doc.uploaded ? 'properties.new.replace' : 'properties.new.chooseFile') + ' ' + doc.name"
                :disabled="submitting || uploading.includes(doc.docType)" @change="uploadDocument(doc, $event)" />
            </label>
          </article>
        </div>
      </section>
    </div>

    <footer class="page-footer">
      <span>{{ t(step === 1 ? 'properties.new.step' : 'properties.new.stepTwo') }}</span>
      <div class="footer-actions">
        <button v-if="step === 1" class="cancel-button" type="button" @click="router.push('/properties')">{{ t('common.cancel') }}</button>
        <button v-else class="cancel-button" type="button" :disabled="submitting || uploading.length > 0" @click="step = 1"><ArrowLeftOutlined /> {{ t('properties.new.previous') }}</button>
        <button v-if="step === 1" v-perm="'mch:properties:add'" class="next-button" type="button" :disabled="saving" @click="next">{{ t('properties.new.next') }} <ArrowRightOutlined /></button>
        <button v-else-if="!lockedKyc" v-perm="'mch:properties:kyc-submit'" class="next-button" type="button" :disabled="!canSubmit" @click="submitReview">{{ t('properties.new.submitReview') }} <ArrowRightOutlined /></button>
        <button v-else class="next-button" type="button" @click="router.push('/properties')">{{ t('properties.new.backToProperties') }}</button>
      </div>
    </footer>
  </main>
</template>

<style scoped lang="less">
.new-property-page { min-height: calc(100vh - 56px); padding: 24px 28px 92px; background: #f7f8fa; color: #0f172a; }
.breadcrumb { display: flex; align-items: center; gap: 12px; height: 44px; margin-bottom: 20px; font-size: 12px; }
.breadcrumb button { display: flex; align-items: center; gap: 7px; height: 44px; padding: 0 12px; border: 0; background: none; color: #64748b; font: inherit; cursor: pointer; }
.breadcrumb-separator { color: #cbd5e1; font-size: 11px; }
.step-card, .information-card, .kyc-card { border: 1px solid #e2e8f0; border-radius: 12px; background: #fff; }
.step-card { display: flex; align-items: center; height: 87px; padding: 16px 24px; margin-bottom: 20px; }
.step { display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 80px; color: #94a3b8; font-size: 10px; font-weight: 500; }
.step-number { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; background: #f1f5f9; font-size: 12px; font-weight: 700; }
.step.active { color: #1447e6; }
.step.active .step-number { background: #155dfc; color: #fff; }
.step.complete { color: #16a34a; }
.step.complete .step-number { background: #dcfce7; color: #16a34a; font-size: 16px; }
.step-line { align-self: flex-start; width: 32px; height: 2px; margin: 15px 4px 0; background: #e2e8f0; }
.step-line.complete { background: #86efac; }
.information-card { min-height: 482px; padding: 16px 24px 24px; }
.information-card h1, .kyc-card h1 { margin: 0; font-size: 16px; line-height: 24px; font-weight: 700; }
.field-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px; min-width: 0; margin: 16px 0 0; padding: 0; border: 0; }
.field > span:first-child::after { content: ' *'; color: #dc2626; }
.field { display: flex; flex-direction: column; gap: 6px; min-width: 0; color: #334155; font-size: 12px; font-weight: 600; }
.field input:not([type="file"]), .field select { width: 100%; height: 44px; padding: 0 12px; border: 1px solid #e2e8f0; border-radius: 8px; outline: none; background: #fff; color: #0f172a; font: inherit; font-size: 14px; font-weight: 400; }
.field input::placeholder, .field select.placeholder { color: #94a3b8; }
.field input:focus, .field select:focus { border-color: #4169ed; box-shadow: 0 0 0 3px rgba(65, 105, 237, .12); }
.type-select { position: relative; }
.type-select select { appearance: none; padding-right: 36px; }
.type-select option { color: #0f172a; }
.type-select .anticon { position: absolute; right: 14px; top: 16px; pointer-events: none; color: #64748b; }
.image-field { grid-column: 1 / -1; gap: 12px; }
.upload-zone { position: relative; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; height: 180px; overflow: hidden; border: 1px dashed #e2e8f0; border-radius: 8px; }
.upload-zone > img { width: 100%; height: 100%; object-fit: contain; }
.upload-button { display: flex; flex-direction: column; align-items: center; gap: 8px; width: 100%; height: 100%; justify-content: center; border: 0; background: transparent; color: #334155; font: inherit; cursor: pointer; }
.upload-button > :first-child { font-size: 24px; }
.upload-button strong { font-size: 14px; font-weight: 600; }
.upload-button small { color: #94a3b8; font-size: 12px; }
.remove-image { position: absolute; top: 10px; right: 10px; width: 28px; height: 28px; border: 1px solid #e2e8f0; border-radius: 6px; background: #fff; cursor: pointer; }
.document-upload input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.kyc-card { padding: 24px 24px 10px; }
.kyc-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.kyc-heading p { margin: 8px 0 0; color: #7b7d89; font-size: 16px; line-height: 24px; }
.kyc-state { padding: 5px 10px; border-radius: 999px; background: #fff7e6; color: #c26a00; font-size: 12px; font-weight: 600; }
.review-warning, .reject-warning { display: flex; align-items: center; gap: 12px; margin-top: 20px; padding: 10px 16px; border: 1px solid #d97706; border-radius: 12px; background: #fef3c7; color: #d97706; font-size: 14px; line-height: 21px; font-weight: 500; }
.review-warning .anticon { font-size: 18px; }
.reject-warning { flex-direction: column; align-items: flex-start; gap: 3px; border-color: #fda4af; background: #fff1f3; color: #9f1239; }
.document-list { display: grid; gap: 16px; grid-template-columns: minmax(0, 1fr); margin-top: 36px; }
.document-row { display: flex; align-items: center; gap: 16px; min-height: 82px; padding: 16px; border: 1px dashed #cbd5e1; border-radius: 12px; background: #fafbfc; }
.document-icon { position: relative; display: grid; place-items: center; flex: 0 0 40px; height: 40px; border-radius: 50%; background: #f1f5f9; color: #94a3b8; font-size: 20px; }
.document-copy { display: flex; flex: 1; flex-direction: column; align-items: flex-start; gap: 8px; min-width: 0; overflow-wrap: anywhere; }
.document-copy strong { font-size: 14px; line-height: 21px; }
.document-copy em { padding: 2px 8px; border-radius: 4px; color: #dc2626; background: #fee2e2; font-size: 10px; line-height: 15px; font-weight: 700; font-style: normal; }
.document-copy small { max-width: 100%; overflow: hidden; font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.document-formats { color: #7b7d89; font-size: 12px; }
.doc-reason { color: #be123c; font-size: 12px; }
.document-upload { position: relative; display: grid; place-items: center; flex: 0 0 36px; height: 44px; border-radius: 4px; color: #94a3b8; font-size: 18px; cursor: pointer; }
.document-upload[aria-busy="true"] { cursor: wait; }
.document-upload:focus-within, .document-upload:hover { outline: 2px solid #4169ed; color: #4169ed; }
.document-row.ready { background: #ecfdf3; border: 1px solid #22c55e; }
.ready .document-icon { background: #d1f5df; border-radius: 6px; color: #22c55e; }
.uploaded-mark { position: absolute; top: -3px; right: -3px; background: #fff; border: 1px solid #fff; border-radius: 50%; font-size: 12px; }
.ready .document-upload { background: #fff; border: 1px solid #e2e8f0; color: #687084; }
.page-footer { position: fixed; right: 0; bottom: 0; left: 228px; z-index: 5; display: flex; align-items: center; justify-content: space-between; min-height: 62px; padding: 12px 28px; border-top: 1px solid #e2e8f0; background: #fff; }
.page-footer > span { color: #94a3b8; font-size: 12px; }
.footer-actions { display: flex; align-items: center; gap: 32px; }
.footer-actions button { display: flex; align-items: center; gap: 6px; height: 44px; padding: 0 16px; border-radius: 8px; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.footer-actions button:disabled { cursor: not-allowed; }
.next-button:disabled { background: #94a3b8; border-color: #94a3b8; }
.cancel-button { border: 1px solid #94a3b8; background: #fff; color: #64748b; }
.next-button { border: 1px solid #2563eb; background: #2563eb; color: #fff; }
@media (max-width: 900px) { .new-property-page { padding: 16px 16px 88px; } .field-grid { grid-template-columns: 1fr; gap: 16px; } .page-footer { padding: 10px 16px; } .footer-actions { gap: 8px; } }
@media (max-width: 760px) {
  .kyc-card { padding: 16px; }
  .document-list { margin-top: 20px; }
  .document-row { display: grid; grid-template-columns: 40px minmax(0, 1fr) 36px; gap: 4px 10px; padding: 12px; }
  .document-copy { gap: 4px; }
  .document-formats { grid-column: 2; }
  .document-upload { grid-column: 3; grid-row: 1 / 3; }
  .footer-actions button { padding: 0 10px; font-size: 13px; }
}
@media (max-width: 600px) { .page-footer { left: 0; } }
@media (max-width: 430px) { .page-footer > span { display: none; } .footer-actions { margin-left: auto; } }
</style>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { message } from 'ant-design-vue';
import {
  CloseOutlined,
  DownloadOutlined,
  FilterOutlined,
  PlayCircleOutlined,
  SearchOutlined,
} from '@ant-design/icons-vue';
import { useI18n } from 'vue-i18n';
import dayjs from 'dayjs';
import PageContainer from '@/components/PageContainer.vue';
import AmountText from '@/components/AmountText.vue';
import { useTable } from '@/composables/useTable';
import { useUserStore } from '@/stores/user';
import { apiAvailabilityOptions, type AvailabilityHotel, type AvailabilityRoom } from '@/api/availability';
import {
  apiBookingCancel,
  apiBookingCheckIn,
  apiBookingCheckOut,
  apiBookingConfirm,
  apiBookingDetail,
  apiBookingList,
  apiBookingMarkPaid,
  apiBookingNoShow,
  apiBookingSync,
  apiBookingTimeline,
  apiBookingVoucher,
  apiGuestContact,
  apiGuestMessage,
  apiGuestThread,
  apiNoteAdd,
  apiRefundApply,
  apiRefundQuote,
  downloadBookingCsv,
  type BookingDetail,
  type BookingRow,
  type BookingVoucher,
  type GuestThread,
  type RefundQuote,
  type TimelineEvent,
} from '@/api/booking';

/**
 * Booking Management(实现方案-Merchant-M4 §8):
 * 列表与右侧遮罩详情抽屉，保留预订业务操作。
 * 数据全部来自真实接口;原型未实现的确认弹窗按 PRD §2.4 补齐;
 * 原型中的佣金/净结算等演示数据不展示(方案 §1.5 不伪造)。
 */
const { t } = useI18n();
const route = useRoute();
const userStore = useUserStore();

// ---------- 筛选条件 ----------
const q = ref('');
const dateRange = ref<string[]>([]);
const propertyId = ref<number | undefined>(userStore.selectedPropertyId ?? undefined);
const propertyLocked = computed(() => userStore.selectedPropertyId !== null);
const moreFilters = reactive<{ roomTypeId?: number; bookingStatus?: number; paymentStatus?: number; channel?: string }>({});
const moreOpen = ref(false);
const sort = reactive<{ field: string; dir: 'asc' | 'desc' }>({ field: 'booked', dir: 'desc' });

const activeTab = ref('all');
const TAB_STATUS: Record<string, number | undefined> = {
  all: undefined,
  pending: 1,
  confirmed: 2,
  inhouse: 3,
  checkedOut: 4,
  cancelled: 5,
  noShow: 6,
};

function currentParams(): Record<string, unknown> {
  return {
    q: q.value || undefined,
    dateFrom: dateRange.value?.[0] || undefined,
    dateTo: dateRange.value?.[1] || undefined,
    propertyId: propertyId.value,
    roomTypeId: moreFilters.roomTypeId,
    bookingStatus: activeTab.value !== 'all' ? TAB_STATUS[activeTab.value] : moreFilters.bookingStatus,
    paymentStatus: moreFilters.paymentStatus,
    channel: moreFilters.channel,
    sort: sort.field,
    dir: sort.dir,
  };
}

const { loading, list, load, search, pagination } = useTable<BookingRow>(
  (params) => apiBookingList({ ...currentParams(), ...params }),
  {},
);

function switchTab(key: string): void {
  activeTab.value = key;
  search();
}

function applyMoreFilters(): void {
  moreOpen.value = false;
  search();
}

function resetMoreFilters(): void {
  moreFilters.roomTypeId = undefined;
  moreFilters.bookingStatus = undefined;
  moreFilters.paymentStatus = undefined;
  moreFilters.channel = undefined;
}

function changePropertyFilter(): void {
  moreFilters.roomTypeId = undefined;
  search();
}

// ---------- 酒店/房型选项(真实数据) ----------
const hotels = ref<AvailabilityHotel[]>([]);
const hotelOptions = computed<AvailabilityHotel[]>(() => userStore.properties
  .filter((property) => property.business_type === 'hotel')
  .map((property) => hotels.value.find((hotel) => hotel.id === property.id) ?? {
    id: property.id,
    name: property.business_name,
    merchant_id: property.merchant_id,
    cover_image: '',
    address: '',
    rooms: [],
  }));
const roomOptions = computed<AvailabilityRoom[]>(() => {
  const source = propertyId.value ? hotelOptions.value.filter((h) => h.id === propertyId.value) : hotelOptions.value;
  return source.flatMap((h) => h.rooms ?? []);
});

async function loadHotelOptions(): Promise<void> {
  try {
    hotels.value = await apiAvailabilityOptions();
  } catch {
    hotels.value = [];
  }
}

// ---------- 状态/渠道展示 ----------
const BOOKING_TAG: Record<number, string> = { 1: 'pending', 2: 'confirmed', 3: 'checkedin', 4: 'checkedout', 5: 'cancelled', 6: 'noshow' };
const PAY_TAG: Record<number, string> = { 1: 'pending', 2: 'paid', 3: 'refunded', 4: 'refunded', 5: 'failed' };
const PAY_TEXT_KEY: Record<number, string> = { 1: 'pending', 2: 'paid', 3: 'partialRefunded', 4: 'refunded', 5: 'failed' };

function bookingStatusText(s: number): string {
  const map: Record<number, string> = { 1: 'pending', 2: 'confirmed', 3: 'checkedIn', 4: 'checkedOut', 5: 'cancelled', 6: 'noShow' };
  return t(`booking.status.${map[s] ?? 'pending'}`);
}

function channelText(c: string): string {
  return t(`booking.channelMap.${c}`, c);
}

function paymentMethodText(method: number): string {
  const methods: Record<number, string> = { 1: 'stripe', 2: 'paypal', 3: 'wallet', 4: 'payAtHotel' };
  const key = methods[method] ?? 'unknown';
  return t(`booking.paymentMethod.${key}`);
}

function fmtDate(v: string | null | undefined): string {
  return v ? dayjs(v).format('DD MMM YYYY') : '—';
}

function noShowDeadlineOf(value: string | null | undefined): dayjs.Dayjs | null {
  return value ? dayjs(value) : null;
}

function pastDeadline(value: string | null | undefined): boolean {
  const d = noShowDeadlineOf(value);
  return d !== null && dayjs().isAfter(d);
}

function deadlineText(value: string | null | undefined): string {
  return value ? value.replace('T', ' ').slice(0, 16) : '—';
}

const nowTick = ref(Date.now());
let countdownTimer: number | undefined;

function countdownText(expiresAt: string | null | undefined): string {
  if (!expiresAt) return '—';
  const seconds = Math.max(0, dayjs(expiresAt).diff(dayjs(nowTick.value), 'second'));
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
  const rest = (seconds % 60).toString().padStart(2, '0');
  return seconds > 0 ? `${minutes}:${rest}` : t('booking.pay.expired');
}

function workflowStep(status: number): number {
  return ({ 1: 0, 2: 1, 3: 2, 4: 3 } as Record<number, number>)[status] ?? -1;
}

// ---------- 表格列与排序 ----------
const showHotelColumn = computed(() => !propertyId.value);
const columns = computed(() => {
  const cols: Record<string, unknown>[] = [
    { title: t('booking.columns.bookingId'), dataIndex: 'order_no', width: 205 },
    { title: t('booking.columns.guest'), dataIndex: 'contact_name', width: 145, ellipsis: true },
  ];
  if (showHotelColumn.value) {
    cols.push({ title: t('booking.columns.hotel'), dataIndex: 'goods_name', width: 165, ellipsis: true });
  }
  cols.push(
    { title: t('booking.columns.room'), dataIndex: 'sku_name', width: 145, ellipsis: true },
    { title: t('booking.columns.dates'), key: 'dates', width: 175 },
    { title: t('booking.columns.totalAmount'), key: 'totalAmount', width: 130 },
    { title: t('booking.columns.payment'), key: 'payment', width: 130 },
    { title: t('booking.columns.status'), key: 'status', width: 140 },
  );
  return cols;
});

const bookingPagination = computed(() => ({
  ...pagination.value,
  showSizeChanger: false,
  showQuickJumper: false,
  size: 'small' as const,
  showTotal: (total: number, range: [number, number]) => t('booking.showingBookings', {
    shown: range[1] - range[0] + 1,
    total,
  }),
}));

function stayDatesText(row: { use_date?: string | null; end_date?: string | null }): string {
  if (!row.use_date || !row.end_date) return '—';
  return `${dayjs(row.use_date).format('DD MMM')} – ${dayjs(row.end_date).format('DD MMM')}`;
}

function listPaymentText(row: BookingRow): string {
  if (row.pay_method === 4 && row.payment_status === 1) return paymentMethodText(row.pay_method);
  return t(`booking.paymentStatus.${PAY_TEXT_KEY[row.payment_status] ?? 'pending'}`);
}

// ---------- 详情面板 ----------
const selectedId = ref<number | null>(null);
const detail = ref<BookingDetail | null>(null);
const detailLoading = ref(false);
const timeline = ref<TimelineEvent[]>([]);
const timelineTotal = ref(0);
const timelinePage = ref(1);

async function openDetail(id: number): Promise<void> {
  selectedId.value = id;
  detailLoading.value = true;
  detail.value = null;
  timeline.value = [];
  timelinePage.value = 1;
  try {
    detail.value = await apiBookingDetail(id);
    const tl = await apiBookingTimeline(id, 1, 20);
    timeline.value = tl.list;
    timelineTotal.value = tl.total;
  } catch {
    selectedId.value = null;
  } finally {
    detailLoading.value = false;
  }
}

function closeDetail(): void {
  selectedId.value = null;
  detail.value = null;
}

watch(
  () => userStore.selectedPropertyId,
  (id) => {
    propertyId.value = id ?? undefined;
    moreFilters.roomTypeId = undefined;
    closeDetail();
    search();
    void loadHotelOptions();
  },
);

async function loadMoreTimeline(): Promise<void> {
  if (!selectedId.value) return;
  timelinePage.value += 1;
  const tl = await apiBookingTimeline(selectedId.value, timelinePage.value, 20);
  timeline.value.push(...tl.list);
}

function operatorText(type: number): string {
  const map: Record<number, string> = { 0: 'operatorSystem', 1: 'operatorGuest', 2: 'operatorMerchant', 3: 'operatorAdmin' };
  return t(`booking.timeline.${map[type] ?? 'operatorSystem'}`);
}

function eventText(ev: TimelineEvent): string {
  const key = `booking.timeline.types.${ev.event_type}`;
  const translated = t(key);
  return translated === key ? ev.event_type : translated;
}

// ---------- 内部备注 ----------
const noteDraft = ref('');
const noteSaving = ref(false);
async function saveNote(): Promise<void> {
  if (!selectedId.value || !noteDraft.value.trim()) return;
  noteSaving.value = true;
  try {
    await apiNoteAdd(selectedId.value, noteDraft.value.trim());
    noteDraft.value = '';
    message.success(t('booking.messages.noteSaved'));
    await openDetail(selectedId.value);
  } finally {
    noteSaving.value = false;
  }
}

// ---------- 操作弹窗 ----------
type ActionType = '' | 'confirm' | 'checkIn' | 'checkOut' | 'markPaid' | 'cancel' | 'noShow' | 'refund' | 'voucher' | 'guestContact';
const action = ref<ActionType>('');
const actionOpen = computed({
  get: () => action.value !== '',
  set: (v: boolean) => {
    if (!v) action.value = '';
  },
});
const targetId = ref(0);
const targetNo = ref('');
const submitting = ref(false);

const roomNoDraft = ref('');
const reasonDraft = ref('');
const waiveFee = ref(false);
const waiveReasonDraft = ref('');
const refundQuote = ref<RefundQuote | null>(null);
const refundAmount = ref<number | null>(null);
const refundReason = ref('');
const voucher = ref<BookingVoucher | null>(null);
const guestContact = ref<{ phone: string; name: string } | null>(null);
const targetDeadline = ref<string>('');

async function openAction(type: ActionType, row: { id: number; order_no: string; no_show_deadline?: string | null }): Promise<void> {
  targetId.value = row.id;
  targetNo.value = row.order_no;
  roomNoDraft.value = '';
  reasonDraft.value = '';
  waiveFee.value = false;
  waiveReasonDraft.value = '';
  refundQuote.value = null;
  refundAmount.value = null;
  refundReason.value = '';
  voucher.value = null;
  guestContact.value = null;
  targetDeadline.value = deadlineText(row.no_show_deadline);

  if (type === 'noShow' && !pastDeadline(row.no_show_deadline)) {
    message.warning(t('booking.modal.deadlineText', { deadline: targetDeadline.value }));
    return;
  }
  action.value = type;
  if (type === 'refund') {
    try {
      refundQuote.value = await apiRefundQuote(row.id);
      refundAmount.value = refundQuote.value.refundable;
    } catch {
      action.value = '';
    }
  }
  if (type === 'voucher') {
    try {
      voucher.value = await apiBookingVoucher(row.id);
    } catch {
      action.value = '';
    }
  }
  if (type === 'guestContact') {
    try {
      guestContact.value = await apiGuestContact(row.id);
    } catch {
      action.value = '';
    }
  }
}

const actionTitle = computed(() => {
  const map: Record<string, string> = {
    confirm: 'booking.modal.confirmTitle',
    checkIn: 'booking.modal.checkInTitle',
    checkOut: 'booking.modal.checkOutTitle',
    markPaid: 'booking.modal.markPaidTitle',
    cancel: 'booking.modal.cancelTitle',
    noShow: 'booking.modal.noShowTitle',
    refund: 'booking.modal.refundTitle',
    voucher: 'booking.modal.voucherTitle',
    guestContact: 'booking.guest.revealTitle',
  };
  return action.value ? t(map[action.value]) : '';
});

async function submitAction(): Promise<void> {
  submitting.value = true;
  try {
    switch (action.value) {
      case 'confirm':
        await apiBookingConfirm(targetId.value);
        message.success(t('booking.messages.confirmed'));
        break;
      case 'checkIn':
        await apiBookingCheckIn(targetId.value, roomNoDraft.value.trim());
        message.success(t('booking.messages.checkedIn'));
        break;
      case 'checkOut':
        await apiBookingCheckOut(targetId.value);
        message.success(t('booking.messages.checkedOut'));
        break;
      case 'markPaid':
        await apiBookingMarkPaid(targetId.value);
        message.success(t('booking.messages.markedPaid'));
        break;
      case 'cancel':
        await apiBookingCancel(targetId.value, reasonDraft.value.trim());
        message.success(t('booking.messages.cancelled'));
        break;
      case 'noShow':
        if (waiveFee.value && !waiveReasonDraft.value.trim()) {
          message.warning(t('booking.modal.waiveReasonLabel') + t('common.required'));
          return;
        }
        await apiBookingNoShow(targetId.value, waiveFee.value, waiveReasonDraft.value.trim());
        message.success(t('booking.messages.noShowMarked'));
        break;
      case 'refund':
        await apiRefundApply(targetId.value, refundAmount.value, refundReason.value.trim());
        message.success(t('booking.messages.refundDone'));
        break;
      default:
        return;
    }
    action.value = '';
    void load();
    if (selectedId.value === targetId.value && selectedId.value !== null) {
      void openDetail(selectedId.value);
    }
  } finally {
    submitting.value = false;
  }
}

// ---------- 住客消息抽屉(实现方案 M4 §9.2,复用客服会话) ----------
const msgDrawerOpen = ref(false);
const msgThread = ref<GuestThread | null>(null);
const msgLoading = ref(false);
const msgDraft = ref('');
const msgSending = ref(false);
const msgListRef = ref<HTMLElement | null>(null);

function scrollMsgToBottom(): void {
  if (msgListRef.value) msgListRef.value.scrollTop = msgListRef.value.scrollHeight;
}

async function openMessageDrawer(): Promise<void> {
  if (!selectedId.value) return;
  msgDrawerOpen.value = true;
  msgThread.value = null;
  msgDraft.value = '';
  msgLoading.value = true;
  try {
    msgThread.value = await apiGuestThread(selectedId.value);
    await nextTick();
    scrollMsgToBottom();
  } catch {
    msgDrawerOpen.value = false;
  } finally {
    msgLoading.value = false;
  }
}

async function sendGuestMessage(): Promise<void> {
  const content = msgDraft.value.trim();
  if (!selectedId.value || !content || !msgThread.value) return;
  msgSending.value = true;
  try {
    const res = await apiGuestMessage(selectedId.value, content);
    msgThread.value.messages.push({
      id: res.messageId,
      site_id: 0,
      conversation_id: msgThread.value.conversationId,
      sender_type: 2,
      content,
      msg_type: 1,
      created_at: dayjs().format('YYYY-MM-DD HH:mm:ss'),
    });
    msgDraft.value = '';
    await nextTick();
    scrollMsgToBottom();
  } finally {
    msgSending.value = false;
  }
}

// ---------- Force Sync ----------
const syncing = ref(false);
async function forceSync(): Promise<void> {
  if (!selectedId.value) return;
  syncing.value = true;
  try {
    await apiBookingSync(selectedId.value, 'pms');
    message.success(t('booking.sync.submitted'));
    await openDetail(selectedId.value);
  } finally {
    syncing.value = false;
  }
}

// ---------- 导出与凭证下载 ----------
const exporting = ref(false);
async function exportCsv(): Promise<void> {
  exporting.value = true;
  message.loading({ content: t('booking.messages.exporting'), key: 'export' });
  try {
    const params = { ...currentParams() };
    delete (params as Record<string, unknown>).page;
    await downloadBookingCsv(params);
    message.success({ content: t('booking.messages.exported'), key: 'export' });
  } catch {
    message.error({ content: t('common.pleaseInput'), key: 'export' });
  } finally {
    exporting.value = false;
  }
}

function printVoucher(): void {
  window.print();
}

// ---------- 取消政策文案(真实快照) ----------
function policyText(policy: Record<string, unknown> | null): string {
  if (!policy) return t('booking.stay.policyFree');
  const type = Number(policy.ruleType ?? 1);
  if (type === 3) return t('booking.stay.policyNonRefundable');
  if (type === 2) return t('booking.stay.policyTiered');
  return t('booking.stay.policyFree');
}

function syncText(status: string): string {
  const key = `booking.sync.${status}`;
  const translated = t(key);
  return translated === key ? status : translated;
}

// ---------- 通知深链:点击商户通知直达目标预订 ----------
watch(
  () => route.query.notificationTarget,
  (value) => {
    if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) void openDetail(Number(value));
  },
  { immediate: true },
);

onMounted(() => {
  countdownTimer = window.setInterval(() => {
    nowTick.value = Date.now();
  }, 1000);
  void load();
  void loadHotelOptions();
});

onBeforeUnmount(() => {
  if (countdownTimer !== undefined) window.clearInterval(countdownTimer);
});
</script>

<template>
  <PageContainer>
    <div class="bm-page">
      <!-- 标题与全局操作 -->
      <div class="bm-header">
        <div>
          <h1 class="bm-title">{{ t('booking.title') }}</h1>
          <p class="bm-subtitle">{{ t('booking.subtitle') }}</p>
        </div>
        <div class="bm-header-actions">
          <RouterLink
            v-if="!userStore.profile?.impersonation && userStore.hasPerm('mch:support:guides')"
            to="/support/guides"
            class="ant-btn ant-btn-default bm-guide-btn"
          ><PlayCircleOutlined />{{ t('booking.tutorials') }}</RouterLink>
          <a-button v-perm="'mch:order:export'" type="primary" class="bm-export-btn" :loading="exporting" @click="exportCsv">
            <template #icon><DownloadOutlined /></template>{{ t('booking.export') }}
          </a-button>
        </div>
      </div>

      <!-- 主搜索保持原型单行结构，其余业务筛选收进一个紧凑入口。 -->
      <div class="bm-toolbar">
        <a-input
          v-model:value="q"
          allow-clear
          class="bm-input"
          :placeholder="t('booking.searchPlaceholder')"
          @press-enter="search"
          @clear="search"
        >
          <template #prefix><SearchOutlined style="color: #94a3b8" /></template>
        </a-input>
        <a-popover v-model:open="moreOpen" trigger="click" placement="bottomRight" overlay-class-name="bm-more-pop">
          <template #content>
            <div class="bm-more">
              <div class="bm-more-title">{{ t('booking.moreFilters') }}</div>
              <div class="bm-more-field">
                <div class="bm-more-label">{{ t('booking.filters.stayDates') }}</div>
                <a-range-picker v-model:value="dateRange" value-format="YYYY-MM-DD" style="width: 100%" />
              </div>
              <div class="bm-more-field">
                <div class="bm-more-label">{{ t('booking.filters.hotel') }}</div>
                <a-select
                  v-model:value="propertyId"
                  :allow-clear="!propertyLocked"
                  :disabled="propertyLocked"
                  :placeholder="t('booking.allHotels')"
                  style="width: 100%"
                  @change="changePropertyFilter"
                >
                  <a-select-option v-for="h in hotelOptions" :key="h.id" :value="h.id">{{ h.name }}</a-select-option>
                </a-select>
              </div>
              <div class="bm-more-field">
                <div class="bm-more-label">{{ t('booking.filters.roomType') }}</div>
                <a-select v-model:value="moreFilters.roomTypeId" allow-clear :placeholder="t('booking.filters.allRoomTypes')" style="width: 100%">
                  <a-select-option v-for="r in roomOptions" :key="r.id" :value="r.id">{{ r.name }}</a-select-option>
                </a-select>
              </div>
              <div class="bm-more-field">
                <div class="bm-more-label">{{ t('booking.filters.bookingStatus') }}</div>
                <a-select v-model:value="moreFilters.bookingStatus" allow-clear :placeholder="t('booking.filters.allStatuses')" style="width: 100%">
                  <a-select-option :value="1">{{ t('booking.status.pending') }}</a-select-option>
                  <a-select-option :value="2">{{ t('booking.status.confirmed') }}</a-select-option>
                  <a-select-option :value="3">{{ t('booking.status.checkedIn') }}</a-select-option>
                  <a-select-option :value="4">{{ t('booking.status.checkedOut') }}</a-select-option>
                  <a-select-option :value="5">{{ t('booking.status.cancelled') }}</a-select-option>
                  <a-select-option :value="6">{{ t('booking.status.noShow') }}</a-select-option>
                </a-select>
              </div>
              <div class="bm-more-field">
                <div class="bm-more-label">{{ t('booking.filters.paymentStatus') }}</div>
                <a-select v-model:value="moreFilters.paymentStatus" allow-clear :placeholder="t('booking.filters.allPayments')" style="width: 100%">
                  <a-select-option :value="2">{{ t('booking.paymentStatus.paid') }}</a-select-option>
                  <a-select-option :value="1">{{ t('booking.paymentStatus.pending') }}</a-select-option>
                  <a-select-option :value="4">{{ t('booking.paymentStatus.refunded') }}</a-select-option>
                  <a-select-option :value="3">{{ t('booking.paymentStatus.partialRefunded') }}</a-select-option>
                </a-select>
              </div>
              <div class="bm-more-field">
                <div class="bm-more-label">{{ t('booking.filters.channel') }}</div>
                <a-select v-model:value="moreFilters.channel" allow-clear :placeholder="t('booking.filters.allChannels')" style="width: 100%">
                  <a-select-option value="mtrip">{{ t('booking.channelMap.mtrip') }}</a-select-option>
                  <a-select-option value="walkin">{{ t('booking.channelMap.walkin') }}</a-select-option>
                  <a-select-option value="phone">{{ t('booking.channelMap.phone') }}</a-select-option>
                  <a-select-option value="ota">{{ t('booking.channelMap.ota') }}</a-select-option>
                </a-select>
              </div>
              <div class="bm-more-foot">
                <a-button type="text" size="small" @click="resetMoreFilters">{{ t('booking.reset') }}</a-button>
                <a-button type="primary" size="small" @click="applyMoreFilters">{{ t('booking.apply') }}</a-button>
              </div>
            </div>
          </template>
          <a-button class="bm-filter-btn" :aria-label="t('booking.moreFilters')" :title="t('booking.moreFilters')">
            <template #icon><FilterOutlined /></template>
          </a-button>
        </a-popover>
      </div>

      <!-- 页签 -->
      <div class="bm-tabs">
        <button
          v-for="key in ['all', 'pending', 'confirmed', 'inhouse', 'checkedOut', 'cancelled', 'noShow']"
          :key="key"
          type="button"
          class="bm-tab"
          :class="{ active: activeTab === key }"
          :aria-pressed="activeTab === key"
          @click="switchTab(key)"
        >
          {{ t(`booking.tabs.${key}`) }}
        </button>
      </div>

      <!-- 列表保持全宽，详情覆盖在页面右侧 -->
      <div class="bm-body">
        <div class="bm-table-card">
          <a-table
            :columns="columns"
            :data-source="list"
            :loading="loading"
            :pagination="bookingPagination"
            row-key="id"
            size="middle"
            :scroll="{ x: showHotelColumn ? 1100 : 900 }"
            :row-class-name="(record: BookingRow) => (record.id === selectedId ? 'bm-row-active' : '')"
            :custom-row="(record: BookingRow) => ({ onClick: () => openDetail(record.id) })"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.dataIndex === 'order_no'">
                <button type="button" class="bm-booking-id" @click.stop="openDetail(record.id)">{{ record.order_no }}</button>
              </template>
              <template v-else-if="column.dataIndex === 'contact_name'">
                <span class="bm-guest">{{ record.contact_name }}</span>
              </template>
              <template v-else-if="column.key === 'dates'">
                <span class="bm-dates">{{ stayDatesText(record) }}</span>
              </template>
              <template v-else-if="column.key === 'totalAmount'">
                <AmountText :value="record.total_amount" :currency="record.currency" />
              </template>
              <template v-else-if="column.key === 'status'">
                <span class="btag" :class="`btag-${BOOKING_TAG[record.booking_status] ?? 'pending'}`">{{ bookingStatusText(record.booking_status) }}</span>
              </template>
              <template v-else-if="column.key === 'payment'">
                <div class="bm-payment-cell">
                  <span class="btag" :class="record.pay_method === 4 && record.payment_status === 1 ? 'btag-pay-hotel' : `btag-pay-${PAY_TAG[record.payment_status] ?? 'pending'}`">{{ listPaymentText(record) }}</span>
                  <span v-if="record.booking_status === 1 && record.payment_status === 1" class="bm-countdown">
                    {{ countdownText(record.payment_expires_at) }}
                  </span>
                </div>
              </template>
            </template>
          </a-table>
        </div>

        <a-drawer
          root-class-name="bm-detail-drawer"
          :open="selectedId !== null"
          placement="right"
          width="min(380px, 100vw)"
          :closable="false"
          :header-style="{ padding: '24px', borderBottom: '1px solid #e2e8f0' }"
          :body-style="{ padding: 0 }"
          :footer-style="{ padding: '24px', borderTop: '1px solid #e2e8f0' }"
          :mask-style="{ background: 'rgba(0, 0, 0, 0.25)' }"
          @close="closeDetail"
        >
          <template #title>
            <div class="bm-panel-head">
              <div class="bm-panel-heading">
                <span class="bm-panel-no">{{ detail ? t('booking.detailTitle', { id: detail.order.order_no }) : t('booking.columns.bookingId') }}</span>
                <div v-if="detail" class="bm-panel-received">{{ t('booking.summary.received') }}: {{ detail.order.created_at }}</div>
              </div>
              <a-button type="text" size="small" class="bm-panel-close" :aria-label="t('booking.closeDetail')" @click="closeDetail">
                <template #icon><CloseOutlined /></template>
              </a-button>
            </div>
          </template>
          <a-spin :spinning="detailLoading">
            <div v-if="detail" class="bm-panel-body">
              <div v-if="detail.order.booking_status === 5 || detail.order.booking_status === 6" class="bm-terminal-alert" :class="{ 'is-noshow': detail.order.booking_status === 6 }">
                <strong>{{ detail.order.booking_status === 5 ? t('booking.alert.cancelledTitle') : t('booking.alert.noShowTitle') }}</strong>
                <span>{{ detail.order.booking_status === 5 ? t('booking.alert.cancelledText') : t('booking.alert.noShowText') }}</span>
              </div>

              <section class="bm-section bm-workflow-section">
                <h3 class="bm-section-title">{{ t('booking.sections.workflow') }}</h3>
                <div class="bm-workflow">
                  <div
                    v-for="(step, index) in ['pending', 'confirmed', 'inhouse', 'checkedOut']"
                    :key="step"
                    class="bm-workflow-step"
                    :class="{ done: workflowStep(detail.order.booking_status) > index, current: workflowStep(detail.order.booking_status) === index }"
                  >
                    <span class="bm-workflow-dot">{{ index + 1 }}</span>
                    <span>{{ t(`booking.workflow.${step}`) }}</span>
                  </div>
                </div>
              </section>

              <section
                v-if="detail.order.booking_status === 1 && detail.payment.paymentStatus === 1"
                class="bm-payment-countdown"
              >
                <strong>{{ countdownText(detail.payment.paymentExpiresAt) }}</strong>
                <div>{{ t('booking.pay.awaiting') }}</div>
                <p>{{ t('booking.pay.awaitingHint') }}</p>
              </section>

              <!-- Guest & Stay Details -->
              <section class="bm-section">
                <h3 class="bm-section-title">{{ t('booking.sections.guestStay') }}</h3>
                <div class="bm-fields bm-detail-card">
                  <div class="bm-field"><span class="bm-label">{{ t('booking.columns.guest') }}</span><span class="bm-value">{{ detail.order.contact_name }}</span></div>
                  <div class="bm-field">
                    <span class="bm-label">{{ t('booking.guest.phone') }}</span>
                    <span class="bm-value">
                      {{ detail.order.contact_phone }}
                      <a-button
                        v-perm="'mch:order:guest-contact'"
                        type="link"
                        size="small"
                        class="bm-link"
                        @click="openAction('guestContact', { id: detail.order.id, order_no: detail.order.order_no })"
                      >{{ t('booking.guest.reveal') }}</a-button>
                    </span>
                  </div>
                  <div class="bm-hint">{{ t('booking.guest.maskedTip') }}</div>
                  <div class="bm-field bm-field-divider"><span class="bm-label">{{ t('booking.summary.roomType') }}</span><span class="bm-value bm-accent-value">{{ detail.order.sku_name }}</span></div>
                  <div class="bm-field"><span class="bm-label">{{ t('booking.stay.roomNo') }}</span><span class="bm-value">{{ detail.stay.roomNo || '—' }}</span></div>
                  <div class="bm-field">
                    <span class="bm-label">{{ t('booking.summary.duration') }}</span>
                    <span class="bm-value">{{ fmtDate(detail.stay.useDate) }} – {{ fmtDate(detail.stay.endDate) }} ({{ t('booking.durationNights', { n: detail.nights }) }})</span>
                  </div>
                  <div class="bm-field"><span class="bm-label">{{ t('booking.summary.hotel') }}</span><span class="bm-value">{{ detail.order.goods_name }}</span></div>
                  <div class="bm-field"><span class="bm-label">{{ t('booking.summary.channel') }}</span><span class="bm-value">{{ channelText(detail.order.booking_channel) }}</span></div>
                  <div class="bm-field"><span class="bm-label">{{ t('booking.summary.guests') }}</span><span class="bm-value">{{ detail.stay.quantity }}</span></div>
                </div>
              </section>

              <section class="bm-section">
                <h3 class="bm-section-title">{{ t('booking.stay.specialRequests') }}</h3>
                <div class="bm-detail-card bm-special-request">{{ detail.stay.specialRequests || t('booking.stay.noRequests') }}</div>
              </section>

              <!-- Payment Summary -->
              <section class="bm-section">
                <h3 class="bm-section-title">{{ t('booking.sections.payment') }}</h3>
                <div class="bm-fields bm-detail-card" :class="{ 'bm-detail-card-pay-hotel': detail.payment.payAtHotel && detail.payment.paymentStatus === 1 }">
                  <div class="bm-field"><span class="bm-label">{{ t('booking.pay.method') }}</span><span class="bm-value">{{ paymentMethodText(detail.payment.payMethod) }}</span></div>
                  <div class="bm-field">
                    <span class="bm-label">{{ t('booking.columns.payment') }}</span>
                    <span class="btag" :class="detail.payment.payAtHotel && detail.payment.paymentStatus === 1 ? 'btag-pay-hotel' : `btag-pay-${PAY_TAG[detail.payment.paymentStatus] ?? 'pending'}`">
                      {{ detail.payment.payAtHotel && detail.payment.paymentStatus === 1 ? t('booking.paymentMethod.payAtHotel') : t(`booking.paymentStatus.${PAY_TEXT_KEY[detail.payment.paymentStatus] ?? 'pending'}`) }}
                    </span>
                  </div>
                  <div class="bm-field"><span class="bm-label">{{ t('booking.pay.roomTotal') }}</span><AmountText class="bm-value" :value="detail.payment.totalAmount" /></div>
                  <div class="bm-field"><span class="bm-label">{{ t('booking.pay.discount') }}</span><AmountText class="bm-value" :value="detail.payment.discountAmount" /></div>
                  <div v-if="Number(detail.payment.addonAmount) > 0" class="bm-field"><span class="bm-label">{{ t('booking.stay.addons') }}</span><AmountText class="bm-value" :value="detail.payment.addonAmount ?? 0" /></div>
                  <template v-if="detail.payment.payAtHotel">
                    <div class="bm-field"><span class="bm-label">{{ t('booking.hotelTerms.commission') }}</span><AmountText class="bm-value" :value="detail.payment.commission ?? 0" /></div>
                    <div class="bm-field"><span class="bm-label">{{ t('booking.hotelTerms.deposit') }}</span><AmountText class="bm-value" :value="detail.payment.merchantDeposit ?? 0" /></div>
                    <div class="bm-field"><span class="bm-label">{{ t('booking.hotelTerms.fee') }}</span><AmountText class="bm-value" :value="detail.payment.transactionFee ?? 0" /></div>
                    <div class="bm-field"><span class="bm-label">{{ t('booking.hotelTerms.balance') }}</span><AmountText class="bm-value" :value="detail.payment.hotelBalance ?? 0" /></div>
                    <div class="bm-field"><span class="bm-label">{{ t('booking.hotelTerms.version') }}</span><span class="bm-value">{{ detail.payment.terms?.version ?? '-' }}</span></div>
                    <div class="bm-field"><span class="bm-label">{{ t('booking.hotelTerms.settlement') }}</span><span class="bm-value">{{ detail.payment.operationalSettlementStatus === 1 ? t('booking.hotelTerms.completed') : t('booking.hotelTerms.pending') }}</span></div>
                    <div class="bm-field"><span class="bm-label">{{ t('booking.hotelTerms.reconciliation') }}</span><span class="bm-value">{{ t(`booking.hotelTerms.reconciliationStates.${detail.payment.financialReconciliationStatus ?? 0}`) }}</span></div>
                  </template>
                  <div v-if="detail.payment.payTime" class="bm-field"><span class="bm-label">{{ t('booking.pay.payTime') }}</span><span class="bm-value">{{ detail.payment.payTime }}</span></div>
                  <div v-if="detail.payment.payTradeNo" class="bm-field"><span class="bm-label">{{ t('booking.pay.tradeNo') }}</span><span class="bm-value">{{ detail.payment.payTradeNo }}</span></div>
                  <div v-if="detail.payment.paymentStatus === 1 && detail.payment.paymentExpiresAt" class="bm-field">
                    <span class="bm-label">{{ t('booking.pay.expiresAt') }}</span><span class="bm-value">{{ detail.payment.paymentExpiresAt }}</span>
                  </div>
                  <div class="bm-field bm-field-divider bm-field-strong">
                    <span class="bm-label">{{ t('booking.pay.payAmount') }}</span>
                    <AmountText class="bm-value bm-accent-value" :value="detail.payment.payAmount" :currency="detail.order.currency" />
                  </div>
                </div>
                <div v-if="detail.payment.refunds.length" class="bm-refunds">
                  <div class="bm-label" style="margin-bottom: 4px">{{ t('booking.pay.refunds') }}</div>
                  <div v-for="r in detail.payment.refunds" :key="r.id" class="bm-refund-row">
                    <span>{{ r.refund_no }}</span>
                    <AmountText :value="r.refund_amount" type="expense" />
                  </div>
                </div>
                <div v-else class="bm-hint">{{ t('booking.pay.noRefunds') }}</div>
              </section>

              <!-- Stay Details -->
              <section class="bm-section">
                <h3 class="bm-section-title">{{ t('booking.sections.stay') }}</h3>
                <div class="bm-fields bm-detail-card">
                  <div class="bm-field"><span class="bm-label">{{ t('booking.stay.mealPlan') }}</span><span class="bm-value">{{ detail.stay.mealPlan || '—' }}</span></div>
                  <div class="bm-field"><span class="bm-label">{{ t('booking.stay.cancellationPolicy') }}</span><span class="bm-value">{{ policyText(detail.stay.cancellationPolicy) }}</span></div>
                  <div v-if="detail.stay.noShowDeadline" class="bm-field"><span class="bm-label">{{ t('booking.stay.noShowDeadline') }}</span><span class="bm-value">{{ deadlineText(detail.stay.noShowDeadline) }}</span></div>
                </div>
                <!-- 住客加购的附加服务:商户据此提供服务;金额已含在实付里,取消时全额退 -->
                <div class="bm-label" style="margin-top: 8px">{{ t('booking.stay.addons') }}</div>
                <div v-if="detail.stay.addons && detail.stay.addons.items.length" class="bm-value bm-requests">
                  <div v-for="item in detail.stay.addons.items" :key="item.key">{{ t(`properties.profile.addonsTab.items.${item.key}`) }} × {{ item.quantity }} · {{ item.amount.toLocaleString('en-US') }}</div>
                </div>
                <div v-else class="bm-value bm-requests">{{ t('booking.stay.noAddons') }}</div>
              </section>

              <!-- Internal Notes -->
              <section class="bm-section">
                <h3 class="bm-section-title">{{ t('booking.sections.notes') }}</h3>
                <a-textarea
                  v-model:value="noteDraft"
                  v-perm="'mch:order:note'"
                  :rows="3"
                  class="bm-note-input"
                  :maxlength="2000"
                  :placeholder="t('booking.notes.placeholder')"
                />
                <div class="bm-note-foot">
                  <span class="bm-hint">{{ t('booking.notes.staffOnly') }}</span>
                  <a-button v-perm="'mch:order:note'" type="text" size="small" :loading="noteSaving" :disabled="!noteDraft.trim()" @click="saveNote">
                    {{ t('booking.notes.save') }}
                  </a-button>
                </div>
                <div v-if="detail.notes.length" class="bm-notes">
                  <div v-for="n in detail.notes" :key="n.id" class="bm-note-item">
                    <div class="bm-note-meta">{{ n.author_name }} · {{ n.created_at }}</div>
                    <div class="bm-note-content">{{ n.content }}</div>
                  </div>
                </div>
                <div v-else class="bm-hint">{{ t('booking.notes.empty') }}</div>
              </section>

              <!-- Booking Timeline -->
              <section class="bm-section">
                <h3 class="bm-section-title">{{ t('booking.sections.timeline') }}</h3>
                <div v-if="timeline.length" class="bm-timeline">
                  <div v-for="ev in timeline" :key="ev.id" class="bm-timeline-item">
                    <span class="bm-dot" :class="{ 'bm-dot-fail': ev.status !== 1 }" />
                    <div class="bm-timeline-body">
                      <div class="bm-timeline-title">{{ eventText(ev) }} <span class="bm-timeline-op">· {{ operatorText(ev.operator_type) }}{{ ev.operator_name ? ` ${ev.operator_name}` : '' }}</span></div>
                      <div class="bm-timeline-time">{{ ev.created_at }}</div>
                    </div>
                  </div>
                  <a-button v-if="timeline.length < timelineTotal" type="link" size="small" @click="loadMoreTimeline">…</a-button>
                </div>
                <div v-else class="bm-hint">{{ t('booking.timeline.empty') }}</div>
              </section>

              <!-- Sync Status -->
              <section class="bm-section">
                <h3 class="bm-section-title">{{ t('booking.sections.sync') }}</h3>
                <div class="bm-fields">
                  <div class="bm-field">
                    <span class="bm-label">{{ t('booking.sync.pms') }}</span>
                    <span class="bm-value" :class="{ 'bm-sync-off': detail.sync.pms === 'not_connected' }">{{ syncText(detail.sync.pms) }}</span>
                  </div>
                  <div class="bm-field">
                    <span class="bm-label">{{ t('booking.sync.cm') }}</span>
                    <span class="bm-value" :class="{ 'bm-sync-off': detail.sync.channel === 'not_connected' }">{{ syncText(detail.sync.channel) }}</span>
                  </div>
                </div>
                <a-button v-perm="'mch:order:sync'" class="bm-force-sync" size="small" :loading="syncing" @click="forceSync">
                  {{ t('booking.sync.forceSync') }}
                </a-button>
              </section>

            </div>
          </a-spin>
          <template #footer>
            <div v-if="detail" class="bm-action-btns">
              <a-button
                v-if="detail.availableActions.includes('check-in')"
                v-perm="'mch:order:check-in'"
                type="primary"
                block
                @click="openAction('checkIn', detail.order)"
              >{{ t('booking.actions.checkIn') }}</a-button>
              <a-button
                v-if="detail.availableActions.includes('confirm')"
                v-perm="'mch:order:confirm'"
                type="primary"
                block
                @click="openAction('confirm', detail.order)"
              >{{ t('booking.actions.confirm') }}</a-button>
              <a-button
                v-if="detail.availableActions.includes('check-out')"
                v-perm="'mch:order:check-out'"
                type="primary"
                block
                @click="openAction('checkOut', detail.order)"
              >{{ t('booking.actions.checkOut') }}</a-button>
              <a-button
                v-if="detail.availableActions.includes('mark-paid')"
                v-perm="'mch:order:mark-paid'"
                type="primary"
                block
                @click="openAction('markPaid', detail.order)"
              >{{ t('booking.actions.markPaid') }}</a-button>
              <a-button
                v-if="detail.availableActions.includes('cancel')"
                v-perm="'mch:order:cancel'"
                block
                class="bm-btn-danger"
                @click="openAction('cancel', detail.order)"
              >{{ t('booking.actions.cancel') }}</a-button>
              <a-button
                v-if="detail.order.booking_status === 2"
                v-perm="'mch:order:no-show'"
                block
                class="bm-btn-warning"
                :disabled="!detail.availableActions.includes('no-show')"
                :title="!detail.availableActions.includes('no-show') ? t('booking.actions.noShowBeforeDeadline') : ''"
                @click="openAction('noShow', detail.order)"
              >{{ t('booking.actions.noShow') }}</a-button>
              <a-button
                v-if="detail.availableActions.includes('refund')"
                v-perm="'mch:order:refund'"
                block
                @click="openAction('refund', detail.order)"
              >{{ t('booking.actions.refund') }}</a-button>
              <a-button
                v-if="detail.availableActions.includes('voucher')"
                v-perm="'mch:order:voucher'"
                block
                class="bm-btn-ghost"
                @click="openAction('voucher', detail.order)"
              >{{ t('booking.actions.voucher') }}</a-button>
              <a-button
                v-if="detail.availableActions.includes('message')"
                v-perm="'mch:order:message'"
                block
                class="bm-btn-ghost"
                @click="openMessageDrawer"
              >{{ t('booking.actions.messageGuest') }}</a-button>
            </div>
            <a-button class="bm-footer-close" block @click="closeDetail">{{ t('booking.closeDetail') }}</a-button>
          </template>
        </a-drawer>
      </div>
    </div>

    <!-- 操作确认弹窗 -->
    <a-modal
      v-model:open="actionOpen"
      :title="actionTitle"
      :width="action === 'voucher' ? 560 : 480"
      :footer="action === 'guestContact' || action === 'voucher' ? null : undefined"
      :confirm-loading="submitting"
      :ok-button-props="{ style: action === 'voucher' ? { display: 'none' } : {} }"
      @ok="submitAction"
    >
      <template v-if="action === 'confirm'">
        <p class="bm-modal-text">{{ t('booking.modal.confirmText') }}</p>
        <p class="bm-modal-target">{{ targetNo }}</p>
      </template>

      <template v-else-if="action === 'checkIn'">
        <p class="bm-modal-target">{{ targetNo }}</p>
        <a-form layout="vertical">
          <a-form-item :label="t('booking.modal.roomNoLabel')">
            <a-input v-model:value="roomNoDraft" :maxlength="50" :placeholder="t('booking.modal.roomNoPlaceholder')" />
          </a-form-item>
        </a-form>
      </template>

      <template v-else-if="action === 'checkOut'">
        <p class="bm-modal-text">{{ t('booking.modal.checkOutText') }}</p>
        <p class="bm-modal-target">{{ targetNo }}</p>
      </template>

      <template v-else-if="action === 'markPaid'">
        <p class="bm-modal-text">{{ t('booking.modal.markPaidText') }}</p>
        <p class="bm-modal-target">{{ targetNo }}</p>
      </template>

      <template v-else-if="action === 'cancel'">
        <p class="bm-modal-text">{{ t('booking.modal.cancelText') }}</p>
        <p class="bm-modal-target">{{ targetNo }}</p>
        <a-form layout="vertical">
          <a-form-item :label="t('booking.modal.reasonLabel')">
            <a-textarea v-model:value="reasonDraft" :rows="3" :maxlength="500" :placeholder="t('booking.modal.reasonPlaceholder')" />
          </a-form-item>
        </a-form>
      </template>

      <template v-else-if="action === 'noShow'">
        <p class="bm-modal-text">{{ t('booking.modal.noShowText') }}</p>
        <p class="bm-modal-target">{{ targetNo }}</p>
        <a-checkbox v-if="!detail?.payment.payAtHotel" v-model:checked="waiveFee">{{ t('booking.modal.waiveLabel') }}</a-checkbox>
        <a-form v-if="waiveFee" layout="vertical" style="margin-top: 12px">
          <a-form-item :label="t('booking.modal.waiveReasonLabel')" required>
            <a-textarea v-model:value="waiveReasonDraft" :rows="2" :maxlength="500" :placeholder="t('booking.modal.waiveReasonPlaceholder')" />
          </a-form-item>
        </a-form>
      </template>

      <template v-else-if="action === 'refund'">
        <p class="bm-modal-target">{{ targetNo }}</p>
        <a-spin :spinning="!refundQuote">
          <div v-if="refundQuote" class="bm-quote">
            <div class="bm-quote-row"><span>{{ t('booking.modal.payAmountLabel') }}</span><AmountText :value="refundQuote.payAmount" /></div>
            <div class="bm-quote-row"><span>{{ t('booking.modal.cancellationFeeLabel') }}</span><AmountText :value="refundQuote.cancellationFee" type="expense" /></div>
            <div class="bm-quote-row"><span>{{ t('booking.modal.refundedAlreadyLabel') }}</span><AmountText :value="refundQuote.refundedAlready" /></div>
            <div class="bm-quote-row bm-quote-strong"><span>{{ t('booking.modal.refundableLabel') }}</span><AmountText :value="refundQuote.refundable" type="income" /></div>
          </div>
        </a-spin>
        <a-form layout="vertical" style="margin-top: 12px">
          <a-form-item :label="t('booking.modal.amountLabel')">
            <a-input-number
              v-model:value="refundAmount"
              :min="0.01"
              :max="refundQuote?.remainingRefundable ?? undefined"
              :precision="2"
              style="width: 100%"
            />
          </a-form-item>
          <a-form-item :label="t('booking.modal.reasonLabel')">
            <a-textarea v-model:value="refundReason" :rows="2" :maxlength="500" :placeholder="t('booking.modal.reasonPlaceholder')" />
          </a-form-item>
        </a-form>
        <p class="bm-hint">{{ t('booking.modal.fullRefundNote') }}</p>
      </template>

      <template v-else-if="action === 'voucher'">
        <div v-if="voucher" id="voucher-print-area" class="bm-voucher">
          <div class="bm-voucher-brand">mTrip</div>
          <h2 class="bm-voucher-title">{{ t('booking.modal.voucherTitle') }}</h2>
          <div class="bm-voucher-no">{{ voucher.orderNo }}</div>
          <div class="bm-fields">
            <div class="bm-field"><span class="bm-label">{{ t('booking.summary.hotel') }}</span><span class="bm-value">{{ voucher.goodsName }}</span></div>
            <div class="bm-field"><span class="bm-label">{{ t('booking.summary.roomType') }}</span><span class="bm-value">{{ voucher.skuName }}</span></div>
            <div class="bm-field"><span class="bm-label">{{ t('booking.modal.guest') }}</span><span class="bm-value">{{ voucher.guestName }} · {{ voucher.guestPhone }}</span></div>
            <div class="bm-field"><span class="bm-label">{{ t('booking.summary.checkIn') }}</span><span class="bm-value">{{ fmtDate(voucher.useDate) }}</span></div>
            <div class="bm-field"><span class="bm-label">{{ t('booking.summary.checkOut') }}</span><span class="bm-value">{{ fmtDate(voucher.endDate) }}</span></div>
            <div class="bm-field"><span class="bm-label">{{ t('booking.summary.guests') }}</span><span class="bm-value">{{ voucher.quantity }}</span></div>
            <div v-if="voucher.roomNo" class="bm-field"><span class="bm-label">{{ t('booking.stay.roomNo') }}</span><span class="bm-value">{{ voucher.roomNo }}</span></div>
            <div class="bm-field"><span class="bm-label">{{ t('booking.pay.payAmount') }}</span><AmountText class="bm-value" :value="voucher.payAmount" /></div>
            <div v-if="voucher.verifyCode" class="bm-field"><span class="bm-label">{{ t('order.verifyCode') }}</span><span class="bm-value bm-voucher-code">{{ voucher.verifyCode }}</span></div>
            <div class="bm-field"><span class="bm-label">{{ t('booking.modal.issuedAt') }}</span><span class="bm-value">{{ voucher.issuedAt }}</span></div>
          </div>
        </div>
        <a-button type="primary" block style="margin-top: 12px" @click="printVoucher">{{ t('booking.modal.print') }}</a-button>
      </template>

      <template v-else-if="action === 'guestContact'">
        <div v-if="guestContact" class="bm-fields">
          <div class="bm-field"><span class="bm-label">{{ t('booking.columns.guest') }}</span><span class="bm-value">{{ guestContact.name }}</span></div>
          <div class="bm-field"><span class="bm-label">{{ t('booking.guest.phone') }}</span><span class="bm-value">{{ guestContact.phone }}</span></div>
        </div>
        <p class="bm-hint" style="margin-top: 8px">{{ t('booking.guest.revealTip') }}</p>
      </template>
    </a-modal>

    <!-- 住客消息抽屉(§9.2:气泡会话 + 底部输入,会话结束禁发) -->
    <a-drawer
      v-model:open="msgDrawerOpen"
      :title="msgThread ? `${t('booking.msg.title')} · ${msgThread.guestName}` : t('booking.msg.title')"
      :width="420"
      class="bm-msg-drawer"
    >
      <a-spin :spinning="msgLoading">
        <div ref="msgListRef" class="bm-msg-body">
          <template v-if="msgThread">
            <div v-if="!msgThread.messages.length" class="bm-hint">{{ t('booking.msg.empty') }}</div>
            <div
              v-for="m in msgThread.messages"
              :key="m.id"
              class="bm-msg-row"
              :class="{ 'bm-msg-mine': m.sender_type === 2 }"
            >
              <div class="bm-msg-bubble">{{ m.content }}</div>
              <div class="bm-msg-time">{{ m.created_at }}</div>
            </div>
          </template>
        </div>
      </a-spin>
      <template #footer>
        <div v-if="msgThread && msgThread.status === 1" class="bm-hint">{{ t('booking.msg.closed') }}</div>
        <div v-else class="bm-msg-input">
          <a-textarea
            v-model:value="msgDraft"
            :rows="2"
            :maxlength="2000"
            :placeholder="t('booking.msg.placeholder')"
            style="flex: 1"
          />
          <a-button type="primary" :loading="msgSending" :disabled="!msgDraft.trim()" @click="sendGuestMessage">
            {{ t('booking.msg.send') }}
          </a-button>
        </div>
      </template>
    </a-drawer>
  </PageContainer>
</template>

<style scoped lang="less">
/* Booking Management:按 Figma 原型实测值还原(色值/尺寸见原型测量基线) */
.bm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 20px;
}
.bm-title {
  margin: 0;
  font-size: 20px;
  line-height: 1.5;
  font-weight: 700;
  color: #0f172a;
}
.bm-subtitle {
  max-width: 488px;
  margin: 4px 0 0;
  font-size: 14px;
  line-height: 1.5;
  color: #64748b;
}
.bm-header-actions {
  display: flex;
  gap: 16px;
}
.bm-guide-btn,
.bm-export-btn {
  height: 41px;
  padding: 0 16px;
  border-radius: 8px;
  box-shadow: none;
  font-size: 14px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  white-space: nowrap;
}
.bm-export-btn,
.bm-action-btns {
  --mtrip-primary: #4169ed;
}

/* 工具条 */
.bm-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;

  :deep(.bm-input.ant-input-affix-wrapper) {
    height: 45px;
    align-items: center;
    gap: 12px;
    padding: 0 16px;
    border-radius: 8px !important;
    background: #fff !important;
  }
  :deep(.ant-input-prefix) {
    margin-inline-end: 0;
    font-size: 18px;
  }
}
.bm-input {
  flex: 1;
  min-width: 0;

  :deep(input.ant-input) {
    min-height: 0 !important;
    height: 100%;
    padding-top: 0;
    padding-bottom: 0;
    line-height: 21px;
    font-size: 14px !important;
    background: transparent !important;
  }
}
.bm-filter-btn {
  width: 45px;
  height: 45px;
  padding: 0;
  border-radius: 8px;
  border-color: #e2e8f0;
  color: #64748b;
}

/* More Filters 弹层内容 */
.bm-more {
  width: 300px;
}
.bm-more-title {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1px;
  color: #94a3b8;
  margin-bottom: 10px;
}
.bm-more-field {
  margin-bottom: 10px;
}
.bm-more-label {
  font-size: 11px;
  color: #64748b;
  margin-bottom: 4px;
}
.bm-more-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
}

/* 页签 */
.bm-tabs {
  display: flex;
  gap: 8px;
  margin-bottom: 20px;
  overflow-x: auto;
}
.bm-tab {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 37px;
  padding: 7px 16px;
  border: 1px solid #e2e8f0;
  border-radius: 999px;
  background: #fff;
  font-size: 14px;
  line-height: 21px;
  font-weight: 600;
  color: #1b1d30;
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.15s ease, background 0.15s ease, border-color 0.15s ease;

  &.active {
    color: #fff;
    border-color: #4169ed;
    background: #4169ed;
  }
}

/* 列表 */
.bm-body {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}
.bm-table-card {
  flex: 1;
  min-width: 0;
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  overflow: hidden;

  :deep(.ant-table) {
    font-family: Inter, 'Plus Jakarta Sans', system-ui, sans-serif;
    font-size: 14px;
  }
  :deep(.ant-table-thead > tr > th) {
    height: 46px;
    padding: 12px 16px;
    font-size: 12px;
    font-weight: 700;
    color: #626775;
    background: #f8fafc;
    border-bottom: 1px solid #e2e8f0;
  }
  :deep(.ant-table-tbody > tr > td) {
    height: 54px;
    padding: 12px 16px;
    color: #64748b;
    border-bottom: 1px solid #edf0f4;
  }
  :deep(.ant-table-thead > tr > th:first-child),
  :deep(.ant-table-tbody > tr > td:first-child) {
    padding-left: 24px;
  }
  :deep(.ant-table-tbody > tr:last-child > td) {
    border-bottom: 0;
  }
  :deep(.ant-table-tbody > tr:hover > td) {
    background: #f7f9ff;
  }
  :deep(.ant-table-tbody > tr.bm-row-active > td) {
    background: #eef2ff;
  }
  :deep(.ant-table-tbody > tr) {
    cursor: pointer;
  }
  :deep(.amount-text) {
    color: #172033;
    font-weight: 600;
    white-space: nowrap;
  }
}
.bm-booking-id {
  padding: 0;
  border: 0;
  background: none;
  color: #4169ed;
  font: inherit;
  font-weight: 700;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.bm-guest {
  color: #172033;
  font-weight: 600;
}
.bm-dates {
  color: #697386;
  white-space: nowrap;
}
.bm-payment-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}
.bm-countdown {
  color: #c2410c;
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
/* 状态标签(原型实测色值) */
.btag {
  display: inline-flex;
  align-items: center;
  padding: 4px 8px;
  border-radius: 6px;
  font-size: 12px;
  line-height: 18px;
  font-weight: 600;
  white-space: nowrap;
}
.btag-confirmed {
  background: #eef3ff;
  color: #4776ed;
}
.btag-pending {
  background: #fff3e9;
  color: #dd7a25;
}
.btag-checkedin {
  background: #e8f8ed;
  color: #32a75a;
}
.btag-checkedout {
  background: #f1f5f9;
  color: #7c8799;
}
.btag-cancelled {
  background: #fef2f2;
  color: #df4c5b;
}
.btag-noshow {
  background: #fff0f1;
  color: #ce3e50;
}
.btag-pay-paid {
  background: #e8f8ed;
  color: #32a75a;
}
.btag-pay-pending {
  background: #f1f3f7;
  color: #7c8799;
}
.btag-pay-refunded {
  background: #fff0f1;
  color: #df4c5b;
}
.btag-pay-failed {
  background: #fef2f2;
  color: #df4c5b;
}
.btag-pay-hotel {
  background: #fff4e9;
  color: #c8752a;
}

/* Figma: 380px 右侧遮罩抽屉，头部固定、内容独立滚动。 */
:global(.bm-detail-drawer .ant-drawer-content) {
  border-left: 1px solid #e2e8f0;
  border-radius: 0;
}
:global(.bm-detail-drawer .ant-drawer-footer) {
  max-height: 40vh;
  overflow-y: auto;
}
.bm-panel-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.bm-panel-heading {
  min-width: 0;
}
.bm-panel-received {
  margin-top: 4px;
  font-size: 12px;
  font-weight: 400;
  color: #94a3b8;
}
.bm-panel-no {
  font-size: 18px;
  font-weight: 700;
  line-height: 1.5;
  color: #1b1d30;
  overflow-wrap: anywhere;
}
.bm-panel-close {
  margin-left: auto;
  color: #94a3b8;
}
.bm-panel-body {
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.bm-terminal-alert {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border: 1px solid #fecaca;
  border-radius: 10px;
  background: #fff7f7;
  color: #991b1b;
  font-size: 12px;
}
.bm-terminal-alert.is-noshow {
  border-color: #fed7aa;
  background: #fffaf2;
  color: #9a3412;
}
.bm-workflow {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.bm-workflow-step {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  color: #94a3b8;
  font-size: 10px;
  text-align: center;
}
.bm-workflow-step::before {
  content: '';
  position: absolute;
  top: 17px;
  right: calc(50% + 29px);
  width: calc(100% - 58px);
  height: 2px;
  background: #e2e8f0;
  z-index: 0;
}
.bm-workflow-step:first-child::before {
  display: none;
}
.bm-workflow-step.done::before,
.bm-workflow-step.current::before {
  background: #4169ed;
}
.bm-workflow-dot {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid #e2e8f0;
  border-radius: 50%;
  background: #f8fafc;
  font-size: 12px;
  font-weight: 700;
}
.bm-workflow-step.done,
.bm-workflow-step.current {
  color: #4169ed;
  font-weight: 600;
}
.bm-workflow-step.done .bm-workflow-dot,
.bm-workflow-step.current .bm-workflow-dot {
  border-color: #4169ed;
  background: #4169ed;
  color: #fff;
}
.bm-section-title {
  margin: 0 0 12px;
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  color: #626775;
  display: flex;
  align-items: center;
  gap: 8px;
}
.bm-fields {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.bm-field {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}
.bm-detail-card {
  padding: 16px;
  border-radius: 8px;
  background: #f6f8fa;

  &.bm-fields { gap: 10px; }
  .bm-field { align-items: baseline; }
  .bm-label {
    flex: 0 0 auto;
    max-width: 48%;
    font-size: 12px;
    font-weight: 400;
    text-transform: none;
    letter-spacing: 0;
  }
  .bm-value {
    min-width: 0;
    font-size: 14px;
    font-weight: 600;
    color: #1b1d30;
    overflow-wrap: anywhere;
  }
  .bm-accent-value { color: #4169ed; }
  .bm-field-strong .bm-value { font-size: 16px; }
}
.bm-detail-card-pay-hotel {
  box-shadow: inset 0 0 0 1px #fdba74;
}
.bm-field-divider {
  padding-top: 10px;
  border-top: 1px solid #e2e8f0;
}
.bm-special-request {
  color: #9a3412;
  font-size: 14px;
  font-weight: 600;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.bm-label {
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: #64748b;
}
.bm-value {
  font-size: 12px;
  font-weight: 500;
  color: #0f172a;
  text-align: right;
  word-break: break-word;
}
.bm-field-strong .bm-label,
.bm-field-strong .bm-value {
  font-weight: 700;
}
.bm-payment-countdown {
  padding: 12px;
  border: 1px solid #c2410c;
  border-radius: 8px;
  background: #fff7ed;
  color: #9a3412;
  font-size: 14px;
}
.bm-payment-countdown p {
  margin: 4px 0 0;
  font-size: 12px;
}
.bm-payment-countdown strong {
  display: block;
  margin-bottom: 8px;
  font-variant-numeric: tabular-nums;
  font-size: 24px;
  letter-spacing: 0.12em;
  text-align: center;
}
.bm-note-input.ant-input {
  min-height: 80px !important;
  padding: 12px;
  border-radius: 8px !important;
  background: #fff !important;
}
.bm-hint {
  font-size: 11px;
  color: #94a3b8;
  margin-top: 6px;
}
.bm-refunds {
  margin-top: 8px;
}
.bm-refund-row {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: #334155;
  padding: 4px 0;
  border-top: 1px dashed #f1f5f9;
}
.bm-requests {
  text-align: left;
  margin-top: 4px;
}
.bm-note-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 4px;
}
.bm-notes {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.bm-note-item {
  background: #f8fafc;
  border-radius: 8px;
  padding: 8px 10px;
}
.bm-note-meta {
  font-size: 10px;
  color: #94a3b8;
  margin-bottom: 2px;
}
.bm-note-content {
  font-size: 12px;
  color: #334155;
  white-space: pre-wrap;
}
.bm-timeline {
  display: flex;
  flex-direction: column;
}
.bm-timeline-item {
  display: flex;
  gap: 8px;
  padding: 6px 0;
}
.bm-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #2563eb;
  margin-top: 4px;
  flex-shrink: 0;
}
.bm-dot-fail {
  background: #dc2626;
}
.bm-timeline-title {
  font-size: 12px;
  font-weight: 500;
  color: #0f172a;
}
.bm-timeline-op {
  font-size: 11px;
  font-weight: 400;
  color: #94a3b8;
}
.bm-timeline-time {
  font-size: 11px;
  color: #94a3b8;
}
.bm-sync-off {
  color: #dc2626;
}
.bm-force-sync {
  margin-top: 8px;
  background: #eff6ff;
  border-color: #bfdbfe;
  color: #1d4ed8;
  border-radius: 8px;
}
.bm-link {
  padding: 0;
  height: auto;
  font-size: 11px;
}

/* Actions 区按钮(原型配色) */
.bm-action-btns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;

  :deep(.ant-btn) {
    height: 42px;
    border-radius: 8px;
    font-size: 13px;
  }
  :deep(.ant-btn-primary) {
    grid-column: 1 / -1;
    height: 45px;
  }
}
.bm-footer-close {
  height: 42px;
  border-radius: 8px;
  background: #f6f8fa;
}
.bm-action-btns:has(> .ant-btn) + .bm-footer-close {
  margin-top: 8px;
}
.bm-btn-danger {
  border-color: #dc2626 !important;
  color: #dc2626 !important;
}
.bm-btn-warning:not(:disabled) {
  border-color: #fed7aa !important;
  color: #ea580c !important;
}
.bm-btn-ghost {
  border-color: #e2e8f0;
  color: #475569;
}

/* 住客消息抽屉 */
.bm-msg-body {
  min-height: 240px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-bottom: 8px;
}
.bm-msg-row {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
.bm-msg-mine {
  align-items: flex-end;
}
.bm-msg-bubble {
  max-width: 85%;
  padding: 8px 12px;
  border-radius: 10px;
  background: #f1f5f9;
  color: #0f172a;
  font-size: 13px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}
.bm-msg-mine .bm-msg-bubble {
  background: #2563eb;
  color: #fff;
}
.bm-msg-time {
  margin-top: 4px;
  font-size: 11px;
  color: #94a3b8;
}
.bm-msg-input {
  display: flex;
  gap: 8px;
  align-items: flex-end;
}

/* 弹窗内容 */
.bm-modal-text {
  margin: 0 0 8px;
  font-size: 13px;
  color: #334155;
}
.bm-modal-target {
  margin-bottom: 12px;
  font-size: 13px;
  font-weight: 600;
  color: #0f172a;
}
.bm-quote {
  background: #f8fafc;
  border-radius: 8px;
  padding: 10px 12px;
}
.bm-quote-row {
  display: flex;
  justify-content: space-between;
  padding: 3px 0;
  font-size: 12px;
  color: #334155;
}
.bm-quote-strong {
  margin-top: 4px;
  padding-top: 6px;
  border-top: 1px solid #e2e8f0;
  font-weight: 700;
  color: #0f172a;
}

/* 凭证 */
.bm-voucher {
  padding: 8px;
}
.bm-voucher-brand {
  font-size: 14px;
  font-weight: 700;
  color: #2563eb;
}
.bm-voucher-title {
  margin: 8px 0 2px;
  font-size: 16px;
  color: #0f172a;
}
.bm-voucher-no {
  margin-bottom: 12px;
  color: #2563eb;
  font-weight: 600;
}
.bm-voucher-code {
  font-family: monospace;
  letter-spacing: 2px;
  font-size: 14px;
}

@media (max-width: 600px) {
  .bm-header {
    align-items: stretch;
    flex-direction: column;
    gap: 12px;
  }
  .bm-export-btn {
    flex: 1;
  }
  .bm-header-actions {
    gap: 8px;
  }
  .bm-tabs {
    margin-right: -16px;
    padding-right: 16px;
  }
}
</style>

<!-- 凭证打印:弹窗传送至 body,需全局规则隐藏其余内容 -->
<style>
@media print {
  body * {
    visibility: hidden;
  }
  #voucher-print-area,
  #voucher-print-area * {
    visibility: visible;
  }
  #voucher-print-area {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    padding: 24px;
  }
}
</style>

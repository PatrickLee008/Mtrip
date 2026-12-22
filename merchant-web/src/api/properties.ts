import { get, request } from '@/utils/http';
import type { PageData } from '@/api/types';

const propertyHeaders = (propertyId: number) => ({ 'X-Mtrip-Property-Id': String(propertyId) });

export interface PropertyRow {
  id: number;
  merchant_id: number;
  merchant_name: string;
  store_name: string;
  business_type: string;
  address: string;
  images: string[];
  status: number;
  kyc_status: number;
  kyc_version: number;
  content_status: number;
  content_approved_version: number;
  publish_status: number;
  operating_status: number;
  display_enabled: number;
  live_room_count: number;
  declared_room_type_count?: number | null;
  latest_content_review_status?: number | null;
  latest_content_reject_reason?: string | null;
  source_business_id?: number | null;
}

export interface PropertyKycDocument {
  id: number;
  docType: string;
  name: string;
  required: boolean;
  uploaded: boolean;
  fileName: string;
  fileSize: string;
  status: number;
  rejectReason: string;
}

export interface PropertyKyc {
  propertyId: number;
  propertyName: string;
  merchantId: number;
  businessType: string;
  location: string;
  roomTypes: number;
  image: string;
  kycStatus: number;
  kycVersion: number;
  rejectReason: string;
  documents: PropertyKycDocument[];
}

export interface PropertyProfileResult {
  property: PropertyRow & Record<string, unknown>;
  editable: Record<string, unknown>;
  latestRevision: (Record<string, unknown> & { status: number; reject_reason: string }) | null;
  metrics: {
    roomTypes: string[];
    totalRooms: number;
    guestRating: number;
    guestReviewCount: number;
    /** 站点/物业币种,金额输入框右侧的胶囊用(与房型页同源:hotel_room_type.currency) */
    currency: string;
  };
}

export interface PropertyImage {
  url: string;
  enabled: boolean;
}

export type AmenityCategory = 'essential' | 'reception' | 'dining' | 'tags';

export interface PropertyAmenity {
  id: string;
  category: AmenityCategory;
  name: string;
  icon: string;
  description: string;
  enabled: boolean;
  highlighted: boolean;
}

/** Long Stay Details 页签(Figma 696:4375 / 747:5592) */
export interface LongStayPromotion {
  id: string;
  name: string;
  discount: number;
  status: boolean;
}

export interface LongStayBenefit {
  id: string;
  name: string;
  status: boolean;
  bold: boolean;
}

export interface PropertyLongStay {
  promotions: LongStayPromotion[];
  benefits: LongStayBenefit[];
}

/** Hotel Policies 页签(Figma 696:4711 / 748:7074) */
export interface PolicyBooking {
  cancellation: string;
  prepayment: string;
  taxesFees: string;
  /** 是否支持到店付款(随资料审核发布;C 端筛选读它,支付流程本期未接) */
  payAtHotel: boolean;
}

export interface PolicyCheckIn {
  time: string;
  description: string;
  documents: string[];
}

export interface PolicyCheckOut {
  time: string;
  description: string;
}

export interface PolicyChild {
  id: string;
  name: string;
  description: string;
  amount: string;
  /** 该条政策金额用的币种(弹窗右侧下拉所选);纯数字金额在卡片上按它补前缀 */
  currency: string;
  unit: string;
  status: boolean;
}

export interface PolicyRule {
  id: string;
  name: string;
  description: string;
  icon: string;
  status: boolean;
}

export interface PropertyPolicies {
  booking: PolicyBooking;
  checkIn: PolicyCheckIn;
  checkOut: PolicyCheckOut;
  /** status=0 表示该条宠物政策停用(编辑稿卡头是一个开关) */
  pet: { description: string; status: boolean };
  children: PolicyChild[];
  rules: PolicyRule[];
}

/**
 * Nearby Attraction 页签(Figma 696:4914 / 772:6252)。
 * 一张卡 = 一张图片 + 若干「地点」(`stops`):卡面上每个地点一行(36 圆形图标 + 名称 + 路程),
 * 地点之间用竖直虚线相连(机场 → 景点 这类行程写法)。
 */
export interface NearbyStop {
  id: string;
  icon: string;
  name: string;
  travelTime: string;
  travelMode: string;
  distance: string;
}

export interface NearbyAttraction {
  id: string;
  image: string;
  status: boolean;
  stops: NearbyStop[];
}

export function emptyLongStay(): PropertyLongStay {
  return { promotions: [], benefits: [] };
}

/** 附加服务固定 7 项与计价维度(与后端 shared HotelAddons::KEYS / UNITS 一致) */
export const ADDON_KEYS = ['breakfast', 'airport_transfer', 'spa', 'laundry', 'room_service', 'extra_bed', 'late_checkout'] as const;
export const ADDON_UNITS = ['person', 'night', 'room'] as const;
export type AddonKey = (typeof ADDON_KEYS)[number];
export type AddonUnit = (typeof ADDON_UNITS)[number];

/** 一项附加服务:金额 = price × 选中维度的乘积(都不选 = 按次);随物业资料审核发布 */
export interface PropertyAddon {
  key: string;
  enabled: boolean;
  price: number;
  units: AddonUnit[];
  description: string;
}

export function emptyPolicies(): PropertyPolicies {
  return {
    booking: { cancellation: '', prepayment: '', taxesFees: '', payAtHotel: false },
    checkIn: { time: '', description: '', documents: [] },
    checkOut: { time: '', description: '' },
    pet: { description: '', status: true },
    children: [],
    rules: [],
  };
}

export function apiPropertyList(params: Record<string, unknown> = {}): Promise<PageData<PropertyRow>> {
  return get('/merchant/properties/list', params);
}

export function apiPropertySave(input: {
  propertyId?: number; merchantId?: number; propertyName: string; businessType: string;
  roomTypes: number; location: string; image?: File;
}): Promise<{ propertyId: number; kycStatus: number }> {
  const { propertyId, image, ...fields } = input;
  const data = new FormData();
  if (propertyId) data.append('propertyId', String(propertyId));
  for (const [key, value] of Object.entries(fields)) {
    if (value != null) data.append(key, String(value));
  }
  if (image) data.append('image', image);
  return request({
    method: 'POST',
    url: '/merchant/properties/save',
    data,
    ...(propertyId ? { headers: propertyHeaders(propertyId) } : {}),
  });
}

export function apiPropertyKyc(propertyId: number): Promise<PropertyKyc> {
  return request({ method: 'GET', url: '/merchant/properties/kyc', params: { propertyId }, headers: propertyHeaders(propertyId) });
}

export function apiPropertyKycUpload(propertyId: number, docType: string, file: File): Promise<{ documentId: number; docType: string; fileName: string; fileSize: string }> {
  const data = new FormData();
  data.append('propertyId', String(propertyId));
  data.append('docType', docType);
  data.append('file', file);
  return request({ method: 'POST', url: '/merchant/properties/kyc/upload', data, headers: propertyHeaders(propertyId) });
}

export function apiPropertyKycSubmit(propertyId: number): Promise<{ propertyId: number; kycStatus: number; kycVersion: number }> {
  return request({ method: 'POST', url: '/merchant/properties/kyc/submit', data: { propertyId }, headers: propertyHeaders(propertyId) });
}

export function apiPropertyProfile(propertyId: number): Promise<PropertyProfileResult> {
  return request({ method: 'GET', url: '/merchant/properties/profile', params: { propertyId }, headers: propertyHeaders(propertyId) });
}

export function apiPropertyProfileSave(data: Record<string, unknown>): Promise<{ propertyId: number; revisionId: number; version: number; reviewStatus: number }> {
  const propertyId = Number(data.propertyId || 0);
  return request({ method: 'POST', url: '/merchant/properties/profile/save', data, headers: propertyHeaders(propertyId) });
}

export function apiPropertyProfileImageUpload(propertyId: number, file: File): Promise<{ url: string; name: string }> {
  const data = new FormData();
  data.append('propertyId', String(propertyId));
  data.append('file', file);
  return request({ method: 'POST', url: '/merchant/properties/profile/media/upload', data, headers: propertyHeaders(propertyId) });
}

export function apiPropertyPublish(propertyId: number, enabled: boolean): Promise<{ propertyId: number; publishStatus: number }> {
  return request({
    method: 'POST',
    url: '/merchant/properties/publish',
    data: { propertyId, enabled: enabled ? 1 : 0 },
    headers: propertyHeaders(propertyId),
  });
}

export interface LongStayProposal {
  id: number;
  property_id: number;
  min_nights: number;
  max_nights: number;
  discount_rate: number;
  starts_at: string | null;
  ends_at: string | null;
  details: string;
  reason: string;
  state: string;
  previous_id: number | null;
}

export function apiLongStayProposals(propertyId: number, page: number): Promise<PageData<LongStayProposal>> {
  return request({ method: 'GET', url: '/merchant/properties/longstay/proposals', params: { propertyId, page }, headers: propertyHeaders(propertyId) });
}

export function apiProposeLongStay(propertyId: number, data: Record<string, unknown>): Promise<{ id: number }> {
  return request({ method: 'POST', url: '/merchant/properties/longstay/propose', data: { ...data, propertyId }, headers: propertyHeaders(propertyId) });
}

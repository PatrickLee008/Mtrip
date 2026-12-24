import { get, post } from '@/utils/http';
import type { PageData } from '@/api/types';

/** 带货达人与联盟(Super Admin Portal Phase 2,marketing-service /api/v1/admin/affiliate/*) */
type Row = Record<string, any>;

export interface AffiliatePayoutProvider {
  id: number;
  site_id: number;
  kind: 'bank' | 'wallet';
  name: string;
  enabled: number;
}

export interface AffiliatePayoutAccountSummary {
  id: number;
  provider_name: string;
  number_suffix: string;
  provider_enabled: number;
  status: number;
  version: number;
  review_note: string;
}

export function apiAffiliatePayoutProviders(siteId: number): Promise<AffiliatePayoutProvider[]> {
  return get('/admin/affiliate/payout-providers', { siteId });
}

export function apiSaveAffiliatePayoutProvider(data: {
  siteId: number; id?: number; kind?: 'bank' | 'wallet'; name?: string; enabled: number;
}): Promise<null> {
  return post('/admin/affiliate/payout-providers/save', data);
}

export function apiAffiliatePayoutAccounts(affiliateId: number): Promise<AffiliatePayoutAccountSummary[]> {
  return get('/admin/affiliate/payout-accounts', { affiliateId });
}

export function apiInspectAffiliatePayoutAccount(id: number): Promise<{ holderName: string; accountNumber: string; version: number }> {
  return post('/admin/affiliate/payout-accounts/inspect', { id });
}

export function apiReviewAffiliatePayoutAccount(data: { id: number; version: number; status: number; reason: string }): Promise<null> {
  return post('/admin/affiliate/payout-accounts/review', data);
}

// ---------- 申请审核 ----------
export function apiAffiliateApplications(params: Record<string, unknown>): Promise<PageData<Row>> {
  return get<PageData<Row>>('/admin/affiliate/application/list', params);
}
export function apiAffiliateAppApprove(id: number, commissionRate?: number): Promise<{ partnerId: number }> {
  return post('/admin/affiliate/application/approve', { id, commissionRate });
}
export function apiAffiliateAppReject(id: number, reason: string): Promise<null> {
  return post('/admin/affiliate/application/reject', { id, reason });
}

// ---------- 合作方名录 ----------
export function apiAffiliatePartners(params: Record<string, unknown>): Promise<PageData<Row>> {
  return get<PageData<Row>>('/admin/affiliate/partner/list', params);
}
export function apiAffiliatePartnerToggle(id: number): Promise<{ status: number }> {
  return post('/admin/affiliate/partner/toggle-status', { id });
}

export interface ConsumerAffiliateAccess {
  user: { id: number; site_id: number; nickname: string; user_status: number };
  profile: { id: number; affiliate_type: string; status: number; activated_at: string } | null;
  history: { id: number; previous_status: number; new_status: number; operator_id: number; reason: string; created_at: string }[];
}

export function apiConsumerAffiliateAccess(userId: number): Promise<ConsumerAffiliateAccess> {
  return get('/admin/affiliate/partner/consumer-access', { userId });
}

export function apiSetConsumerAffiliateAccess(data: {
  userId: number; status: number; expectedStatus: number; affiliateType: string; reason: string;
}): Promise<{ profileId: number; status: number }> {
  return post('/admin/affiliate/partner/consumer-access', data);
}

// ---------- 联盟计划 ----------
export function apiAffiliateProgram(): Promise<{ commissionRules: Row[]; rewardRules: Row[]; settings: Row[] }> {
  return get('/admin/affiliate/program');
}
export function apiAffiliateProgramSave(data: Record<string, unknown>): Promise<{ id: number }> {
  return post('/admin/affiliate/program/save', data);
}

// ---------- 联盟折扣码 ----------
export function apiAffiliateCodes(params: Record<string, unknown>): Promise<PageData<Row>> {
  return get<PageData<Row>>('/admin/affiliate/code/list', params);
}
export function apiAffiliateCodeSave(data: Record<string, unknown>): Promise<{ id: number }> {
  return post('/admin/affiliate/code/save', data);
}
export function apiAffiliateCodeDelete(id: number): Promise<null> {
  return post('/admin/affiliate/code/delete', { id });
}

// ---------- 奖励钱包 ----------
export function apiAffiliateCommissionLog(params: Record<string, unknown>): Promise<PageData<Row>> {
  return get<PageData<Row>>('/admin/affiliate/wallet/commission-log', params);
}
export function apiAffiliateWithdraws(params: Record<string, unknown>): Promise<PageData<Row>> {
  return get<PageData<Row>>('/admin/affiliate/wallet/withdraw-list', params);
}
export function apiAffiliateWithdrawPay(id: number, action: string, reference: string, reason: string): Promise<null> {
  return post('/admin/affiliate/wallet/withdraw-pay', { id, action, reference, reason });
}
export function apiAffiliateWalletAdjust(partnerId: number, amount: number): Promise<null> {
  return post('/admin/affiliate/wallet/adjust', { partnerId, amount });
}

// ---------- 反欺诈 ----------
export function apiAffiliateFraud(params: Record<string, unknown>): Promise<PageData<Row>> {
  return get<PageData<Row>>('/admin/affiliate/fraud/list', params);
}
export function apiAffiliateFraudHandle(data: Record<string, unknown>): Promise<null> {
  return post('/admin/affiliate/fraud/handle', data);
}

// ---------- 推荐返利记录(C 端 Referral,user-service)----------
export function apiAffiliateReferral(params: Record<string, unknown>): Promise<PageData<Row>> {
  return get<PageData<Row>>('/admin/user/referral-list', params);
}

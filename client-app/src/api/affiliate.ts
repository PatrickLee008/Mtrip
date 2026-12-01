import { get, post } from './request';
import type { PageData } from './types';

export interface AffiliateSummary {
  totals: Record<'available' | 'pending' | 'held' | 'withdrawn' | 'booking' | 'referral' | 'inProgress' | 'completed' | 'totalEarned', number | string>;
  rule: { minimum: string; maximum: string; eta: string; freeze_days: number } | null;
}

export interface AffiliateRecord {
  id: number; amount: string; created_at: string; updated_at?: string; goods_name?: string;
  kind?: string; order_no?: string; state?: string; ready_at?: string;
  provider?: string; number_suffix?: string; status?: string; reference?: string; reason?: string; eta?: string;
}

const base = '/api/v1/app/user/affiliate/';
export const affiliateSummary = () => get<AffiliateSummary>(base + 'dashboard');
export const affiliateHistory = (type: string, page: number) =>
  get<PageData<AffiliateRecord>>(base + 'history', { type, page, pageSize: 20 });
export const submitWithdrawal = (accountId: number, amount: string, requestKey: string) =>
  post<{ id: number }>(base + 'withdraw', { accountId, amount, requestKey });
export const cancelWithdrawal = (id: number) => post(base + 'cancel', { id });
export const removePayoutAccount = (id: number, version: number) =>
  post(base + 'payout-accounts/remove', { id, version });

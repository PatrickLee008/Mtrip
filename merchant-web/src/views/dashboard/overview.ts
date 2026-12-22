import type { DashboardStats } from '@/api/stats';

export const propertyPageSize = 10;

export function propertyRows(rows: DashboardStats['propertyPerformance'], page: number) {
  const start = (page - 1) * propertyPageSize;
  return rows.slice(start, start + propertyPageSize);
}

export function dashboardTimestamp({ siteUpdatedAt, updatedAt }: DashboardStats) {
  // 保留服务端给出的站点偏移，不能再转换到浏览器所在时区。旧接口只返回 UTC。
  if (!siteUpdatedAt) return updatedAt ? `${updatedAt} UTC` : '';
  return siteUpdatedAt.replace('T', ' ').replace(/([+-]\d{2}:\d{2})$/, ' UTC$1');
}

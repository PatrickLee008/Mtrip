import type { PageData } from '@shared';

export interface Site { id: number; site_name: string; currency: string }
export interface Hotel {
  id: number; title: string; address: string; image: string; price: number | null; currency: string;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid record');
  return value as Record<string, unknown>;
}

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('Invalid list');
  return value;
}

function positive(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) throw new Error('Invalid ID');
  return value;
}

function text(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function site(value: unknown): Site {
  const item = record(value);
  if (!text(item.site_name) || !text(item.currency)) throw new Error('Invalid site');
  return { id: positive(item.id), site_name: text(item.site_name), currency: text(item.currency) };
}

export function readSite(data: unknown, id: number) {
  const result = site(record(data).site);
  if (result.id !== id) throw new Error('Site mismatch');
  return result;
}

export function sites(data: unknown) {
  return list(data).map(site);
}

function hotel(value: unknown): Hotel {
  const item = record(value);
  const title = text(item.property_name) || text(item.goods_name);
  if (!title) throw new Error('Missing hotel name');
  const price = Number(item.minPrice);
  return {
    id: positive(item.property_id ?? item.id), title,
    address: text(item.address), image: text(item.cover_image), currency: text(item.currency),
    price: Number.isFinite(price) && price > 0 ? price : null,
  };
}

export function recommended(data: unknown) {
  return list(record(data).recommend).map(hotel);
}

export function hotels(data: unknown): PageData<Hotel> {
  const page = record(data);
  if (typeof page.total !== 'number' || !Number.isSafeInteger(page.total) || page.total < 0) {
    throw new Error('Invalid total');
  }
  return { list: list(page.list).map(hotel), page: positive(page.page),
    pageSize: positive(page.pageSize), total: page.total };
}

import type { Context } from '@/config';
import type { Stay } from '@/navigation/hotel';
import { get } from './request';
import { deals, hotelDetail, hotels, pageData, readSite, recommended, review, sites } from './models';

export async function loadContext(ctx: Context) {
  const [config, choices] = await Promise.all([
    get(ctx, 'site/config', { siteId: ctx.siteId }), get(ctx, 'site/list'),
  ]);
  return { site: readSite(config, ctx.siteId), choices: sites(choices) };
}
export async function loadHome(ctx: Context) {
  return recommended(await get(ctx, 'goods/home'));
}
export async function search(ctx: Context, stay: Stay, filters: Record<string, string | number>, page: number) {
  return hotels(await get(ctx, 'hotels/list', { ...stay, ...filters, page, pageSize: 10 }), stay);
}
export async function loadDeals(ctx: Context, nights: number) {
  return deals(await get(ctx, 'hotels/long-stay-deals', { nights }));
}
export async function loadDetail(ctx: Context, propertyId: number, stay: Stay) {
  const { keyword, ...dates } = stay;
  return hotelDetail(await get(ctx, 'hotels/detail', { ...dates, propertyId, includeNightlyRates: 1 }), propertyId, stay);
}
export async function loadReviews(ctx: Context, propertyId: number, page: number) {
  return pageData(await get(ctx, 'hotels/reviews', { propertyId, page, pageSize: 10 }), review);
}

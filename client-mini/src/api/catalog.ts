import type { Context } from '@/config';
import { get } from './request';
import { hotels, readSite, recommended, sites } from './models';

export async function loadContext(ctx: Context) {
  const [config, choices] = await Promise.all([
    get(ctx, 'site/config', { siteId: ctx.siteId }), get(ctx, 'site/list'),
  ]);
  return { site: readSite(config, ctx.siteId), choices: sites(choices) };
}

export async function loadHome(ctx: Context) {
  return recommended(await get(ctx, 'goods/home'));
}

export async function search(ctx: Context, keyword: string, page: number) {
  return hotels(await get(ctx, 'hotels/list', { keyword, page, pageSize: 10 }));
}

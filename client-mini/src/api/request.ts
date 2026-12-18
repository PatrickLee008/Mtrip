import Taro from '@tarojs/taro';
import type { Context } from '@/config';
import { headers, unwrap } from './protocol';

// This first slice only uses public read endpoints. Never put a WeChat AppSecret here.
export async function get(ctx: Context, resource: string, data: Record<string, number | string> = {}) {
  const path = '/api/v1/app/' + resource;
  const timestamp = String(Math.floor(Date.now() / 1000));
  if (!!MINI_CLIENT_ID !== !!MINI_CLIENT_KEY) throw new Error('Incomplete client signature config');
  const auth = MINI_CLIENT_ID ? {
    id: MINI_CLIENT_ID, key: MINI_CLIENT_KEY,
    nonce: Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join(''),
  } : undefined;
  const result = await Taro.request<unknown>({
    url: MINI_API_URL + path, data, method: 'GET', timeout: 15000,
    header: headers(ctx, path, timestamp, auth),
  });
  return unwrap(result.data);
}

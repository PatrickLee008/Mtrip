import type { Context } from '@/config';
import type { ApiResponse } from '@shared';
import hmac from 'crypto-js/hmac-sha256';

export class ApiError extends Error {
  constructor(readonly code: number, message: string, readonly data: unknown) {
    super(message);
  }
}

export function unwrap(body: unknown): unknown {
  if (!body || typeof body !== 'object' || !('code' in body) || typeof body.code !== 'number' ||
    !('message' in body) || typeof body.message !== 'string' || !('data' in body)) {
    throw new ApiError(-1, 'Invalid response', null);
  }
  const result: Pick<ApiResponse, 'code' | 'message' | 'data'> = {
    code: body.code, message: body.message, data: body.data,
  };
  if (result.code !== 0) throw new ApiError(result.code, result.message, result.data);
  return result.data;
}

export function headers(ctx: Context, path: string, timestamp: string, auth?: {
  id: string; key: string; nonce: string;
}) {
  const base: Record<string, string> = {
    'X-Client-Type': 'app-weapp', 'X-Site-Id': String(ctx.siteId),
    'X-Lang': ctx.lang, 'X-Timestamp': timestamp,
  };
  if (auth) {
    base['X-Client-Id'] = auth.id;
    base['X-Nonce'] = auth.nonce;
    base['X-Sign'] = hmac(auth.id + 'GET' + path.split('?')[0] + timestamp + auth.nonce, auth.key).toString();
  }
  return base;
}

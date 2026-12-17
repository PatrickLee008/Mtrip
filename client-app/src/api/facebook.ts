import { post, postEncrypted } from '@/api/request';
import type { AuthResult } from '@/types/models';

export interface FacebookSettings {
  termsUrl: string;
  privacyUrl: string;
  consentVersion: string;
}

export function facebookSettings(): Promise<FacebookSettings> {
  return post('/api/v1/app/auth/facebook/settings', {}, { silent: true });
}

export function facebookAndroidSettings() {
  return post<FacebookSettings & { appId: string }>('/api/v1/app/auth/facebook/android/settings', {}, { silent: true });
}

export function facebookAndroidLogin(accessToken: string, consentVersion: string) {
  return postEncrypted<AuthResult & { isNewUser: boolean }>(
    '/api/v1/app/auth/facebook/android/login', { accessToken, consentVersion }, { silent: true },
  );
}

export function facebookStart(consentVersion: string, returnTo: 'home' | 'more') {
  return post<{ authorizationUrl: string }>('/api/v1/app/auth/facebook/start', { consentVersion, returnTo }, { silent: true });
}

export function facebookExchange(ticket: string) {
  return post<AuthResult & { isNewUser: boolean; returnTo: 'home' | 'more' }>(
    '/api/v1/app/auth/facebook/exchange', { ticket }, { silent: true },
  );
}

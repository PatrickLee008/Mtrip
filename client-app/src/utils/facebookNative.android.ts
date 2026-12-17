import { requireOptionalNativeModule } from 'expo-modules-core';

import { API_BASE_URL } from '@/config/env';

const sdk = requireOptionalNativeModule<{
  login(appId: string, clientToken: string): Promise<string | null>;
}>('MtripFacebookLogin');
const clientToken = process.env.EXPO_PUBLIC_FACEBOOK_CLIENT_TOKEN?.trim();

export const loginWithFacebook = sdk && clientToken && /^https:\/\//i.test(API_BASE_URL)
  ? (appId: string) => sdk.login(appId, clientToken)
  : null;

// Metro selects facebookNative.android.ts only in Android builds.
export const loginWithFacebook: ((appId: string) => Promise<string | null>) | null = null;

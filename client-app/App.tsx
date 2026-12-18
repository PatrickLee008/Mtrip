/**
 * App 入口:开屏(Figma Splash 452:2190)→ 启动引导(store hydrate + hooks 注入)
 * → 首次进入的语言选择(Figma Splash 2163:8057)→ 模式选择(Figma Splash 2485:7324)
 * → i18n → 导航
 *
 * 语言优先级:用户手选(本地已存) > 系统语言 > en-US。
 * 首次进入(本地没存过语言)不静默套用系统语言,而是把系统语言作为**默认选中项**
 * 弹出语言选择卡,用户按 Continue 才落地。
 *
 * **模式选择这一屏当前不问**(`ASK_MODE_ON_LAUNCH=false`):关怀模式已是默认模式
 * (`commonStore.liteMode` 初值 true),选完语言直接进主流程,改模式去「更多」页的开关。
 * 页面与整条 phase 链路**刻意原样保留**,把那个常量翻回 true 就恢复成三段引导。
 */

import React, { useEffect, useState } from 'react';
import { Linking, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Asset } from 'expo-asset';
import { FontDisplay, useFonts } from 'expo-font';
import { Outfit_400Regular, Outfit_600SemiBold, Outfit_700Bold } from '@expo-google-fonts/outfit';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';

import AppUpdateGate from '@/components/common/AppUpdateGate';
import { recordReferralOpen } from '@/api/user';
import ToastHost from '@/components/common/ToastHost';
import type { Lang } from '@/config/global';
import { changeLanguage, initI18n } from '@/i18n';
import AppNavigator from '@/navigation';
import { navigationRef } from '@/navigation/navigationRef';
import ChooseModeScreen from '@/screens/splash/ChooseModeScreen';
import SplashScreen from '@/screens/splash/SplashScreen';
import { bootstrapStores, useCommonStore } from '@/store';
import { detectSystemLang } from '@/utils/locale';
import { applyWebGlobalStyles } from '@/utils/webStyles';
import { captureFacebookCompletion, isFacebookCompletion } from '@/utils/facebook';
import { captureTikTokCompletion, isTikTokCompletion } from '@/utils/tiktok';
import { captureAppleCompletion, isAppleCompletion } from '@/utils/apple';
import { captureReferralInvitation, clearReferralInvitation, getReferralDestination, parseReferralDestination, type ReferralDestination } from '@/utils/referralInvitation';
import { clearInstallReferral, getInstallReferral } from '@/utils/nativeReferral';
import { useUserStore } from '@/store/userStore';

captureFacebookCompletion();
captureTikTokCompletion();
captureAppleCompletion();
captureReferralInvitation();

// 先以兼容默认语言初始化,避免引导期间 useTranslation 无实例告警
initI18n('en-US');
// H5 端摘掉浏览器给 <input> 的聚焦框与自动填充底色(原生端空转,见函数注释)
applyWebGlobalStyles();

/** 开屏最短停留(ms):引导跑得比这快时也不让 logo 一闪而过 */
const MIN_SPLASH_MS = 1200;

/**
 * 启动时是否弹模式选择页(Figma Splash 2485:7324)。
 * 关怀模式设为默认模式后这一屏不再问,置 false;页面与下面的 'mode' 分支保留,翻回 true 即恢复。
 */
const ASK_MODE_ON_LAUNCH = false;

const fontAssets = {
  NotoSansMyanmarRegular: require('./assets/fonts/noto-sans-myanmar/NotoSansMyanmar-Regular.ttf'),
  NotoSansMyanmarMedium: require('./assets/fonts/noto-sans-myanmar/NotoSansMyanmar-Medium.ttf'),
  NotoSansMyanmarSemiBold: require('./assets/fonts/noto-sans-myanmar/NotoSansMyanmar-SemiBold.ttf'),
  NotoSansMyanmarBold: require('./assets/fonts/noto-sans-myanmar/NotoSansMyanmar-Bold.ttf'),
  Outfit_400Regular,
  Outfit_600SemiBold,
  Outfit_700Bold,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
};

// H5 先用浏览器备用字体显示文字，字体文件到达后由浏览器自动替换。
const appFonts = Platform.OS === 'web'
  ? Object.fromEntries(Object.entries(fontAssets).map(([name, asset]) => [
      name, { uri: Asset.fromModule(asset).uri, display: FontDisplay.SWAP },
    ]))
  : fontAssets;

export default function App() {
  /** boot=纯开屏 language=语言选择 mode=模式选择 app=进主流程 */
  const [phase, setPhase] = useState<'boot' | 'language' | 'mode' | 'app'>('boot');
  const [systemLang, setSystemLang] = useState<Lang>('en-US');
  const [initialInvitation, setInitialInvitation] = useState(getReferralDestination);
  const setLang = useCommonStore((s) => s.setLang);
  const setMode = useCommonStore((s) => s.setMode);

  const [fontsLoaded] = useFonts(appFonts);

  useEffect(() => {
    const recordOpen = (destination: ReferralDestination) => {
      if (Platform.OS === 'web') {
        try {
          const key = `referral_open:${destination.code}:${destination.propertyId ?? ''}`;
          if (window.sessionStorage.getItem(key)) return;
          window.sessionStorage.setItem(key, '1');
        } catch {
          // Storage may be unavailable in private browsing.
        }
      }
      void recordReferralOpen(destination.code, destination.propertyId).catch(() => {});
    };
    let hydrated = false;
    let bufferedLink: string | undefined;
    const onLink = (url: string, recovered = false) => {
      if (!hydrated) {
        bufferedLink = url;
        return;
      }
      const destination = parseReferralDestination(url);
      if (!destination) return;
      if (!recovered) recordOpen(destination);
      const authenticated = useUserStore.getState().isLogin;
      if (!authenticated) captureReferralInvitation(url);
      if (!navigationRef.isReady()) {
        setInitialInvitation(destination);
        return;
      }
      if (destination.propertyId) {
        const invitationCode = authenticated ? undefined : destination.code;
        if (useCommonStore.getState().liteMode) {
          navigationRef.navigate('HotelDetailLite', { id: destination.propertyId, invitationCode });
        } else {
          navigationRef.navigate('HotelDetail', { propertyId: destination.propertyId, invitationCode });
        }
      } else if (!authenticated) {
        navigationRef.navigate('Register', { referralCode: destination.code });
      }
    };
    const links = Platform.OS === 'web' ? undefined : Linking.addEventListener('url', ({ url }) => onLink(url));
    void (async () => {
      const startedAt = Date.now();
      await bootstrapStores();
      hydrated = true;
      const webInvitation = getReferralDestination();
      if (Platform.OS === 'web' && webInvitation) recordOpen(webInvitation);
      if (useUserStore.getState().isLogin) {
        clearReferralInvitation(true);
        void clearInstallReferral();
      }
      if (Platform.OS !== 'web') {
        const initialUrl = await Linking.getInitialURL().catch(() => null);
        const startupLink = bufferedLink ?? initialUrl;
        if (!getReferralDestination() && startupLink) onLink(startupLink);
        if (!useUserStore.getState().isLogin && !getReferralDestination()) {
          const installedLink = await getInstallReferral();
          if (installedLink && !getReferralDestination()) onLink(installedLink, true);
        }
      }

      const { lang, langChosen, modeChosen } = useCommonStore.getState();
      if (langChosen) {
        changeLanguage(lang);
      } else {
        // 取不到系统语言时 detectSystemLang 自己回落 en-US
        const detected = detectSystemLang();
        setSystemLang(detected);
        changeLanguage(detected);
      }

      const rest = MIN_SPLASH_MS - (Date.now() - startedAt);
      if (rest > 0) {
        await new Promise((resolve) => setTimeout(resolve, rest));
      }
      if (isFacebookCompletion() || isTikTokCompletion() || isAppleCompletion()) setPhase('app');
      else if (!langChosen) setPhase('language');
      else setPhase(!ASK_MODE_ON_LAUNCH || modeChosen ? 'app' : 'mode');
    })();
    return () => links?.remove();
  }, []);

  const onPickLanguage = (picked: Lang) => {
    void (async () => {
      await setLang(picked);
      changeLanguage(picked);
      // 语言选完直接进主流程(关怀模式为默认);ASK_MODE_ON_LAUNCH 翻回 true 才接着问模式
      setPhase(
        !ASK_MODE_ON_LAUNCH || useCommonStore.getState().modeChosen ? 'app' : 'mode',
      );
    })();
  };

  const onPickMode = (lite: boolean) => {
    void (async () => {
      await setMode(lite ? 'lite' : 'full');
      setPhase('app');
    })();
  };

  // Expo 在网页字体超时后会一直返回 loaded=false，只有原生端需要等待字体。
  const canRender = Platform.OS === 'web' || fontsLoaded;
  const showApp = phase === 'app' && canRender;
  const showPicker = phase === 'language' && canRender;
  const showMode = phase === 'mode' && canRender;

  return (
    <SafeAreaProvider>
      {/* 开屏是主色深底,状态栏要走浅色 */}
      <StatusBar style={showApp ? 'dark' : 'light'} />
      {showApp ? <AppNavigator initialInvitation={initialInvitation} /> : null}
      {!showApp && showMode ? <ChooseModeScreen onConfirm={onPickMode} /> : null}
      {!showApp && !showMode ? (
        <SplashScreen picker={showPicker} defaultLang={systemLang} onConfirm={onPickLanguage} />
      ) : null}
      {/* 版本检查:强制更新阻断 / 可选更新提示(PRD 19.1,仅原生端),盖在所有阶段之上 */}
      {fontsLoaded ? <AppUpdateGate /> : null}
      <ToastHost />
    </SafeAreaProvider>
  );
}

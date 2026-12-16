/** Lite 首页服务卡使用原型页面 2312:6182。 */

import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import SupportChatFab from '@/components/chat/SupportChatFab';
import HomeHeader from '@/components/home/HomeHeader';
import SearchSection from '@/components/home/SearchSection';
import MenuLink from '@/components/more/MenuLink';
import { PAGE_PADDING, SECTION_GAP, colors, shadows } from '@/config/theme';
import { fonts } from '@/config/typography';
import type { RootStackParamList } from '@/navigation/types';
import { LITE_SERVICES, type LiteService } from '@/screens/home/homeSections';
import { useCommonStore } from '@/store/commonStore';
import { useUserStore } from '@/store/userStore';

const CARD_HEIGHT = 140;
/** 页面右上角光斑直径 */
const BLOB_GLOW = 320;

export default function HomeLiteScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const isLogin = useUserStore((s) => s.isLogin);
  const profile = useUserStore((s) => s.profile);
  const showToast = useCommonStore((s) => s.showToast);

  const comingSoon = () => showToast(t('home.comingSoon'));

  /* 与完整模式 HomeScreen.quickActionPress 同一套规则 */
  const press = (item: LiteService) => {
    if (item.route) {
      navigation.navigate(item.route);
      return;
    }
    if (item.goodsType) {
      navigation.navigate('GoodsList', {
        goodsType: item.goodsType,
        title: t(`home.quickAction.${item.key}`),
      });
      return;
    }
    comingSoon();
  };

  return (
    <View style={styles.root}>
      <PageBackdrop />

      <SafeAreaView style={styles.safe} edges={['top']}>
        <HomeHeader
          points={profile?.points ?? 0}
          onPressPoints={() => (isLogin ? comingSoon() : navigation.navigate('Login'))}
          onPressMessage={() =>
            isLogin ? navigation.navigate('Notifications') : navigation.navigate('Login')
          }
        />

        <ScrollView
          keyboardShouldPersistTaps="handled"
          style={styles.flex}
          contentContainerStyle={styles.main}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.titleWrap}>
            <Text style={styles.title}>{t('home.lite.title')}</Text>
          </View>

          <SearchSection />

          <View style={styles.cards}>
            <MenuLink lite icon="calendar2" title={t('hotels.longStay.title')} onPress={() => navigation.navigate('HotelsLite', { longStay: true })} />
            {LITE_SERVICES.map((item) => (
              <ServiceCard key={item.key} item={item} onPress={() => press(item)} />
            ))}
          </View>
        </ScrollView>
      </SafeAreaView>
      {/* 平台客服入口「Chat with us」(PRD 模块 13) */}
      <SupportChatFab />
    </View>
  );
}

/** 页面底：斜向渐变 + 右上角模糊光斑(光斑超出屏幕的部分被外层裁掉,与设计稿一致) */
function PageBackdrop() {
  return (
    <View style={styles.backdrop} pointerEvents="none">
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          {/* 设计稿 168.18°:几乎是自上而下,略微右倾 */}
          <LinearGradient id="litePage" x1="0" y1="0" x2="0.2" y2="1">
            <Stop offset="0" stopColor="#F8FAFF" />
            <Stop offset="0.2356" stopColor={colors.pageBg} />
            <Stop offset="1" stopColor={colors.pageBg} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#litePage)" />
      </Svg>

      {/* 设计稿 right:-170 top:-80,直径 320 */}
      <View style={styles.blobGlow}>
        <Svg width={BLOB_GLOW} height={BLOB_GLOW}>
          <Defs>
            {/* 中心 10% 不透明、向外淡出,近似设计稿的 blur 50 */}
            <RadialGradient id="liteBlob" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#4E73FF" stopOpacity={0.1} />
              <Stop offset="1" stopColor="#4E73FF" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={BLOB_GLOW / 2} cy={BLOB_GLOW / 2} r={BLOB_GLOW / 2} fill="url(#liteBlob)" />
        </Svg>
      </View>
    </View>
  );
}

function ServiceCard({ item, onPress }: { item: LiteService; onPress: () => void }) {
  const { t } = useTranslation();

  const { width } = useWindowDimensions();
  const compact = width < 375;

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      accessibilityRole="button"
      onPress={onPress}
    >
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <LinearGradient id={`liteCard-${item.key}`} x1="0%" y1="100%" x2="70%" y2="0%">
            <Stop offset="0" stopColor="#6787F1" />
            <Stop offset="1" stopColor="#4169ED" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#liteCard-${item.key})`} />
      </Svg>

      <View style={[styles.cardText, compact && { paddingLeft: 20 }]}>
        <Text style={[styles.cardTitle, compact && { fontSize: 34 }]} adjustsFontSizeToFit numberOfLines={1}>
          {t(item.key === 'cars' ? 'home.lite.carTitle' : `home.quickAction.${item.key}`)}
        </Text>
        <Text style={styles.cardSubtitle}>{t(`home.lite.${item.key}`)}</Text>
      </View>
      <Image
        source={item.image}
        style={[styles.icon, { maxWidth: item.imageWidth }, compact && { width: '36%' }]}
        resizeMode="contain"
        accessible={false}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.pageBg },
  /* 裁掉光斑超出屏幕的部分(Android 默认不裁绝对定位的溢出子节点) */
  backdrop: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  blobGlow: { position: 'absolute', right: -170, top: -80 },
  safe: { flex: 1 },
  flex: { flex: 1 },
  main: {
    paddingHorizontal: PAGE_PADDING,
    paddingTop: 8,
    paddingBottom: 32,
    gap: SECTION_GAP,
  },

  titleWrap: { paddingTop: 8 },
  title: {
    fontFamily: fonts.outfitBold,
    fontSize: 24,
    lineHeight: 28.8,
    color: colors.heading,
  },

  cards: { gap: 16 },
  card: {
    minHeight: CARD_HEIGHT,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.softBlue,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    ...shadows.card,
  },
  pressed: { opacity: 0.9 },

  icon: { width: '40%', height: CARD_HEIGHT },
  cardText: { flex: 1, minWidth: 0, paddingLeft: 32, paddingVertical: 12, gap: 6 },
  cardTitle: {
    fontFamily: fonts.interSemi,
    fontSize: 40,
    lineHeight: 48,
    color: '#FFFFFF',
  },
  cardSubtitle: {
    fontFamily: fonts.interSemi,
    fontSize: 16,
    lineHeight: 24,
    color: '#FFFFFF',
  },
});

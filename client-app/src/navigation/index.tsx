/**
 * 导航结构:RootStack + 底部 Tab(首页/精选/优惠/更多)
 * 底部 Tab 样式还原 Figma M-Trip / Home 81:2464 的 BottomNavBar
 * 需登录页面由页面内守卫(useUserStore.isLogin)跳转 Login
 *
 * **关怀模式在 Tab 这一层分叉**(Figma section Home Lite `2540:21120`):
 * 首页 / 我的精选 / 更多三个页签换成 Lite 版页面,底栏换成 LiteTabBar;
 * 优惠中心设计稿没出 Lite 版,沿用完整模式那一页(底栏仍是 Lite 的,四个页签必须同一条栏)。
 * 在这一层分叉而不是在各页里写分支,是因为两版的版式差得远 ——
 * 塞进同一个组件会变成两套并行的 JSX,谁都改不动。切换模式会整棵重挂,这是预期行为。
 */

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/common/LocalizedText';
import { NavigationContainer } from '@react-navigation/native';
import FacebookCompleteScreen from '@/screens/user/FacebookCompleteScreen';
import { isFacebookCompletion } from '@/utils/facebook';
import type { ReferralDestination } from '@/utils/referralInvitation';
import TikTokCompleteScreen from '@/screens/user/TikTokCompleteScreen';
import AppleCompleteScreen from '@/screens/user/AppleCompleteScreen';
import { isAppleCompletion } from '@/utils/apple';
import { isTikTokCompletion } from '@/utils/tiktok';
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import TabBarIcon from '@/components/common/TabBarIcon';
import LiteTabBar from '@/components/lite/LiteTabBar';
import ProfileSetupPrompt from '@/components/user/ProfileSetupPrompt';
import { colors } from '@/config/theme';
import { navigationRef } from '@/navigation/navigationRef';
import type { MainTabParamList, RootStackParamList } from '@/navigation/types';
import GoodsDetailScreen from '@/screens/goods/GoodsDetailScreen';
import GoodsListScreen from '@/screens/goods/GoodsListScreen';
import HomeLiteScreen from '@/screens/home/HomeLiteScreen';
import HomeScreen from '@/screens/home/HomeScreen';
import AddGuestScreen from '@/screens/hotel/AddGuestScreen';
import BookingSuccessLiteScreen from '@/screens/hotel/BookingSuccessLiteScreen';
import BookingSuccessScreen from '@/screens/hotel/BookingSuccessScreen';
import HotelBookingLiteScreen from '@/screens/hotel/HotelBookingLiteScreen';
import HotelBookingScreen from '@/screens/hotel/HotelBookingScreen';
import HotelDetailScreen from '@/screens/hotel/HotelDetailScreen';
import RoomCartScreen from '@/screens/hotel/RoomCartScreen';
import HotelResultsScreen from '@/screens/hotel/HotelResultsScreen';
import HotelReviewsScreen from '@/screens/hotel/HotelReviewsScreen';
import HotelDetailLiteScreen from '@/screens/hotel/HotelDetailLiteScreen';
import HotelInfoLiteScreen from '@/screens/hotel/HotelInfoLiteScreen';
import HotelPolicyLiteScreen from '@/screens/hotel/HotelPolicyLiteScreen';
import HotelResultsLiteScreen from '@/screens/hotel/HotelResultsLiteScreen';
import HotelReviewsLiteScreen from '@/screens/hotel/HotelReviewsLiteScreen';
import PropertyPreviewLiteScreen from '@/screens/hotel/PropertyPreviewLiteScreen';
import RoomDetailLiteScreen from '@/screens/hotel/RoomDetailLiteScreen';
import RoomDetailScreen from '@/screens/hotel/RoomDetailScreen';
import HotelsLiteScreen from '@/screens/hotel/HotelsLiteScreen';
import HotelsScreen from '@/screens/hotel/HotelsScreen';
import InsuranceScreen from '@/screens/hotel/InsuranceScreen';
import StayDetailScreen from '@/screens/hotel/StayDetailScreen';
import AccountScreen from '@/screens/more/AccountScreen';
import AffiliateCenterScreen from '@/screens/more/AffiliateCenterScreen';
import AffiliatePayoutAccountsScreen from '@/screens/more/AffiliatePayoutAccountsScreen';
import AffiliateProgramScreen from '@/screens/more/AffiliateProgramScreen';
import SavedHotelsScreen from '@/screens/more/SavedHotelsScreen';
import DeleteAccountScreen from '@/screens/more/DeleteAccountScreen';
import LinkContactScreen from '@/screens/more/LinkContactScreen';
import GuidesScreen from '@/screens/more/GuidesScreen';
import TutorialVideoScreen from '@/screens/more/TutorialVideoScreen';
import WalletScreen from '@/screens/more/WalletScreen';
import WalletTxnDetailScreen from '@/screens/more/WalletTxnDetailScreen';
import HowReferralWorksScreen from '@/screens/more/HowReferralWorksScreen';
import LegalTermsScreen from '@/screens/more/LegalTermsScreen';
import PrivacyPolicyScreen from '@/screens/more/PrivacyPolicyScreen';
import AboutUsScreen from '@/screens/more/AboutUsScreen';
import FaqScreen from '@/screens/more/FaqScreen';
import FeedbackScreen from '@/screens/more/FeedbackScreen';
import ContactUsScreen from '@/screens/more/ContactUsScreen';
import ChangeLanguageScreen from '@/screens/more/ChangeLanguageScreen';
import VibrationScreen from '@/screens/more/VibrationScreen';
import { vibration } from '@/utils/vibration';
import ReferralScreen from '@/screens/more/ReferralScreen';
import ReferralStatusScreen from '@/screens/more/ReferralStatusScreen';
import TravelersScreen from '@/screens/more/TravelersScreen';
import MyPickLiteScreen from '@/screens/mypick/MyPickLiteScreen';
import MyPickScreen from '@/screens/mypick/MyPickScreen';
import ChatScreen from '@/screens/chat/ChatScreen';
import NotificationScreen from '@/screens/notification/NotificationScreen';
import OrderConfirmScreen from '@/screens/order/OrderConfirmScreen';
import BookingCancelledScreen from '@/screens/order/BookingCancelledScreen';
import BookingDetailScreen from '@/screens/order/BookingDetailScreen';
import WriteReviewScreen from '@/screens/order/WriteReviewScreen';
import CancelBookingScreen from '@/screens/order/CancelBookingScreen';
import OrderDetailScreen from '@/screens/order/OrderDetailScreen';
import TripDetailScreen from '@/screens/order/TripDetailScreen';
import OrderListScreen from '@/screens/order/OrderListScreen';
import MmqrPayScreen from '@/screens/pay/MmqrPayScreen';
import CouponDetailScreen from '@/screens/promotions/CouponDetailScreen';
import PromotionsScreen from '@/screens/promotions/PromotionsScreen';
import SiteSelectScreen from '@/screens/site/SiteSelectScreen';
import ForgotPasswordScreen from '@/screens/user/ForgotPasswordScreen';
import IdentityVerifyScreen from '@/screens/user/IdentityVerifyScreen';
import LoginScreen from '@/screens/user/LoginScreen';
import MineScreen from '@/screens/user/MineScreen';
import MoreLiteScreen from '@/screens/user/MoreLiteScreen';
import ProfileSetupScreen from '@/screens/user/ProfileSetupScreen';
import ReferralCodeScreen from '@/screens/user/ReferralCodeScreen';
import RegisterScreen from '@/screens/user/RegisterScreen';
import PasswordMethodScreen from '@/screens/more/PasswordMethodScreen';
import ResetPasswordScreen from '@/screens/user/ResetPasswordScreen';
import VerifyOtpScreen from '@/screens/user/VerifyOtpScreen';
import { useCommonStore } from '@/store/commonStore';
import { useUserStore } from '@/store/userStore';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

/** 设计稿取值:底栏底色 / 未选中前景色(50% 透明度叠加) */
const TAB_BAR_BG = '#FEFEFE';
const TAB_INACTIVE_FG = 'rgba(25, 26, 37, 0.5)';
/** 单个页签 92x48、圆角 20、内边距 4、图标与文字间距 4 */
const TAB_ITEM_WIDTH = 92;
const TAB_ITEM_HEIGHT = 48;
const TAB_BAR_PADDING = 16;

function MainTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { i18n } = useTranslation();
  const myanmar = i18n.language === 'my-MM';
  return (
    <View style={[styles.tabBar, { paddingBottom: TAB_BAR_PADDING + insets.bottom }]}>
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const { options } = descriptors[route.key];
        const label = options.title ?? route.name;
        const iconColor = focused ? TAB_BAR_BG : TAB_INACTIVE_FG;
        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) {
            navigation.navigate(route.name, route.params);
          }
        };
        return (
          <Pressable
            key={route.key}
            style={[styles.tabItem, myanmar && styles.myanmarTab, focused && styles.tabItemActive]}
            accessibilityRole="button"
            accessibilityState={focused ? { selected: true } : {}}
            accessibilityLabel={label}
            onPress={onPress}
          >
            <TabBarIcon name={route.name as keyof MainTabParamList} color={iconColor} />
            <Text style={[styles.tabLabel, myanmar && styles.myanmarLabel, focused ? styles.tabFgActive : styles.tabFgInactive]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function MainTabs() {
  const { t } = useTranslation();
  const liteMode = useCommonStore((s) => s.liteMode);

  return (
    <Tab.Navigator
      tabBar={(props) => (liteMode ? <LiteTabBar {...props} /> : <MainTabBar {...props} />)}
      screenOptions={{ headerTitleAlign: 'center' }}
    >
      <Tab.Screen
        name="HomeTab"
        component={liteMode ? HomeLiteScreen : HomeScreen}
        options={{ title: t('tab.home'), headerShown: false }}
      />
      {/* 我的精选自带设计稿顶部栏(HomeHeader),隐藏 Tab 导航头 */}
      <Tab.Screen
        name="MyPickTab"
        component={liteMode ? MyPickLiteScreen : MyPickScreen}
        options={{ title: t('tab.myPick'), headerShown: false }}
      />
      {/* 优惠中心自带设计稿顶部栏(Promotion Center),隐藏 Tab 导航头 */}
      <Tab.Screen
        name="PromotionsTab"
        component={PromotionsScreen}
        options={{ title: t('tab.promotions'), headerShown: false }}
      />
      {/* 「更多」页自带设计稿的 mTrip 字标顶栏(1690:4642),与另外三个 Tab 一样关掉原生导航头 */}
      <Tab.Screen
        name="MoreTab"
        component={liteMode ? MoreLiteScreen : MineScreen}
        options={{ title: t('tab.more'), headerShown: false }}
      />
    </Tab.Navigator>
  );
}

export default function AppNavigator({ initialInvitation }: { initialInvitation: ReferralDestination | null }) {
  const { t } = useTranslation();
  const lite = useCommonStore((state) => state.liteMode);
  const authenticated = useUserStore((state) => state.isLogin);
  const referralCode = authenticated ? undefined : initialInvitation?.code;
  const propertyId = initialInvitation?.propertyId;
  const destination = propertyId
    ? lite
      ? { name: 'HotelDetailLite', params: { id: propertyId, invitationCode: referralCode } }
      : { name: 'HotelDetail', params: { propertyId, invitationCode: referralCode } }
    : referralCode ? { name: 'Register', params: { referralCode } } : undefined;
  return (
    <NavigationContainer ref={navigationRef} initialState={destination ? {
      index: 1,
      routes: [{ name: 'MainTabs' }, destination],
    } : undefined}>
      <Stack.Navigator initialRouteName={isAppleCompletion() ? 'AppleComplete' : isTikTokCompletion() ? 'TikTokComplete' : isFacebookCompletion() ? 'FacebookComplete' : 'MainTabs'} screenOptions={{ headerTitleAlign: 'center', headerTintColor: colors.text }}>
        <Stack.Screen name="AppleComplete" component={AppleCompleteScreen} options={{ headerShown: false }} />
        <Stack.Screen name="TikTokComplete" component={TikTokCompleteScreen} options={{ headerShown: false }} />
        <Stack.Screen name="FacebookComplete" component={FacebookCompleteScreen} options={{ headerShown: false }} />
        <Stack.Screen name="MainTabs" component={MainTabs} options={{ headerShown: false }} />
        <Stack.Screen
          name="SiteSelect"
          component={SiteSelectScreen}
          options={{ title: t('site.title') }}
        />
        <Stack.Screen
          name="Hotels"
          component={HotelsScreen}
          options={{ title: t('hotels.title'), headerShown: false }}
        />
        <Stack.Screen
          name="HotelResults"
          component={HotelResultsScreen}
          options={{ title: t('hotels.title'), headerShown: false }}
        />
        {/* 关怀模式的酒店搜索 / 结果页(Figma section Hotel Search Lite 2312:6435),
            两页都自带设计稿顶部栏,同样关掉 Stack 头 */}
        <Stack.Screen
          name="HotelsLite"
          component={HotelsLiteScreen}
          options={{ title: t('hotels.title'), headerShown: false }}
        />
        <Stack.Screen
          name="HotelResultsLite"
          component={HotelResultsLiteScreen}
          options={{ title: t('hotels.title'), headerShown: false }}
        />
        {/* 关怀模式酒店详情族(Figma section Hotel Details Lite 2352:5591),五页都自带顶栏 */}
        <Stack.Screen
          name="HotelDetailLite"
          component={HotelDetailLiteScreen}
          options={{ title: t('hotels.title'), headerShown: false }}
        />
        <Stack.Screen
          name="RoomDetailLite"
          component={RoomDetailLiteScreen}
          options={{ title: t('hotels.title'), headerShown: false }}
        />
        <Stack.Screen
          name="HotelInfoLite"
          component={HotelInfoLiteScreen}
          options={{ title: t('hotels.title'), headerShown: false }}
        />
        <Stack.Screen
          name="HotelPolicyLite"
          component={HotelPolicyLiteScreen}
          options={{ title: t('hotels.title'), headerShown: false }}
        />
        <Stack.Screen
          name="HotelReviewsLite"
          component={HotelReviewsLiteScreen}
          options={{ title: t('hotels.title'), headerShown: false }}
        />
        <Stack.Screen
          name="PropertyPreviewLite"
          component={PropertyPreviewLiteScreen}
          options={{ title: t('hotels.title'), headerShown: false }}
        />
        {/* 详情页自带设计稿顶部栏(返回 / 提醒 / 分享)且图库要铺到状态栏,故关掉 Stack 头 */}
        <Stack.Screen
          name="HotelDetail"
          component={HotelDetailScreen}
          options={{ title: t('hotels.title'), headerShown: false }}
        />
        {/* 正常模式房型详情(Figma Rooms Details 281:1041)自带悬浮顶栏与吸底价格栏 */}
        <Stack.Screen
          name="RoomDetail"
          component={RoomDetailScreen}
          options={{ title: t('hotels.title'), headerShown: false }}
        />
        {/* 房型购物车(Figma Room Cart 2659:11842)自带顶栏与吸底结算栏 */}
        <Stack.Screen
          name="RoomCart"
          component={RoomCartScreen}
          options={{ title: t('hotels.title'), headerShown: false }}
        />
        {/* 住客评价整页(Figma Hotel Details Reviews Page 1133:2998)自带悬浮顶栏与吸底价格栏 */}
        <Stack.Screen
          name="HotelReviews"
          component={HotelReviewsScreen}
          options={{ title: t('hotels.title'), headerShown: false }}
        />
        {/* 订房流程(Figma section 1675:5776)整组都自带设计稿顶栏 / 吸底栏,关掉 Stack 头 */}
        <Stack.Screen
          name="HotelBooking"
          component={HotelBookingScreen}
          options={{ title: t('hotels.booking.steps.dates'), headerShown: false }}
        />
        {/* 关怀模式订房流程(Figma section Booking Flow 759:9777),同样自带顶栏与吸底栏 */}
        <Stack.Screen
          name="HotelBookingLite"
          component={HotelBookingLiteScreen}
          options={{ title: t('hotels.booking.steps.dates'), headerShown: false }}
        />
        <Stack.Screen
          name="AddGuest"
          component={AddGuestScreen}
          options={{ title: t('more.travelers.addGuest'), headerShown: false }}
        />
        <Stack.Screen
          name="Insurance"
          component={InsuranceScreen}
          options={{ title: t('hotels.booking.insurance.title'), headerShown: false }}
        />
        <Stack.Screen
          name="StayDetail"
          component={StayDetailScreen}
          options={{ title: t('hotels.booking.trip.stayDetailTitle'), headerShown: false }}
        />
        <Stack.Screen
          name="BookingSuccess"
          component={BookingSuccessScreen}
          options={{ title: t('hotels.booking.success.title'), headerShown: false }}
        />
        <Stack.Screen
          name="BookingSuccessLite"
          component={BookingSuccessLiteScreen}
          options={{ title: t('hotels.booking.success.title'), headerShown: false }}
        />
        <Stack.Screen
          name="MmqrPay"
          component={MmqrPayScreen}
          options={{ title: t('pay.mmqr.title'), headerShown: false }}
        />
        <Stack.Screen
          name="GoodsList"
          component={GoodsListScreen}
          options={({ route }) => ({ title: route.params?.title ?? t('goods.listTitle') })}
        />
        <Stack.Screen
          name="GoodsDetail"
          component={GoodsDetailScreen}
          options={{ title: t('goods.detailTitle') }}
        />
        <Stack.Screen
          name="OrderList"
          component={OrderListScreen}
          options={{ title: t('order.listTitle') }}
        />
        <Stack.Screen
          name="OrderConfirm"
          component={OrderConfirmScreen}
          options={{ title: t('order.confirmTitle') }}
        />
        <Stack.Screen
          name="OrderDetail"
          component={OrderDetailScreen}
          options={{ title: t('order.detailTitle') }}
        />
        {/* 酒店订单详情(Figma 2659:16092)自带悬浮顶栏与图库,关掉 Stack 头 */}
        <Stack.Screen
          name="WriteReview"
          component={WriteReviewScreen}
          options={{ title: t('order.review.title'), headerShown: false }}
        />
        <Stack.Screen
          name="BookingDetail"
          component={BookingDetailScreen}
          options={{ title: t('order.bookingDetail.title'), headerShown: false }}
        />
        {/* 多酒店行程详情(Figma 2142:4389)同样自带悬浮顶栏 */}
        <Stack.Screen
          name="TripDetail"
          component={TripDetailScreen}
          options={{ title: t('order.bookingDetail.title'), headerShown: false }}
        />
        {/* 取消预订两步页(Figma 1205:2159 / 1205:2480)与取消成功页(1205:2679) */}
        <Stack.Screen
          name="CancelBooking"
          component={CancelBookingScreen}
          options={{ title: t('order.cancel.title'), headerShown: false }}
        />
        <Stack.Screen
          name="BookingCancelled"
          component={BookingCancelledScreen}
          options={{ title: t('order.cancelled.title'), headerShown: false }}
        />
        {/* 通知页与「更多」子页共用同一套顶部栏,同样关掉 Stack 头 */}
        <Stack.Screen name="Chat" component={ChatScreen} options={{ headerShown: false }} />
        <Stack.Screen
          name="Notifications"
          component={NotificationScreen}
          options={{ title: t('notifications.title'), headerShown: false }}
        />
        {/* 「更多」section 的子页都自带设计稿顶部栏(返回 + 标题),统一关掉 Stack 头 */}
        <Stack.Screen
          name="Account"
          component={AccountScreen}
          options={{ title: t('more.account.title'), headerShown: false }}
        />
        <Stack.Screen name="AffiliateCenter" component={AffiliateCenterScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AffiliatePayoutAccounts" component={AffiliatePayoutAccountsScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AffiliateProgram" component={AffiliateProgramScreen} options={{ headerShown: false }} />
        <Stack.Screen
          name="SavedHotels"
          component={SavedHotelsScreen}
          options={{ title: t('myPick.savedHotels.title'), headerShown: false }}
        />
        <Stack.Screen
          name="Travelers"
          component={TravelersScreen}
          options={{ title: t('more.travelers.title'), headerShown: false }}
        />
        <Stack.Screen
          name="LinkContact"
          component={LinkContactScreen}
          options={{ title: t('more.account.security.email'), headerShown: false }}
        />
        <Stack.Screen
          name="DeleteAccount"
          component={DeleteAccountScreen}
          options={{ title: t('more.deleteAccount.title'), headerShown: false }}
        />
        <Stack.Screen
          name="Referral"
          component={ReferralScreen}
          options={{ title: t('more.referral.title'), headerShown: false }}
        />
        <Stack.Screen
          name="ReferralStatus"
          component={ReferralStatusScreen}
          options={{ title: t('more.referral.status.title'), headerShown: false }}
        />
        <Stack.Screen
          name="HowReferralWorks"
          component={HowReferralWorksScreen}
          options={{ title: t('more.referral.how.title'), headerShown: false }}
        />
        <Stack.Screen
          name="Guides"
          component={GuidesScreen}
          options={{ title: t('more.guides.title'), headerShown: false }}
        />
        <Stack.Screen
          name="TutorialVideo"
          component={TutorialVideoScreen}
          options={{ title: t('more.guides.title'), headerShown: false }}
        />
        <Stack.Screen
          name="Wallet"
          component={WalletScreen}
          options={{ title: t('more.wallet.title'), headerShown: false }}
        />
        <Stack.Screen
          name="WalletTxnDetail"
          component={WalletTxnDetailScreen}
          options={{ title: t('more.wallet.detail.title'), headerShown: false }}
        />
        <Stack.Screen
          name="LegalTerms"
          component={LegalTermsScreen}
          options={{ title: t('more.legal.title'), headerShown: false }}
        />
        <Stack.Screen
          name="PrivacyPolicy"
          component={PrivacyPolicyScreen}
          options={{ title: t('more.privacy.title'), headerShown: false }}
        />
        <Stack.Screen
          name="AboutUs"
          component={AboutUsScreen}
          options={{ title: t('more.about.title'), headerShown: false }}
        />
        <Stack.Screen name="Faq" component={FaqScreen} options={{ title: t('more.faq.title'), headerShown: false }} />
        <Stack.Screen
          name="Feedback"
          component={FeedbackScreen}
          options={{ title: t('more.feedback.title'), headerShown: false }}
        />
        <Stack.Screen
          name="ContactUs"
          component={ContactUsScreen}
          options={{ title: t('more.contact.title'), headerShown: false }}
        />
        <Stack.Screen
          name="ChangeLanguage"
          component={ChangeLanguageScreen}
          options={{ title: t('more.language.title'), headerShown: false }}
        />
        {vibration && <Stack.Screen name="Vibration" component={VibrationScreen} options={{ headerShown: false }} />}
        {/* 券详情自带设计稿顶部栏(返回 / Coupon Details) */}
        <Stack.Screen
          name="CouponDetail"
          component={CouponDetailScreen}
          options={{ title: t('promotions.detail.title'), headerShown: false }}
        />
        {/* 登录/注册页按设计稿自带顶部栏(返回 / Sign Up|Sign In)且插画要铺到状态栏,故关掉 Stack 头 */}
        <Stack.Screen
          name="Login"
          component={LoginScreen}
          options={{ title: t('user.loginTitle'), headerShown: false }}
        />
        <Stack.Screen
          name="Register"
          component={RegisterScreen}
          options={{ title: t('user.registerTitle'), headerShown: false }}
        />
        {/* 注册后两步(验证码 → 推荐码)与登录/注册共用同一套外壳,同样关掉 Stack 头 */}
        <Stack.Screen
          name="VerifyOtp"
          component={VerifyOtpScreen}
          options={{ title: t('user.otp.title'), headerShown: false }}
        />
        <Stack.Screen
          name="ReferralCode"
          component={ReferralCodeScreen}
          options={{ title: t('user.referral.title'), headerShown: false }}
        />
        {/* 资料向导两步(Figma Onboarding Create account 3 / 4):自带 Set Up Profile 顶栏;关怀模式无单独设计稿,两种模式共用 */}
        <Stack.Screen
          name="ProfileSetup"
          component={ProfileSetupScreen}
          options={{ title: t('user.profileSetup.headerTitle'), headerShown: false }}
        />
        <Stack.Screen
          name="IdentityVerify"
          component={IdentityVerifyScreen}
          options={{ title: t('user.profileSetup.headerTitle'), headerShown: false }}
        />
        {/* 忘记密码两步(设计稿没有,复用同一套 AuthShell 外壳,故同样关掉 Stack 头) */}
        <Stack.Screen
          name="ForgotPassword"
          component={ForgotPasswordScreen}
          options={{ title: t('user.forgot.title'), headerShown: false }}
        />
        <Stack.Screen name="PasswordMethod" component={PasswordMethodScreen} options={{ headerShown: false }} />
        <Stack.Screen
          name="ResetPassword"
          component={ResetPasswordScreen}
          options={{ title: t('user.reset.title'), headerShown: false }}
        />
      </Stack.Navigator>
      {/* 注册 / 登录后的「Set Up Profile Now?」弹窗:挂在栈外,盖在任何页面之上 */}
      <ProfileSetupPrompt />
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: TAB_BAR_BG,
    paddingTop: TAB_BAR_PADDING,
    paddingHorizontal: TAB_BAR_PADDING,
  },
  tabItem: {
    width: TAB_ITEM_WIDTH,
    height: TAB_ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    borderRadius: 20,
  },
  myanmarTab: { flex: 1, width: undefined, minHeight: TAB_ITEM_HEIGHT, height: 'auto' },
  myanmarLabel: { fontSize: 11, textAlign: 'center' },
  tabItemActive: { backgroundColor: colors.primary },
  tabLabel: { marginTop: 4, fontSize: 12, fontWeight: '600', lineHeight: 16 },
  tabFgActive: { color: TAB_BAR_BG },
  tabFgInactive: { color: TAB_INACTIVE_FG },
});

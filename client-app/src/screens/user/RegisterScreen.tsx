/**
 * 注册页(按 Figma M-Trip / Signup 505:1498 重做)
 *
 * 与登录页 505:1293 同一套版式,外壳(主色底 + 插画 + 顶部栏 + logo/标语)收在
 * `components/user/AuthShell`,本页只负责白色表单卡。卡内自上而下:手机号(+95 区号)→ 姓名
 * → 密码 → 确认密码 → 条款勾选 → 注册按钮 → 分隔线 → 三方登录。尺寸取值见 LoginScreen 顶部注释。
 *
 * **本页不再直接落库**:设计稿 Onboarding 的注册流程是「注册表单 → 短信验证码 → 推荐码」,
 * 而后端注册接口一次性收手机号 + 密码 + 推荐码,故这里只校验并把 `SignupDraft` 交给
 * `VerifyOtp`,由 `ReferralCode` 页统一提交(见 `screens/user/ReferralCodeScreen.tsx`)。
 *
 * **短信验证码在本页发出**(`/app/auth/sms/send`,scene=register),验证码页只负责填码与重发:
 * 「该手机号已注册」这类失败必须在还能改号码的这一屏说清楚。
 * 站点没配短信渠道时(后端返回 50021)直接跳过验证码页去推荐码页 ——
 * 后端此时同样不强制 verifyToken,两边口径一致。
 *
 * 与设计稿的两处有意偏差:
 *   1. CTA 文案设计稿写的是「Login」(注册页上显然是笔误),这里用 user.register「Sign up」
 *   2. 设计稿没有昵称栏,故删掉原昵称输入;后端 nickname 为空时会自动取「User+手机后四位」
 *
 * 未实现的能力(设计稿有、后端没有),一律走 comingSoon:
 *   区号选择(固定 +95)、Google 登录(Apple 已接 Web)、手机号注册的条款/隐私详情页(Facebook 有独立同意流程)
 *
 * **姓名取代了原来的邮箱栏**(用户要求):落库进 `user_info.real_name`(AES 加密列),
 * 必填。注意它不是实名认证 —— `real_name_status` 仍为 0 未认证,后端只存名字不改认证状态。
 * 昵称照旧不收:留空时后端自动取「User+手机后四位」。
 */

import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { ApiError } from '@/api/request';
import { API_CODE } from '@/api/types';
import { apiSmsSend } from '@/api/user';
import PasswordInput from '@/components/user/PasswordInput';
import HomeIcon from '@/components/home/HomeIcon';
import AuthShell from '@/components/user/AuthShell';
import ReferralDownload from '@/components/user/ReferralDownload';
import SocialIcon, { type SocialProvider } from '@/components/user/SocialIcon';
import FacebookLoginEntry from '@/components/user/FacebookLoginEntry';
import TikTokLoginEntry from '@/components/user/TikTokLoginEntry';
import AppleLoginEntry from '@/components/user/AppleLoginEntry';
import { colors, radius } from '@/config/theme';
import { fonts } from '@/config/typography';
import type { RootStackParamList } from '@/navigation/types';
import { useCommonStore } from '@/store/commonStore';
import { digitsOnly, isPassword } from '@/utils/validate';
import { getReferralDestination } from '@/utils/referralInvitation';

/** 设计稿固定展示 +95(缅甸),区号选择未实现 */
const COUNTRY_CODE = '+95';

const SOCIALS: SocialProvider[] = ['google', 'facebook', 'apple'];

export default function RegisterScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'Register'>>();
  const destination = getReferralDestination();
  const referralCode = route.params?.referralCode ?? destination?.code;
  const referralPropertyId = route.params?.referralCode ? route.params.referralPropertyId : destination?.propertyId;
  const showToast = useCommonStore((s) => s.showToast);

  const [mobile, setMobile] = useState('');
  const [realName, setRealName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [securePwd, setSecurePwd] = useState(true);
  const [secureConfirm, setSecureConfirm] = useState(true);
  const [agreed, setAgreed] = useState(false);
  const [sending, setSending] = useState(false);

  /* 设计稿的 CTA 是 50% 透明的禁用态,对应必填项没填完或未勾选条款 */
  const validMobile = /^[1-9]\d{8,14}$/.test(mobile);
  const canSubmit =
    validMobile &&
    realName.trim().length > 0 &&
    password.length > 0 &&
    confirm.length > 0 &&
    agreed &&
    !sending;

  const comingSoon = () => showToast(t('home.comingSoon'));

  const submit = async () => {
    if (!validMobile) {
      showToast(t('user.invalidMobile'));
      return;
    }
    if (realName.trim() === '') {
      showToast(t('user.nameRequired'));
      return;
    }
    if (!isPassword(password)) {
      showToast(t('user.invalidPassword'));
      return;
    }
    if (password !== confirm) {
      showToast(t('user.passwordMismatch'));
      return;
    }
    if (!agreed) {
      showToast(t('user.agreeRequired'));
      return;
    }

    const draft = { mobile: mobile.trim(), password, realName: realName.trim(), referralCode, referralPropertyId };

    setSending(true);
    try {
      // 发码放在本页而不是验证码页:号码已被占用之类的失败要在这里就说清楚,
      // 而不是把用户送进验证码页再弹错(那一页没有改号码的输入框)
      // 50021 是本页预期内的分支(下面直接跳过验证码页),不让 request 层再弹一句
      // 「短信服务未配置」——那会让用户以为注册失败了
      const sent = await apiSmsSend(
        { mobile: draft.mobile, scene: 'register' },
        { silentCodes: [API_CODE.SMS_CHANNEL_UNAVAILABLE] },
      );
      navigation.navigate('VerifyOtp', {
        scene: 'register',
        mobile: draft.mobile,
        draft,
        resendAfter: sent.resendAfter,
        pinLength: sent.pinLength,
        maskedMobile: sent.mobile,
      });
    } catch (e) {
      /*
       * 50021 = 平台没开强制、本站点也没有可用渠道 → 整条验证码链路不可用,直接跳过这一步。
       * 后端此时同样不会要 verifyToken(见 `SmsVerifyService::registerRequiresSms`),两边口径一致;
       * 不这么处理的话,未配渠道的站点会彻底注册不了。
       *
       * **50022 不在此列**:那是平台开了全局 `sys_config.register_sms_required` 但渠道此刻不可用,
       * 后端会照样要 verifyToken —— 这时跳过去只会在推荐码页被 40111 打回,是条死路。
       * 所以让它落到下面的默认分支:停在注册页,由 request 层把后端文案 Toast 出来。
       */
      if (e instanceof ApiError && e.code === API_CODE.SMS_CHANNEL_UNAVAILABLE) {
        navigation.navigate('ReferralCode', { draft });
        return;
      }
      // 其余失败(号码已注册 / 限流 / 服务商故障)request 层已按后端文案 Toast
      if (!(e instanceof ApiError)) {
        showToast(e instanceof Error ? e.message : 'Error');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    /* 邀请链接也能直达注册页,右上角明确跳登录。 */
    <AuthShell
      actionLabel={t('user.loginTitle')}
      onAction={() => navigation.navigate('Login')}
      onBack={() => navigation.goBack()}
    >
      <View style={styles.card}>
        {referralCode ? (
          <ReferralDownload code={referralCode} propertyId={referralPropertyId} autoRedirect={!referralPropertyId} />
        ) : null}
        <View style={styles.fields}>
          {/* 手机号:区号固定 +95,竖线右侧为号码输入 */}
          <View style={styles.field}>
            <HomeIcon name="phone" size={20} color={colors.primary} />
            <Pressable
              style={({ pressed }) => [styles.codeBtn, pressed && styles.pressed]}
              onPress={comingSoon}
              hitSlop={6}
            >
              <Text style={styles.codeText}>{COUNTRY_CODE}</Text>
              <HomeIcon name="chevronDown" size={12} color="#204DDA" />
            </Pressable>
            <View style={styles.vDivider} />
            <TextInput
              style={styles.input}
              value={mobile}
              onChangeText={(v) => setMobile(digitsOnly(v))}
              placeholder={t('user.mobilePlaceholder')}
              placeholderTextColor={colors.textSoft}
              keyboardType="phone-pad"
              maxLength={20}
              autoCapitalize="none"
            />
          </View>

          {/* 姓名:图标用设计稿同款 fluent:rename-a-20-filled(「Full Name」栏用的就是它) */}
          <View style={styles.field}>
            <HomeIcon name="renameA" size={20} color={colors.primary} />
            <TextInput
              style={styles.input}
              value={realName}
              onChangeText={setRealName}
              placeholder={t('user.namePlaceholder')}
              placeholderTextColor={colors.textSoft}
              maxLength={20}
              autoCapitalize="words"
              autoCorrect={false}
            />
          </View>

          {/* 密码:右侧眼睛切换明文 */}
          <View style={styles.field}>
            <HomeIcon name="lock" size={20} color={colors.primary} />
            <PasswordInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder={t('user.passwordPlaceholder')}
              placeholderTextColor={colors.textSoft}
              secureTextEntry={securePwd}
              autoCapitalize="none"
            />
            <Pressable onPress={() => setSecurePwd((v) => !v)} hitSlop={10}>
              <HomeIcon name={securePwd ? 'eyeOff' : 'eye'} size={16} color={colors.body} />
            </Pressable>
          </View>

          {!!password && !isPassword(password) && (
            <Text style={styles.passwordHint}>{t('user.invalidPassword')}</Text>
          )}
          <View style={styles.field}>
            <HomeIcon name="lock" size={20} color={colors.primary} />
            <PasswordInput
              style={styles.input}
              value={confirm}
              onChangeText={setConfirm}
              placeholder={t('user.confirmPasswordPlaceholder')}
              placeholderTextColor={colors.textSoft}
              secureTextEntry={secureConfirm}
              autoCapitalize="none"
            />
            <Pressable onPress={() => setSecureConfirm((v) => !v)} hitSlop={10}>
              <HomeIcon name={secureConfirm ? 'eyeOff' : 'eye'} size={16} color={colors.body} />
            </Pressable>
          </View>
        </View>

        {/* 条款勾选:整行可点切换,条款/隐私政策两个词单独可点 */}
        <View style={styles.agreeRow}>
          <Pressable onPress={() => setAgreed((v) => !v)} hitSlop={6}>
            {/* 选中态换成实心方块的 checkboxIndeterminate,与登录页记住我一致 */}
            <HomeIcon
              name={agreed ? 'checkboxIndeterminate' : 'checkbox'}
              size={20}
              color={agreed ? colors.primary : colors.softBlue}
            />
          </Pressable>
          <Text style={styles.agreeText}>
            <Text onPress={() => setAgreed((v) => !v)}>{t('user.agreePrefix')}</Text>
            <Text style={styles.agreeLink} onPress={comingSoon}>
              {t('user.terms')}
            </Text>
            <Text onPress={() => setAgreed((v) => !v)}>{t('user.agreeAnd')}</Text>
            <Text style={styles.agreeLink} onPress={comingSoon}>
              {t('user.privacyPolicy')}
            </Text>
            {/* 缅甸语的「同意」要放句尾,中英文这个键是空串 */}
            <Text onPress={() => setAgreed((v) => !v)}>{t('user.agreeSuffix')}</Text>
          </Text>
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.submitBtn,
            !canSubmit && styles.submitBtnDisabled,
            pressed && canSubmit && styles.pressed,
          ]}
          disabled={!canSubmit}
          onPress={() => void submit()}
        >
          <Text style={styles.submitText}>{t('user.register')}</Text>
        </Pressable>

        {!referralCode ? (
          <>
            <View style={styles.dividerRow}>
              <View style={styles.hLine} />
              <Text style={styles.dividerText}>{t('user.orLoginWith')}</Text>
              <View style={styles.hLine} />
            </View>

            <View style={styles.socials}>
              {SOCIALS.map((p) => p === 'facebook' ? <FacebookLoginEntry key={p} /> : p === 'apple' ? <AppleLoginEntry key={p} /> : (
                <Pressable
                  key={p}
                  style={({ pressed }) => [styles.socialBtn, pressed && styles.pressed]}
                  onPress={comingSoon}
                >
                  <SocialIcon provider={p} />
                </Pressable>
              ))}
            </View>
            <View style={styles.socials}>
              <TikTokLoginEntry />
            </View>
          </>
        ) : null}
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    backgroundColor: colors.surface,
    /* 稿面(505:1498 Form Section)圆角 24 */
    borderRadius: 24,
    padding: 24,
    gap: 8,
  },
  fields: { gap: 16 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 52,
    paddingHorizontal: 16,
    borderRadius: radius.btn,
    /* 稿面输入框是 `--secondary` #D9E1FB(与登录页、忘记密码页一致) */
    backgroundColor: colors.softBlue,
  },
  codeBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  codeText: {
    fontFamily: fonts.interMedium,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: colors.heading,
  },
  /* 设计稿区号与号码之间的竖线:1x20,#191A25 50% */
  vDivider: { width: 1, height: 20, backgroundColor: colors.textSoft },
  /* minWidth 0 同登录页:web 端 <input> 的 min-width:auto 会撑破字段,把右侧眼睛图标挤出去 */
  input: { flex: 1, minWidth: 0, fontFamily: fonts.inter, fontSize: 16, color: colors.heading },

  passwordHint: { fontFamily: fonts.inter, fontSize: 13, lineHeight: 21, color: '#575E72' },
  agreeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  /* 设计稿 Inter Medium 12/17.5,正文 #575E72、链接 #204DDA */
  agreeText: {
    flex: 1,
    fontFamily: fonts.interMedium,
    fontSize: 12,
    lineHeight: 17.5,
    letterSpacing: 0.14,
    color: '#575E72',
  },
  agreeLink: { color: '#204DDA' },

  submitBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: radius.btn,
    backgroundColor: colors.primary,
  },
  submitBtnDisabled: { opacity: 0.5 },
  submitText: {
    fontFamily: fonts.outfit,
    fontSize: 16,
    lineHeight: 28,
    color: '#FFFFFF',
    textAlign: 'center',
  },

  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  hLine: { flex: 1, height: 1, backgroundColor: colors.divider },
  dividerText: {
    paddingHorizontal: 8,
    fontFamily: fonts.interSemi,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.textSoft,
  },

  socials: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
  /**
   * 设计稿是 px31 的固定宽(20 的图标 → 82 宽),三枚 + 两道 16 间距 = 278。
   * 卡片可用宽 = 屏宽 - 32(页边距)- 48(卡片内边距),屏宽小于约 358 时会被挤破,
   * 故改成等分 + 上限 82:402 宽下与设计稿一致,窄屏自动收窄。
   */
  socialBtn: {
    flex: 1,
    minWidth: 0,
    maxWidth: 82,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.btn,
    borderWidth: 1,
    borderColor: colors.softBlue,
    backgroundColor: colors.surface,
  },

  pressed: { opacity: 0.85 },
});

/**
 * 酒店详情 · Policies 页签(Figma M-Trip / Hotel Details Policies 222:3503)
 *
 * 七块,自上而下:
 *   01 页头大图 222:3504     370x192 圆角 32,底部黑色渐变 + Hotel Policies(Inter 600/24 白)
 *   02 Booking Policies 222:3509  白底描边卡:CANCELLATION / PREPAYMENT 两段
 *                                 + Taxes & Fees 提示块(主色底 10%、圆角 12)
 *   03/04 Check-in / Check-out 222:3533 / 222:3556  纯白无描边卡,时间 Inter 700/48 主色
 *                                 (Check-in 卡底部还有一条分隔线 + Required Documents 列表)
 *   05 Children & Extra Beds 222:3568  三行,前两行带下分隔线;右侧要么 Complimentary 绿胶囊、要么价格
 *   06 Pet Policy 222:3600   左 36x64 圆底爪印 + 标题正文
 *   07 Property Rules 222:3611  三张小卡(白底 `--secondary` 描边 圆角 12 padding 17):图标 + 名称 + 说明
 */

import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { LocalizedText as Text } from '@/components/common/LocalizedText';
import { useTranslation } from 'react-i18next';

import { TEMP_POLICIES_HEADER } from '@/assets/tempImages';
import type { GoodsDetail } from '@/types/models';
import { resolveMediaUri } from '@/utils/media';
import { hotelInfoIcon } from './hotelInfoIcons';
import HomeIcon from '@/components/home/HomeIcon';
import { DETAIL_DIVIDER, detailShared } from '@/components/hotel/detailShared';
import { colors, radius, shadows } from '@/config/theme';
import { fonts } from '@/config/typography';
import {
  DETAIL_CHECK_TIMES,
  DETAIL_EXTRA_BEDS,
  DETAIL_PROPERTY_RULES,
  DETAIL_REQUIRED_DOCS,
} from '@/screens/hotel/detailDemo';
import { useSiteStore } from '@/store/siteStore';
import { formatMoney } from '@/utils/format';

/** 设计稿这一页的小标题用的是这一版深蓝 */
const HEADING_BLUE = '#204DDA';

export default function HotelPoliciesTab({ detail }: { detail?: GoodsDetail }) {
  const { t } = useTranslation();
  const currency = useSiteStore((s) => s.currency);

  const policy = detail?.hotelPolicies;
  const cover = resolveMediaUri(detail?.cover_image || detail?.images?.[0]);
  const booking = detail ? policy?.booking : {
    cancellation: t('hotels.detail.policies.booking.cancellation.body'),
    prepayment: t('hotels.detail.policies.booking.prepayment.body'),
    taxesFees: t('hotels.detail.policies.taxes.body'),
  };
  const refundRules = booking?.cancellation ? [] : detail?.refundRules ?? [];
  const documents = detail ? policy?.checkIn?.documents ?? []
    : DETAIL_REQUIRED_DOCS.map(key => t('hotels.detail.policies.docs.' + key));
  const times = DETAIL_CHECK_TIMES.map(item => ({
    ...item,
    time: detail
      ? policy?.[item.key]?.time || (item.key === 'checkIn' ? detail.open_time : detail.close_time)
      : item.time,
    description: detail ? policy?.[item.key]?.description : t(`hotels.detail.policies.${item.key}.body`),
  })).filter(item => item.time || item.description || (item.key === 'checkIn' && documents.length));
  const pet = detail ? (policy?.pet?.status === false ? undefined : policy?.pet?.description) : t('hotels.detail.policies.pet.body');
  const beds = detail ? (policy?.children ?? []).filter(row => row.status !== false).map(row => {
    const amount = row.amount?.replace(/[,\s]/g, '') ?? '';
    const price = /^\d+(\.\d+)?$/.test(amount) ? [row.currency, row.amount].filter(Boolean).join(' ') : row.amount;
    return { ...row, complimentary: /^0+(\.0+)?$/.test(amount), price: price && [price, row.unit].filter(Boolean).join(' / ') };
  }) : DETAIL_EXTRA_BEDS.map(bed => ({
    name: t(`hotels.detail.policies.extraBeds.${bed.key}.label`),
    description: t(`hotels.detail.policies.extraBeds.${bed.key}.body`),
    complimentary: bed.complimentary,
    price: formatMoney(bed.price ?? 0, currency) + ' ' + t('hotels.detail.rooms.perNight'),
  }));
  const rules = detail ? (policy?.rules ?? []).filter(rule => rule.status !== false).map(rule => ({
    ...rule, icon: rule.icon === 'pool' ? 'poolHours' as const : hotelInfoIcon(rule.name, rule.icon, 'propertyRules'),
  })) : DETAIL_PROPERTY_RULES.map(rule => ({
    name: t(`hotels.detail.policies.rules.${rule.key}.title`),
    description: t(`hotels.detail.policies.rules.${rule.key}.body`),
    icon: rule.icon,
  }));
  const hasBooking = !!(booking?.cancellation || booking?.prepayment || booking?.taxesFees || refundRules.length);
  if (!hasBooking && !times.length && !beds.length && !pet && !rules.length) {
    return <View style={detailShared.panel}><Text style={detailShared.body}>{t('common.empty')}</Text></View>;
  }

  return (
    <View style={styles.root}>
      {cover || !detail ? (
        <View style={styles.header}>
          <Image source={cover ? { uri: cover } : TEMP_POLICIES_HEADER} style={StyleSheet.absoluteFill} resizeMode="cover" />
          <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
            <Defs>
              <LinearGradient id="policiesHeaderShade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#000000" stopOpacity={0} />
                <Stop offset="1" stopColor="#000000" stopOpacity={0.6} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#policiesHeaderShade)" />
          </Svg>
          <Text style={styles.headerTitle}>{t('hotels.detail.policies.title')}</Text>
        </View>
      ) : <Text style={detailShared.sectionTitle}>{t('hotels.detail.policies.title')}</Text>}

      {/* 02 预订政策 */}
      {hasBooking && (
        <View style={styles.bookingCard}>
          <View style={detailShared.panelHeadRow}>
            <HomeIcon name="bookingPolicy" width={18} height={20} color={HEADING_BLUE} />
            <Text style={[detailShared.panelTitle, styles.heading, styles.headingBlue]}>
              {t('hotels.detail.policies.booking.title')}
            </Text>
          </View>

          {(['cancellation', 'prepayment'] as const).map((key) => booking?.[key] ? (
            <View key={key} style={styles.clause}>
              <Text style={styles.clauseTitle}>
                {t(`hotels.detail.policies.booking.${key}.title`)}
              </Text>
              <Text style={detailShared.body}>
                {booking[key]}
              </Text>
            </View>
          ) : null)}
          {refundRules.map((rule, index) => {
            const room = detail?.skus.find(sku => sku.id === rule.sku_id);
            const kind = rule.rule_type === 3 ? 'nonRefundable' : rule.rule_type === 1 ? 'freeCancel' : 'tieredRefund';
            return (
              <View key={index} style={styles.clause}>
                <Text style={styles.clauseTitle}>{room?.room_name || t('hotels.detail.policies.booking.cancellation.title')}</Text>
                <Text style={detailShared.body}>{[t('hotels.lite.policy.' + kind), rule.remark].filter(Boolean).join('\n')}</Text>
              </View>
            );
          })}
          {!!booking?.taxesFees && (
            <View style={styles.notice}>
              <Text style={styles.noticeTitle}>{t('hotels.detail.policies.taxes.title')}</Text>
              <Text style={detailShared.body}>{booking.taxesFees}</Text>
            </View>
          )}
        </View>
      )}

      {/* 03/04 入住 / 退房 */}
      {times.map((item) => (
        <View key={item.key} style={detailShared.panelPlain}>
          <View style={styles.checkBlock}>
            <View style={detailShared.panelHeadRow}>
              <HomeIcon name={item.icon} size={18} color={colors.primary} />
              <Text style={[detailShared.panelTitle, styles.heading]}>
                {t(`hotels.detail.policies.${item.key}.title`)}
              </Text>
            </View>
            {!!item.time && <Text style={styles.checkTime}>{item.time}</Text>}
            {!!item.description && <Text style={detailShared.body}>{item.description}</Text>}
          </View>

          {/* Required Documents 只有入住卡有 */}
          {item.key === 'checkIn' && documents.length > 0 ? (
            <View style={styles.docsBlock}>
              <Text style={styles.docsTitle}>{t('hotels.detail.policies.requiredDocs')}</Text>
              {documents.map((doc, index) => (
                <Text key={index} style={styles.docItem}>
                  {doc}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      ))}

      {/* 05 加床政策 */}
      {beds.length > 0 && (
        <View style={[detailShared.panel, styles.gap24]}>
          <View style={detailShared.panelHeadRow}>
            <HomeIcon name="children" width={20.5} height={20} color={colors.primary} />
            <Text style={[detailShared.panelTitle, styles.heading]}>{t('hotels.detail.policies.extraBeds.title')}</Text>
          </View>

          <View style={styles.bedList}>
            {beds.map((bed, i) => (
              <View
                key={i}
                style={[styles.bedRow, i < beds.length - 1 && styles.bedRowBordered]}
              >
                <View style={styles.bedText}>
                  <Text style={styles.bedLabel}>
                    {bed.name}
                  </Text>
                  {!!bed.description && <Text style={detailShared.body}>{bed.description}</Text>}
                </View>

                {bed.complimentary ? (
                  <View style={styles.complimentary}>
                    <Text style={styles.complimentaryText}>
                      {t('hotels.detail.policies.extraBeds.complimentary')}
                    </Text>
                  </View>
                ) : bed.price ? (
                  <Text style={styles.bedPrice}>{bed.price}</Text>
                ) : null}
              </View>
            ))}
          </View>
        </View>
      )}

      {/* 06 宠物政策 */}
      {!!pet && (
        <View style={[detailShared.panel, styles.petCard]}>
          <View style={styles.petIcon}>
            <HomeIcon name="paw" width={30} height={28.5} color={colors.primary} />
          </View>
          <View style={styles.petText}>
            <Text style={detailShared.panelTitleDark}>{t('hotels.detail.policies.pet.title')}</Text>
            <Text style={detailShared.body}>{pet}</Text>
          </View>
        </View>
      )}

      {/* 07 住店规则 */}
      {rules.length > 0 && (
        <View style={[detailShared.panel, styles.gap24]}>
          <View style={detailShared.panelHeadRow}>
            <HomeIcon name="propertyRules" width={18} height={19} color={colors.primary} />
            <Text style={[detailShared.panelTitle, styles.heading]}>{t('hotels.detail.policies.rules.title')}</Text>
          </View>

          <View style={styles.gap24}>
            {rules.map((rule, index) => (
              <View key={index} style={styles.ruleCard}>
                <HomeIcon
                  name={rule.icon}
                  size={20}
                  color={colors.primary}
                />
                <Text style={styles.ruleTitle}>
                  {rule.name}
                </Text>
                <Text style={styles.ruleBody}>
                  {rule.description}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 24 },
  gap24: { gap: 24 },
  heading: { flex: 1 },
  headingBlue: { color: HEADING_BLUE },

  header: {
    height: 192,
    borderRadius: radius.card,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    padding: 24,
  },
  headerTitle: {
    fontFamily: fonts.interSemi,
    fontSize: 24,
    lineHeight: 32,
    color: '#FFFFFF',
  },

  bookingCard: {
    gap: 24,
    padding: 24,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.softBlue,
    backgroundColor: colors.card,
    ...shadows.subtle,
  },
  clause: { gap: 8 },
  clauseTitle: {
    fontFamily: fonts.interSemi,
    fontSize: 16,
    lineHeight: 20,
    letterSpacing: 0.7,
    color: colors.heading,
    textTransform: 'uppercase',
  },
  notice: {
    gap: 4,
    padding: 16,
    borderRadius: radius.btn,
    backgroundColor: 'rgba(65, 105, 237, 0.1)',
  },
  noticeTitle: {
    fontFamily: fonts.interSemi,
    fontSize: 16,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: HEADING_BLUE,
  },

  checkBlock: { gap: 16 },
  checkTime: {
    fontFamily: fonts.interBold,
    fontSize: 48,
    lineHeight: 56,
    letterSpacing: -0.96,
    color: colors.primary,
  },
  docsBlock: {
    gap: 8,
    marginTop: 24,
    paddingTop: 25,
    borderTopWidth: 1,
    borderTopColor: DETAIL_DIVIDER,
  },
  docsTitle: {
    fontFamily: fonts.interMedium,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: colors.hot,
  },
  /* 设计稿每条前面留了一段空占位(项目符号是空的),这里用左内缩还原 */
  docItem: {
    paddingLeft: 15,
    fontFamily: fonts.inter,
    fontSize: 16,
    lineHeight: 24,
    color: colors.heading,
  },

  bedList: { gap: 16 },
  bedRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 },
  bedRowBordered: { paddingBottom: 17, borderBottomWidth: 1, borderBottomColor: DETAIL_DIVIDER },
  bedText: { flex: 1, gap: 4 },
  bedLabel: {
    fontFamily: fonts.interMedium,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: colors.heading,
  },
  bedPrice: {
    maxWidth: '45%',
    fontFamily: fonts.interMedium,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: colors.heading,
    textAlign: 'right',
  },
  complimentary: {
    maxWidth: '58%',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
  },
  complimentaryText: {
    textAlign: 'center',
    fontFamily: fonts.interSemi,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.6,
    color: colors.statusPaid,
  },

  petCard: { flexDirection: 'row', alignItems: 'center', gap: 24 },
  petIcon: {
    width: 36,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    backgroundColor: '#E5EEFF',
  },
  petText: { flex: 1, gap: 4 },

  ruleCard: {
    gap: 4,
    padding: 17,
    borderRadius: radius.btn,
    borderWidth: 1,
    borderColor: colors.softBlue,
    backgroundColor: colors.card,
  },
  ruleTitle: {
    marginTop: 4,
    fontFamily: fonts.interMedium,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: colors.heading,
  },
  ruleBody: {
    fontFamily: fonts.interSemi,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.6,
    color: colors.textSoft,
  },
});

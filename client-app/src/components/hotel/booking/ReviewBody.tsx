/**
 * 一段住宿的复核内容(设计稿 Step 3 `1675:6404` 与 Stay 明细页 `1675:9677` 的 Main,逐块相同)
 *
 * 酒店 → 入离/人数 → 房型 → 加购与特殊要求 → 加订 → 金额 → 钱包 → 政策条款。
 * 两个屏只差外层壳与吸底按钮,所以把这一段抽出来共用。
 */

import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { colors, radius } from '@/config/theme';
import { fonts } from '@/config/typography';

import { TEMP_ROOM_COVERS } from '@/assets/tempImages';
import {
  AddOnServiceCard,
  CancellationCard,
  PriceBreakdownCard,
  RoomSummaryCard,
  StayDetailsGrid,
  type PriceRow,
} from '@/components/hotel/booking/ReviewCards';
import SelectedRoomsCard from '@/components/hotel/booking/SelectedRoomsCard';
import {
  cancellationPolicyText,
  formatWeekdayDate,
  guestRoomLabel,
  nightsBetween,
  nightsLowerLabel,
} from '@/components/hotel/booking/bookingFormat';
import type { BookingStay } from '@/screens/hotel/bookingDemo';
import type { CartRoom } from '@/store/roomCartStore';
import { useSiteStore } from '@/store/siteStore';
import { formatAmount, formatMoney } from '@/utils/format';

interface Props {
  stay: BookingStay;
  onComingSoon: () => void;
  /**
   * 购物车里的房型(新稿 2659:14990「Selected Rooms」)。
   * 不传或为空就不渲染这张卡 —— Stay 明细页与关怀模式仍是单房型,版式不变。
   */
  cartRooms?: CartRoom[];
  /** 「Edit Rooms」回购物车页;不传则不显示该入口 */
  onEditRooms?: () => void;
  /**
   * 多房间模式下的**整车**房费合计(Σ 单价 × 间数 × 晚数)。
   * 不传就按 `stay` 那一间算 —— Stay 明细页 / 关怀模式 / 演示模式走这条路,数值与从前一致。
   */
  roomTotal?: number;
  stayRoomPrices?: { checkIn: string; checkOut: string; original: number }[];
  /**
   * 长住优惠(多房间由 `trip/quote` 试算给出;PRD 302-309 价格明细要单列一行)。
   * 不传或为 0 不渲染该行,合计也不扣。
   */
  longstayDiscount?: number;
  /** 附加服务金额(真实酒店):明细单列一行并计入合计;演示数据不传 */
  addonAmount?: number;
  /** 当前房型的退改规则(`useBookingWizard().refundRules`);演示数据不传 */
  refundRules?: Array<{ rule_type: number }>;
  /** 顶部酒店卡的名称(新稿把房型卡换成了酒店卡);缺省则不渲染该卡 */
  hotelName?: string;
  /** 第 1 步填的特殊要求;非空时在入住信息里多一行,下单前让用户确认(QA CA_TC_082) */
  specialRequest?: string;
  /**
   * 多房间钱包全额支付时第 2 步就是终点(新稿 2659:13152),此时价格明细要把已应用的券列出来,
   * 合计才与实扣对得上;其余情况券仍在支付步,不传。
   */
  couponLine?: { name: string; discount: number } | null;
  /** 钱包抵扣额(稿面「Wallet Credit Used」主色行 + 合计胶囊「Wallet applied」);0 不显示 */
  walletCredit?: number;
  /** 价格明细下方的钱包卡(多房间新稿);不传不渲染 */
  addStaySlot?: React.ReactNode;
  walletSlot?: React.ReactNode;
  /**
   * 替换顶部商品区(酒店卡 + Selected Rooms / 单房型卡)。多酒店行程在这里放 Stay 1 / Stay 2 卡片
   * (Figma 1675:9406),其余区块不变。
   */
  topSlot?: React.ReactNode;
}

export default function ReviewBody({
  stay,
  onComingSoon,
  cartRooms,
  onEditRooms,
  hotelName,
  roomTotal,
  stayRoomPrices,
  longstayDiscount = 0,
  addonAmount = 0,
  refundRules = [],
  specialRequest = '',
  couponLine = null,
  walletCredit = 0,
  addStaySlot = null,
  walletSlot = null,
  topSlot = null,
}: Props) {
  /** 购物车里有房型才走「酒店卡 + Selected Rooms」的新版式 */
  const hasCart = (cartRooms?.length ?? 0) > 0;
  const { t, i18n } = useTranslation();
  const currency = useSiteStore((s) => s.currency);

  const nights = nightsBetween(stay.checkIn, stay.checkOut);
  const nightsText = nightsLowerLabel(t, nights);
  const guests = stay.adults + stay.childCount;
  /** 房费与合计的口径:多房间看整车(`roomTotal`),单房型看这一段住宿 */
  const roomPrice = roomTotal ?? stay.roomPrice;
  const stayTotal = roomTotal ?? stay.total;

  /**
   * 价格明细分两套:
   *   演示数据 —— 按设计稿三行(原价划线 / 房费 / 服务费与税费 10%);
   *   真实商品 —— **只列后端真的会收的部分**。后端定价链路是「锁库存得出的房费 → 长住折扣 → 优惠券」,
   *     没有税费这一项,照设计稿凭空展示 10% 会与实际扣款对不上。
   */
  const rows: PriceRow[] = stay.demo
    ? [
        {
          key: 'original',
          label: t('hotels.booking.review.originalPrice', { nights: nightsText }),
          value: formatAmount(stay.originalPrice, currency),
          strike: true,
        },
        {
          key: 'room',
          label: t('hotels.booking.review.roomPrice', { nights: nightsText }),
          value: formatAmount(roomPrice, currency),
        },
        {
          key: 'taxes',
          label: t('hotels.booking.review.taxes', { percent: stay.taxPercent }),
          value: formatAmount(stay.taxes, currency),
        },
      ]
    : [
        ...(stayRoomPrices
          ? stayRoomPrices.map((part, i) => ({
              key: 'room-' + i,
              label: t('hotels.booking.trip.stay', { index: i + 1 }) + ' · ' +
                t('hotels.booking.review.roomPrice', { nights: nightsLowerLabel(t, nightsBetween(part.checkIn, part.checkOut)) }),
              value: formatAmount(part.original, currency),
            }))
          : [{
              key: 'room',
              label: t('hotels.booking.review.roomPrice', { nights: nightsText }),
              value: formatAmount(roomPrice, currency),
            }]),
        ...(longstayDiscount > 0
          ? [
              {
                key: 'longstay',
                label: t('hotels.booking.review.longStayDiscount'),
                value: `-${formatAmount(longstayDiscount, currency)}`,
              },
            ]
          : []),
        ...(addonAmount > 0
          ? [
              {
                key: 'addons',
                label: t('hotels.booking.review.addonServices'),
                value: formatAmount(addonAmount, currency),
              },
            ]
          : []),
      ];

  /**
   * 券**不在这一步**(用户 2026-09-22 定的,与稿面 371:1887 一致):
   * 价格明细只列原价/房费/税费,选券挪到第 4 步的 COUPONS 卡。
   * 所以这里的合计就是明细合计(房费 − 长住优惠),不再扣券。
   */
  const payable = Math.max(0, stayTotal - longstayDiscount) + addonAmount;
  /** 多房间钱包全额支付:明细追加券行与钱包抵扣行,合计 = 还需另付的部分(全额覆盖时为 0) */
  if (couponLine && couponLine.discount > 0) {
    rows.push({
      key: 'couponLine',
      label: couponLine.name,
      value: `-${formatAmount(couponLine.discount, currency)}`,
      discount: true,
    });
  }
  if (walletCredit > 0) {
    rows.push({
      key: 'walletCredit',
      label: t('hotels.booking.review.walletCredit'),
      value: `-${formatAmount(walletCredit, currency)}`,
      accent: true,
    });
  }
  const due = Math.max(0, payable - (couponLine?.discount ?? 0) - walletCredit);

  return (
    <View style={styles.root}>
      {topSlot ?? (hasCart ? (
        <View style={styles.hotelCard}>
          {stay.hotelImage ? <Image source={{ uri: stay.hotelImage }} style={styles.hotelImage} /> : null}
          <View style={styles.hotelInfo}>
            <Text style={styles.hotelName}>{hotelName || stay.hotelName}</Text>
            {stay.address ? <Text style={styles.address}>{stay.address}</Text> : null}
          </View>
        </View>
      ) : (
        <RoomSummaryCard
          /* 真实房型没有封面图(接口 images 为空),沿用设计稿的临时房型图兜底 */
          cover={TEMP_ROOM_COVERS[stay.roomKey] ?? TEMP_ROOM_COVERS.deluxe}
          badge={t('hotels.booking.review.preferred')}
          name={stay.roomName ?? t(`hotels.detail.rooms.names.${stay.roomKey}`)}
          guestsLabel={t(guests === 1 ? 'hotels.results.guestOne' : 'hotels.results.guests', { guests })}
          bedLabel={t('hotels.detail.rooms.beds.king')}
          areaLabel={t('hotels.detail.rooms.area', {
            area: 40,
            unit: t('hotels.detail.rooms.units.sqm'),
          })}
        />
      ))}

      {/* 每段卡片已分别列出日期、房间和人数，不能给整单再套用最后一段日期。 */}
      {!stayRoomPrices ? (
        <StayDetailsGrid
          rows={[
            {
              key: 'dates',
              icon: 'calendar',
              iconWidth: 18,
              iconHeight: 20,
              label: t('hotels.booking.review.checkInOut'),
              value: t('hotels.booking.review.checkInOutValue', {
                checkIn: formatWeekdayDate(stay.checkIn, i18n.language),
                checkOut: formatWeekdayDate(stay.checkOut, i18n.language),
              }) + ' (' + nightsText + ')',
            },
            {
              key: 'guests',
              icon: 'travelers',
              iconWidth: 22,
              iconHeight: 16,
              label: t('hotels.booking.review.guestsRooms'),
              /* 多房间模式下间数是车里的总间数,不是这一段住宿的计数器 */
              value: guestRoomLabel(t, {
                adults: stay.adults,
                children: stay.childCount,
                rooms: hasCart
                  ? (cartRooms ?? []).reduce((sum, room) => sum + room.quantity, 0)
                  : stay.rooms,
              }),
            },
          ]}
        />
      ) : null}

      {hasCart && !topSlot ? (
        <SelectedRoomsCard rooms={cartRooms ?? []} onEdit={onEditRooms ?? onComingSoon} />
      ) : null}

      {stay.addons.length ? (
        <AddOnServiceCard
          title={t('hotels.booking.review.addOnService')}
          chips={stay.addons.map((key) => t(`hotels.booking.addons.${key}.title`))}
        />
      ) : null}

      {specialRequest.trim() ? (
        <View style={styles.requestCard}>
          <Text style={styles.hotelName}>{t('hotels.booking.dates.specialRequests')}</Text>
          <Text style={styles.requestText}>{specialRequest.trim()}</Text>
        </View>
      ) : null}

      {addStaySlot}

      <PriceBreakdownCard
        title={t('hotels.booking.review.priceBreakdown')}
        rows={rows}
        totalLabel={t('hotels.booking.review.totalAmount')}
        /* 积分不是金额,不能走 formatAmount(会按币种补小数位),用语言环境的千分位;
           用了钱包则换成稿面的「Wallet applied」主色胶囊 */
        pointsLabel={
          walletCredit > 0
            ? t('hotels.booking.payment.walletApplied')
            : t('hotels.booking.review.earnPoints', {
                points: stay.points.toLocaleString(i18n.language),
              })
        }
        pointsAccent={walletCredit > 0}
        total={formatMoney(due, currency)}
      />

      {walletSlot}

      <View style={styles.policies}>
        <CancellationCard
          title={t('hotels.booking.review.cancellationPolicy')}
          desc={cancellationPolicyText(t, i18n.language, {
            demo: Boolean(stay.demo),
            checkIn: stay.checkIn,
            rules: refundRules,
          })}
        />
        {/**
         * 新稿 2659:13281 把「勾选同意」改成了一行**纯说明文字**(继续即视为同意),
         * 不再是下一步的门禁 —— `useBookingWizard` 里那段 `!agreed` 拦截已一并去掉。
         */}
        <Text style={styles.termsNote}>{t('hotels.booking.review.agreeNote')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 24 },
  policies: { gap: 16 },

  hotelImage: { width: 88, height: 88, borderRadius: 16 },
  hotelInfo: { flex: 1, gap: 6 },
  address: { fontFamily: fonts.inter, fontSize: 14, lineHeight: 20, color: colors.textSoft },
  requestCard: { padding: 20, gap: 12, borderRadius: 24, backgroundColor: colors.surface },
  requestText: { padding: 8, borderRadius: 12, backgroundColor: colors.softBlue, color: colors.heading },
  hotelCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    width: '100%',
    padding: 16,
    borderRadius: radius.btn,
    borderWidth: 1,
    borderColor: colors.softBlue,
    backgroundColor: colors.surface,
  },
  hotelName: {
    fontFamily: fonts.interSemi,
    fontSize: 18,
    lineHeight: 24,
    color: colors.heading,
  },
  /* 条款说明(2659:13281):Inter 400/12,弱化在取消政策下方 */
  termsNote: {
    fontFamily: fonts.inter,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSoft,
  },
});

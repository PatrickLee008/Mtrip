/**
 * 订房向导 · 一个路由 + 内部分步(Figma M-Trip / `Multi Booking Hotel Booking Flow` 1675:5776)
 *
 * 与酒店详情页「一个壳 + 六个页签组件」同一做法:壳(状态栏黑条 / 进度条 / 滚动区 / 吸底栏)在这里,
 * 每一步的内容各自一个组件:
 *   dates   1675:6069 → components/hotel/booking/BookingStepDates
 *   guests  1675:6292 → components/hotel/booking/BookingStepGuests
 *   review  1675:6404 → components/hotel/booking/ReviewBody(与 Stay 明细页共用)
 *   trip    1675:9406 → 本文件内联(两张汇总卡 + Add More Stay + 合计明细,结构简单不另拆)
 *   payment 1675:6537 → components/hotel/booking/BookingStepPayment
 *
 * 步骤序列:dates → guests → review →(多住宿才有 trip)→ payment。
 * 进度条固定 4 格;**多住宿的支付页没有进度条**(设计稿 1675:9158 确实没画)。
 *
 * **状态与下单逻辑全在 `useBookingWizard`**(与关怀模式 `HotelBookingLiteScreen` 共用一份):
 * 两种模式(真实 / 演示)、只开通钱包余额渠道、加购与多住宿不提交、优惠券由服务端试算,
 * 这些约定的完整说明见该 Hook 的头部注释。本文件只负责完整模式的排版。
 *
 * 钱包部分抵扣(PRD 模块 25,2026-11-11):钱包卡「Use wallet」开关默认开(后台 autoApply),抵扣
 * min(余额, 单笔限额, 应付);付不清的剩余由 MMQR 付。核对页 / 支付页的价格汇总显示抵扣额与还需另付,
 * 开着且抵扣了金额时钱包卡下放「mTrip Wallet Applied」小卡(`3465:9396`)。支付页汇总卡按
 * 「Hotel Payment - mTrip Wallet」`3465:8719`:付清时合计 MMK 0 +「Zero Out of Pocket」。
 *
 * 走 comingSoon 的:区号选择、Save Info、优惠券、Pay by other / Share、Payment Summary 展开、
 * 新增卡片、Add Hotel and Homestay 的二次搜索(演示模式下直接把设计稿的第二段住宿加进来)。
 */

import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused, useRoute, type RouteProp } from '@react-navigation/native';

import { LoadingView } from '@/components/common/StateViews';
import TravelerPicker from '@/components/more/TravelerPicker';
import HomeIcon from '@/components/home/HomeIcon';
import AlertDialog from '@/components/hotel/booking/AlertDialog';
import BookingBottomBar from '@/components/hotel/booking/BookingBottomBar';
import BookingProgress from '@/components/hotel/booking/BookingProgress';
import BookingStepDates from '@/components/hotel/booking/BookingStepDates';
import BookingStepDetails from '@/components/hotel/booking/BookingStepDetails';
import WalletAppliedPod from '@/components/hotel/booking/WalletAppliedPod';
import WalletCard from '@/components/hotel/booking/WalletCard';
import BookingStepGuests from '@/components/hotel/booking/BookingStepGuests';
import BookingStepPayment from '@/components/hotel/booking/BookingStepPayment';
import CouponPickerSheet from '@/components/hotel/booking/CouponPickerSheet';
import CouponSelectCard from '@/components/hotel/booking/CouponSelectCard';
import ReviewBody from '@/components/hotel/booking/ReviewBody';
import { AddMoreStayCard, PriceBreakdownCard } from '@/components/hotel/booking/ReviewCards';
import StaySummaryCard from '@/components/hotel/booking/StaySummaryCard';
import { BOTTOM_BAR_HEIGHT, bookingShared } from '@/components/hotel/booking/bookingShared';
import { PAGE_PADDING, colors, shadows } from '@/config/theme';
import { fonts } from '@/config/typography';
import type { RootStackParamList } from '@/navigation/types';
import { ADDITIONAL_QUOTA, useBookingWizard } from '@/screens/hotel/useBookingWizard';
import { useRoomCartStore } from '@/store/roomCartStore';
import { formatAmount, formatMoney } from '@/utils/format';

export default function HotelBookingScreen() {
  const route = useRoute<RouteProp<RootStackParamList, 'HotelBooking'>>();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [selectingGuest, setSelectingGuest] = useState(false);
  /** 复核步的「Selected Rooms」与顶部酒店卡都取购物车这一份 */
  const cartRooms = useRoomCartStore((s) => s.items);
  const cartHotelName = useRoomCartStore((s) => s.hotelName);

  const {
    t,
    i18n,
    currency,
    isLogin,
    navigation,
    comingSoon,
    step,
    index,
    sequence,
    cartMode,
    walletCovers,
    hotelStays,
    stayTotals,
    removeStay,
    stayCardFor,
    tripRooms,
    primaryLabel,
    checkoutTime,
    stays,
    current,
    multi,
    loadingGoods,
    roomCount,
    request,
    setRequest,
    form,
    setForm,
    patchStay,
    toggleAddon,
    addSecondStay,
    method,
    selectMethod,
    mmqrEnabled,
    walletOn,
    setWalletOn,
    walletCap,
    walletApplied,
    remainingDue,
    expanded,
    setExpanded,
    walletBalance,
    payAtHotelAvailable,
    hotelBalance,
    addonOptions,
    addonTotal,
    payableTotal,
    longstayDiscount,
    reviewRoomTotal,
    refundRules,
    tripTotal,
    submitting,
    payResult,
    setPayResult,
    failReason,
    priceChange,
    confirmPriceChange,
    cancelPriceChange,
    goSuccess,
    couponEnabled,
    couponList,
    couponId,
    couponLoading,
    couponOpen,
    setCouponOpen,
    setCouponId,
    setCouponTouched,
    bestCoupon,
    appliedCoupon,
    hasUsableCoupon,
    hotelNameOf,
    summaryFor,
    goBack,
    goNext,
  } = useBookingWizard({ params: route.params, successRoute: 'BookingSuccess' });
  /** 多酒店行程:两段及以上住宿(第 2 步 Stay 卡片、第 3 步首卡眉头) */
  const multiHotel = hotelStays.length > 1;

  /* ---------------------------------------------------------------- 钱包部分抵扣 */
  /** 真实下单态才提示余额问题(演示 / 未登录的余额是设计稿数值) */
  const realPay = !current.demo && isLogin;
  /** 开着钱包却一分都抵不了(余额 0):红字「余额不足」 */
  const walletEmpty = realPay && walletOn && walletApplied <= 0 && payableTotal > 0;
  /** 付不清:灰字「剩余 X 用其他方式支付」 */
  const walletNote =
    walletOn && walletApplied > 0 && remainingDue > 0
      ? t('hotels.booking.wallet.remainingNote', { amount: formatMoney(remainingDue, currency) })
      : null;
  const walletPod =
    walletOn && walletApplied > 0 ? (
      <WalletAppliedPod balance={walletBalance} applied={walletApplied} due={remainingDue} cap={walletCap} />
    ) : null;

  const renderStep = () => {
    switch (step) {
      case 'details':
        /* 多房间第 1 步(新稿 2659:12801):日期 / 间数来自购物车只读展示 + 住客信息 + 特殊要求 + 加购 */
        return (
          <BookingStepDetails
            checkIn={current.checkIn}
            checkOut={current.checkOut}
            adults={current.adults}
            childCount={current.childCount}
            rooms={roomCount}
            form={form}
            onChangeForm={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
            onSelectTraveler={() => setSelectingGuest(true)}
            request={request}
            onChangeRequest={setRequest}
            addons={current.addons}
            addonOptions={current.demo ? null : addonOptions}
            onToggleAddon={toggleAddon}
            onOpenInsurance={() => navigation.navigate('Insurance')}
            onComingSoon={comingSoon}
          />
        );
      case 'guests':
        return (
          <BookingStepGuests
            form={form}
            additionalQuota={ADDITIONAL_QUOTA}
            onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
            onSelectTraveler={() => setSelectingGuest(true)}
            onAddGuest={() => navigation.navigate('AddGuest')}
            onSaveInfo={comingSoon}
            onComingSoon={comingSoon}
          />
        );
      case 'review':
        return (
          <View style={styles.reviewGroup}>
            <ReviewBody
              stay={current}
              /* 新稿:顶部酒店卡 + Selected Rooms,Edit Rooms 回购物车页 */
              /* 多酒店:人数与间数按所有住宿算 */
              cartRooms={multiHotel ? tripRooms : cartRooms}
              /* 多酒店(Figma 1675:9406):商品区换成 Stay 1 / Stay 2 … 卡片,其余区块不变 */
              topSlot={
                multiHotel ? (
                  <View style={styles.stayList}>
                    {hotelStays.map((stay, i) => {
                      const card = stayCardFor(stay);
                      return (
                        <StaySummaryCard
                          key={stay.key}
                          stayLabel={t('hotels.booking.trip.stay', { index: i + 1 })}
                          onDelete={() => removeStay(stay.key)}
                          hotelName={stay.hotelName}
                          dateLabel={card.dateLabel}
                          roomLabel={card.roomLabel}
                          viewDetailsLabel={t('hotels.booking.payment.viewDetails')}
                          onViewDetails={() => navigation.navigate('StayDetail', { index: i })}
                          totalLabel={t('hotels.booking.review.totalAmount')}
                          pointsLabel={t('hotels.booking.review.earnPoints', { points: 0 })}
                          total={formatMoney(stayTotals[i] ?? 0, currency)}
                        />
                      );
                    })}
                  </View>
                ) : null
              }
              hotelName={cartHotelName}
              /* 房费以试算为准:多房间按整车,单房型试算到了才覆盖(否则按这一段住宿预估) */
              roomTotal={reviewRoomTotal}
              /* 长住优惠来自 trip/quote 试算(与下单同口径),单房型链路为 0 不显示 */
              longstayDiscount={longstayDiscount}
              /* 附加服务(不进券与长住折扣,取消全额退),试算到了取试算,否则按同公式预估 */
              addonAmount={current.demo ? 0 : addonTotal}
              refundRules={refundRules}
              specialRequest={request}
              addStaySlot={
                <AddMoreStayCard
                  title={t('hotels.booking.review.addMoreStay')}
                  desc={t('hotels.booking.review.addMoreStayDesc')}
                  action={t('hotels.booking.review.addHotel')}
                  onPress={addSecondStay}
                  compact
                />
              }
              onEditRooms={() => navigation.navigate('RoomCart')}
              onComingSoon={comingSoon}
              /**
               * 多房间新稿(2659:13152):钱包在这一步。开着钱包且余额够付全款时这一步就是终点(Pay Now),
               * 所以券卡也放在这一步(QA P_TC_001:余额够付时也要能选 / 换 / 取消券),明细列出当前券与钱包抵扣。
               */
              couponLine={
                cartMode && couponEnabled && appliedCoupon
                  ? { name: appliedCoupon.name, discount: appliedCoupon.discount }
                  : null
              }
              /**
               * 钱包抵扣额(部分抵扣也列):明细「Wallet Credit Used」行,合计 = 还需另付。
               * 只有多房间(钱包与券都在这一步)才列;单房型的券与钱包都在支付步,这里列了合计会对不上。
               */
              walletCredit={cartMode && walletOn ? walletApplied : 0}
              walletSlot={
                cartMode ? (
                  <View style={styles.walletSlot}>
                    {/* 支持到店付款的酒店:钱包这一步就可能直接付款,提示得放在这里而不是只放支付页 */}
                  {couponEnabled ? (
                    <CouponSelectCard
                      coupon={{
                        applied: appliedCoupon,
                        hasUsable: hasUsableCoupon,
                        loading: couponLoading,
                        onOpen: () => setCouponOpen(true),
                      }}
                      onComingSoon={comingSoon}
                    />
                  ) : null}
                  <WalletCard
                    balance={walletBalance}
                    insufficient={walletEmpty}
                    note={walletNote}
                    onInfo={comingSoon}
                    toggle={{ on: walletOn, onChange: setWalletOn }}
                  />
                  {walletPod}
                  </View>
                ) : null
              }
            />
          </View>
        );
      case 'trip':
        return (
          <View style={styles.tripGroup}>
            {stays.map((stay, i) => {
              const parts = summaryFor(stay);
              return (
                <StaySummaryCard
                  key={stay.key}
                  stayLabel={t('hotels.booking.trip.stay', { index: i + 1 })}
                  onEdit={() => navigation.navigate('StayDetail', { index: i })}
                  hotelName={hotelNameOf(stay)}
                  dateLabel={parts.dateLabel}
                  roomLabel={parts.roomLabel}
                  viewDetailsLabel={t('hotels.booking.trip.viewDetails')}
                  onViewDetails={() => navigation.navigate('StayDetail', { index: i })}
                  totalLabel={t('hotels.booking.review.totalAmount')}
                  pointsLabel={parts.pointsLabel}
                  total={formatMoney(stay.total, currency)}
                />
              );
            })}

            <AddMoreStayCard
              title={t('hotels.booking.review.addMoreStay')}
              desc={t('hotels.booking.review.addMoreStayDesc')}
              action={t('hotels.booking.review.addHotel')}
              onPress={comingSoon}
            />

            <PriceBreakdownCard
              title={t('hotels.booking.review.priceBreakdown')}
              rows={stays.map((stay, i) => ({
                key: stay.key,
                label: t('hotels.booking.trip.hotelTotal', { index: i + 1 }),
                value: formatAmount(stay.roomPrice, currency),
              }))}
              totalLabel={t('hotels.booking.review.totalAmount')}
              pointsLabel={t('hotels.booking.review.earnPoints', {
                points: stays
                  .reduce((sum, stay) => sum + stay.points, 0)
                  .toLocaleString(i18n.language),
              })}
              total={formatMoney(tripTotal, currency)}
            />
          </View>
        );
      case 'payment': {
        const parts = summaryFor(current);
        /* 多酒店(Figma 1675:9158):首卡眉头「Multi Booking (N Stay)」,正文是第 1 段住宿,View Details 看各段 */
        const firstStay = multiHotel ? stayCardFor(hotelStays[0]) : null;
        return (
          <BookingStepPayment
            summary={
              <StaySummaryCard
                eyebrow={
                  multiHotel
                    ? t('hotels.booking.trip.multiBooking', { stays: hotelStays.length })
                    : multi
                      ? t('hotels.booking.trip.multiBooking', { stays: stays.length })
                      : null
                }
                hotelName={multiHotel ? hotelStays[0].hotelName : hotelNameOf(current)}
                dateLabel={firstStay ? firstStay.dateLabel : parts.dateLabel}
                roomLabel={firstStay ? firstStay.roomLabel : parts.roomLabel}
                viewDetailsLabel={t('hotels.booking.payment.viewDetails')}
                onViewDetails={() => navigation.navigate('StayDetail', { index: 0 })}
                totalLabel={t('hotels.booking.review.totalAmount')}
                /* 用了钱包:主色「Wallet applied」胶囊(3465:9461);否则多房间不显示、单房型显示积分 */
                pointsLabel={
                  walletApplied > 0
                    ? t('hotels.booking.payment.walletApplied')
                    : cartMode
                      ? ''
                      : parts.pointsLabel
                }
                pointsAccent={walletApplied > 0}
                /* 部分抵扣:合计上方列订单总额与钱包抵扣,合计是还需另付的部分 */
                walletLines={
                  walletApplied > 0 && remainingDue > 0
                    ? [
                        {
                          key: 'orderTotal',
                          label: t('hotels.booking.wallet.orderTotal'),
                          value: formatMoney(payableTotal, currency),
                        },
                        {
                          key: 'wallet',
                          label: t('hotels.booking.review.walletCredit'),
                          value: `- ${formatMoney(walletApplied, currency)}`,
                          accent: true,
                        },
                      ]
                    : null
                }
                totalTag={walletCovers && walletApplied > 0 ? t('hotels.booking.wallet.zeroOutOfPocket') : null}
                payWithin={
                  cartMode
                    ? {
                        label: t('hotels.booking.payment.payWithin'),
                        value: checkoutTime,
                        notice: !walletCovers ? t('hotels.booking.payment.roomNotice') : undefined,
                      }
                    : null
                }
                total={formatMoney(remainingDue, currency)}
                payByOtherLabel={t('hotels.booking.payment.payByOther')}
                shareLabel={t('hotels.booking.payment.share')}
                onShare={comingSoon}
              />
            }
            method={method}
            expanded={expanded}
            balance={walletBalance}
            insufficient={walletEmpty}
            /* 多房间新稿:钱包挪到第 2 步,第 3 步按组展示其他渠道(抵扣小卡仍显示,说明钱包已抵多少) */
            hideWallet={cartMode}
            walletToggle={cartMode ? undefined : { on: walletOn, onChange: setWalletOn }}
            walletNote={walletNote}
            walletPod={walletPod}
            walletCovers={walletCovers}
            payAtHotel={payAtHotelAvailable}
            hotelBalance={hotelBalance}
            /* KBZPay MMQR 由 `/app/order/pay/methods` 决定是否可选(失败时只有余额) */
            mmqrEnabled={mmqrEnabled}
            onSelect={selectMethod}
            onToggleExpand={(key) => setExpanded((prev) => (prev === key ? null : key))}
            onComingSoon={comingSoon}
            /* COUPONS 卡(516:2381)从占位改成真选券;演示/未登录/多住宿态不开放 */
            coupon={
              couponEnabled
                ? {
                    applied: appliedCoupon,
                    hasUsable: hasUsableCoupon,
                    loading: couponLoading,
                    onOpen: () => setCouponOpen(true),
                  }
                : undefined
            }
          />
        );
      }
      default:
        return (
          <BookingStepDates
            checkIn={current.checkIn}
            checkOut={current.checkOut}
            adults={current.adults}
            childCount={current.childCount}
            rooms={roomCount}
            addons={current.addons}
            request={request}
            onChangeDates={(checkIn, checkOut) => patchStay({ checkIn, checkOut })}
            onChangeAdults={(adults) => patchStay({ adults })}
            onChangeChildCount={(childCount) => patchStay({ childCount })}
            onToggleAddon={toggleAddon}
            onChangeRequest={setRequest}
            onOpenInsurance={() => navigation.navigate('Insurance')}
            addonOptions={current.demo ? null : addonOptions}
          />
        );
    }
  };

  /** 设计稿只有加购已选态那张(1675:7406)带返回栏,其余屏没有;这里第 1 步统一给它,方便退出向导 */
  /* 多房间第 1 步(details)按新稿 2659:12801 不带返回栏,退出走吸底栏的 Back(第 1 步即离开向导) */
  const showHeader = step === 'dates';
  /** 多住宿的支付页设计稿没有进度条 */
  const showProgress = !(multi && step === 'payment');
  /** Step 1 的吸底栏是「预计总价 + Continue」的变体 */
  const barVariant = step === 'dates' ? 'price' : 'buttons';

  return (
    <View style={styles.root}>
      <View style={[styles.statusBar, { height: insets.top }]} />

      {showHeader ? (
        <View style={styles.header}>
          <Pressable
            style={({ pressed }) => [styles.headerBack, pressed && bookingShared.pressed]}
            onPress={() => navigation.goBack()}
            hitSlop={8}
          >
            <HomeIcon name="arrowLeft" size={20} color={colors.primary} />
            <Text style={styles.headerTitle}>{t('hotels.booking.back')}</Text>
          </Pressable>
        </View>
      ) : null}

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.main,
          { paddingBottom: BOTTOM_BAR_HEIGHT + insets.bottom + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {showProgress ? (
          <BookingProgress
            step={index + 1}
            total={sequence.length}
            title={t(`hotels.booking.steps.${step}`)}
          />
        ) : null}
        {/* 商品详情到手前不渲染步骤内容,免得先闪一屏演示数据的房型与价格 */}
        {loadingGoods ? <LoadingView /> : renderStep()}
      </ScrollView>

      <BookingBottomBar
        variant={barVariant}
        primaryLabel={primaryLabel}
        /* 稿面 Continue(718:3354)与 Pay Now(718:3367)都带右箭头,只有 Check Out 没有 */
        primaryArrow={step !== 'trip'}
        /* 真实商品的价格拉到手之前先留空,别把演示金额顶上去 */
        priceLabel={loadingGoods ? '' : formatMoney(payableTotal, currency)}
        onPrimary={goNext}
        onBack={goBack}
      />

      {selectingGuest && (
        <Modal transparent visible={focused} animationType="fade" onRequestClose={() => setSelectingGuest(false)}>
          <View style={[styles.guestBackdrop, { paddingBottom: insets.bottom, paddingTop: insets.top }]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelectingGuest(false)} />
            <View style={styles.guestPanel}>
              <TravelerPicker
                confirmSelection
                onClose={() => setSelectingGuest(false)}
                onPick={(guest) => setForm(prev => ({
                  ...prev, firstName: guest.first_name, lastName: guest.last_name, noLastName: !guest.last_name,
                }))}
              />
            </View>
          </View>
        </Modal>
      )}

      <CouponPickerSheet
        visible={couponOpen}
        coupons={couponList}
        selectedId={couponId}
        bestId={bestCoupon?.couponId ?? 0}
        currency={currency}
        loading={couponLoading}
        onClose={() => setCouponOpen(false)}
        onSelect={(receiveId) => {
          setCouponTouched(true);
          setCouponId(receiveId);
        }}
      />

      {/* 金额确认:提交时后端计价与页面显示不一致(PRICE_CHANGED),未建单;确认后按新金额重提 */}
      <AlertDialog
        visible={priceChange !== null}
        tone="plain"
        title={t('hotels.booking.review.priceChangedTitle')}
        desc={
          priceChange
            ? t('hotels.booking.review.priceChangedMessage', {
                oldAmount: formatMoney(priceChange.expectedPayAmount, currency),
                newAmount: formatMoney(priceChange.payAmount, currency),
              })
            : null
        }
        primaryLabel={t('hotels.booking.review.priceChangedConfirm')}
        onPrimary={confirmPriceChange}
        secondaryLabel={t('common.cancel')}
        onSecondary={cancelPriceChange}
        onClose={cancelPriceChange}
      />

      <AlertDialog
        visible={payResult !== null}
        tone={payResult === 'error' ? 'error' : 'success'}
        title={
          payResult === 'error'
            ? t('hotels.booking.payment.failTitle')
            : t('hotels.booking.payment.successTitle')
        }
        desc={
          payResult === 'error'
            ? failReason || t('hotels.booking.payment.failReason')
            : null
        }
        primaryLabel={
          payResult === 'error'
            ? t('hotels.booking.payment.retry')
            : t('hotels.booking.payment.close')
        }
        onPrimary={() => {
          const wasError = payResult === 'error';
          setPayResult(null);
          if (wasError) {
            /**
             * 走到这个弹窗只剩**建单失败**(支付失败已经跳结果页了),
             * 此时库里没有任何单 —— 所以「Retry」就该真的重新建单,
             * 而不是像从前那样只把弹窗关掉、让用户自己再去点一次 Pay Now。
             * `goNext` 内部有 `submitting` 护栏,不会重复提交。
             */
            goNext();
            return;
          }
          goSuccess();
        }}
        secondaryLabel={payResult === 'error' ? t('hotels.booking.payment.cancel') : null}
        onSecondary={() => setPayResult(null)}
        onClose={() => setPayResult(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  guestBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.4)' },
  guestPanel: { maxHeight: '90%', backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  /** 核对页钱包位:到店付款提示 + 钱包卡上下排 */
  walletSlot: { gap: 12 },
  root: { flex: 1, backgroundColor: colors.pageBg },
  flex: { flex: 1 },
  statusBar: { backgroundColor: '#000000' },

  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: colors.surface,
    ...shadows.subtle,
  },
  headerBack: { flexDirection: 'row', alignItems: 'center', gap: 16, alignSelf: 'flex-start' },
  headerTitle: { fontFamily: fonts.outfitSemi, fontSize: 24, lineHeight: 30, color: colors.primary },

  main: { paddingHorizontal: PAGE_PADDING, paddingTop: 32, gap: 24 },
  reviewGroup: { gap: 24 },
  tripGroup: { gap: 24 },
  /* 稿面 1675:9406 两张 Stay 卡片间距 24 */
  stayList: { gap: 24 },
});

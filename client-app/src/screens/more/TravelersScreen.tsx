/**
 * 常用旅客(按 Figma M-Trip / More `1797:4324` Traveler 实现)
 *
 * 一张 1px `--secondary`、圆角 20、padding 25 的卡:
 *   标题行 「Select Guest (n/3)」Inter 700/16 `#0B1C30` + 右侧 12 的关闭叉
 *   旅客行 圆角 20、padding 17、1px `--secondary`、Effect/DS 投影;
 *          40 圆(`#DDE1FF` 底 + 16 小人)+ 姓名 Inter 700/16 + 右侧 24 编辑 / 24 勾选
 *   末尾   「Add New Guest」同款行(文字 `--text-2` 居中)+ 主色 Done 按钮(圆角 8、py8)
 *
 * **已接后端**:`user-service` 的 `/api/v1/app/user/traveler/list`(`TravelerController`);
 * 新增 / 编辑 / 删除都在 `AddGuest` 页完成,回到本页时自动重拉列表。
 * 该接口挂在 `UserAuthMiddleware` 下,未登录先引导登录。
 *
 * 设计稿的姓名行只有一行,这里补了一条副行(证件类型 + 脱敏证件号)与「默认」角标 ——
 * 同名旅客靠证件号才分得清,设计稿没画是因为它用的是假数据。
 *
 * 两种进入方式:
 *   **管理模式**(更多 → 账号 → Traveler):设计稿的「Select Guest (n/3)」多选态,目前没有消费方,
 *     选中只停在本页,Done 关闭页面。
 *   **选择模式**(Lite 订房第 2 步的 Select,带 `pick: true`):主要入住人只有一位,多选会误导,
 *     故隐藏勾选框、**点一行即选中并返回**,把姓名传回打开选择页的预订向导。
 *     只回传姓名 —— `user_traveler` 没有联系方式列,`/app/user/me` 的手机号与邮箱又是脱敏的,
 *     拿不到可直接提交的原值,电话/邮箱仍由用户自己填。
 */

import React from 'react';
import { CommonActions, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import MorePageLayout from '@/components/more/MorePageLayout';
import TravelerPicker from '@/components/more/TravelerPicker';
import type { RootStackParamList } from '@/navigation/types';
import type { TravelerItem } from '@/types/models';

export default function TravelersScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'Travelers'>>();
  /** 订房第 2 步进来的「选择主要入住人」模式 */
  const pick = route.params?.pick === true;
  /** 选择模式:把姓名合并回订房向导的路由参数,并返回原来的预订页 */
  const applyAsLeadGuest = (item: TravelerItem) => {
    const { routes, index } = navigation.getState();
    const booking = routes[index - 1];
    if (booking?.name !== 'HotelBooking' && booking?.name !== 'HotelBookingLite') return;
    const leadGuest = { firstName: item.first_name, lastName: item.last_name };
    navigation.dispatch({ ...CommonActions.setParams({ leadGuest }), source: booking.key });
    navigation.goBack();
  };

  return (
    <MorePageLayout title={t('more.travelers.title')} showVersion>
      <TravelerPicker onClose={() => navigation.goBack()} onPick={pick ? applyAsLeadGuest : undefined} />
    </MorePageLayout>
  );
}

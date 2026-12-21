import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { fetchTravelerList } from '@/api/user';
import HomeIcon from '@/components/home/HomeIcon';
import { LocalizedText as Text } from '@/components/common/LocalizedText';
import { moreShared } from '@/components/more/moreShared';
import { TRAVELER_ID_TYPE_I18N } from '@/config/global';
import { colors, shadows } from '@/config/theme';
import { fonts } from '@/config/typography';
import type { RootStackParamList } from '@/navigation/types';
import { useCommonStore } from '@/store/commonStore';
import { useUserStore } from '@/store/userStore';
import type { TravelerItem } from '@/types/models';

/** 设计稿一次最多选 3 位同行人 */
const MAX_GUESTS = 3;

interface Props {
  onClose: () => void;
  /** Lite 独立选择页点选即返回。标准订房面板先暂存一位，按完成才回填。 */
  onPick?: (traveler: TravelerItem) => void;
  confirmSelection?: boolean;
}

export default function TravelerPicker({ onClose, onPick, confirmSelection }: Props) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const isLogin = useUserStore((s) => s.isLogin);
  const showToast = useCommonStore((s) => s.showToast);

  const [list, setList] = useState<TravelerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<number[]>([]);

  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const choice = list.find(item => item.id === selected[0]);

  // 新增、编辑或删除后按最新列表确认，忽略上一次打开时尚未返回的请求。
  useFocusEffect(
    useCallback(() => {
      if (!isLogin) return;
      let active = true;
      setLoading(true);
      setFailed(false);
      fetchTravelerList()
        .then(rows => {
          if (!active) return;
          setList(rows);
          setSelected(ids => ids.filter(id => rows.some(item => item.id === id)));
        })
        .catch(() => { if (active) setFailed(true); })
        .finally(() => { if (active) setLoading(false); });
      return () => { active = false; };
    }, [isLogin, retry]),
  );

  const toggle = (id: number) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((k) => k !== id);
      if (prev.length >= MAX_GUESTS) {
        showToast(t('more.travelers.maxReached', { max: MAX_GUESTS }));
        return prev;
      }
      return [...prev, id];
    });
  };

  const openEditor = (traveler?: TravelerItem) => {
    if (!isLogin) {
      navigation.navigate('Login');
      return;
    }
    navigation.navigate('AddGuest', traveler ? { traveler } : undefined);
  };

  /** 姓名:后端分 first_name / last_name 两列,都为空时退回占位文案 */
  const fullName = (item: TravelerItem) =>
    [item.first_name, item.last_name].filter(Boolean).join(' ') || t('more.travelers.guest');

  const subtitle = (item: TravelerItem) => {
    const type = t(TRAVELER_ID_TYPE_I18N[item.id_type] ?? TRAVELER_ID_TYPE_I18N[2]);
    return item.id_no ? `${type} · ${item.id_no}` : type;
  };

  const renderBody = () => {
    if (!isLogin) {
      return (
        <Pressable
          style={({ pressed }) => [styles.row, styles.addRow, pressed && moreShared.pressed]}
          onPress={() => navigation.navigate('Login')}
        >
          <Text style={styles.addText}>{t('user.notLogin')}</Text>
        </Pressable>
      );
    }
    if (loading) {
      return (
        <View style={styles.stateBox}>
          <ActivityIndicator color={colors.primary} />
        </View>
      );
    }
    if (failed) {
      return (
        <Pressable style={styles.stateBox} onPress={() => setRetry(n => n + 1)}>
          <Text style={styles.addText}>{t('common.retry')}</Text>
        </Pressable>
      );
    }
    if (!list.length) {
      return (
        <View style={styles.stateBox}>
          <Text style={styles.emptyText}>{t('more.travelers.empty')}</Text>
        </View>
      );
    }
    return list.map((item) => {
      const checked = selected.includes(item.id);
      return (
        <Pressable
          key={item.id}
          style={({ pressed }) => [styles.row, confirmSelection && checked && styles.checked, pressed && moreShared.pressed]}
          accessibilityRole={confirmSelection ? 'radio' : 'button'}
          accessibilityState={{ checked }}
          onPress={() => {
            if (confirmSelection) setSelected([item.id]);
            else if (onPick) onPick(item);
            else toggle(item.id);
          }}
        >
          <View style={styles.rowLeft}>
            <View style={styles.avatar}>
              <HomeIcon name="personSmall" size={16} color="#204DDA" />
            </View>
            <View style={styles.nameBox}>
              <View style={styles.nameRow}>
                <Text style={styles.name} numberOfLines={1}>
                  {fullName(item)}
                </Text>
                {item.is_default === 1 ? (
                  <View style={styles.defaultBadge}>
                    <Text style={styles.defaultText}>{t('more.travelers.default')}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.sub} numberOfLines={1}>
                {subtitle(item)}
              </Text>
            </View>
          </View>
          <View style={styles.rowRight}>
            <Pressable onPress={(event) => { event.stopPropagation(); openEditor(item); }} hitSlop={6}>
              <HomeIcon name="personEdit" size={24} color={colors.textSoft} />
            </Pressable>
            {onPick && !confirmSelection ? null : (
              <HomeIcon
                name={checked ? (confirmSelection ? 'checkmarkCircle' : 'checkboxIndeterminate') : 'checkbox'}
                size={24}
                color={checked ? colors.primary : colors.body}
              />
            )}
          </View>
        </Pressable>
      );
    });
  };

  const disabled = !!confirmSelection && (!isLogin || loading || failed || !choice);
  return (
    <View style={[styles.card, confirmSelection && styles.sheet]}>
      <View style={styles.head}>
        <Text style={styles.headTitle}>
          {onPick && !confirmSelection
            ? t('more.travelers.pickTitle')
            : t('more.travelers.selectGuest', { selected: selected.length, max: confirmSelection ? 1 : MAX_GUESTS })}
        </Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.cancel')} hitSlop={10}>
          <HomeIcon name="close" size={12} color={colors.textSoft} />
        </Pressable>
      </View>

      {confirmSelection ? (
        <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
          {renderBody()}
        </ScrollView>
      ) : renderBody()}

      <Pressable
        style={({ pressed }) => [styles.row, styles.addRow, pressed && moreShared.pressed]}
        onPress={() => openEditor()}
      >
        <Text style={styles.addText}>{t('more.travelers.addGuest')}</Text>
      </Pressable>

      <Pressable
        disabled={disabled}
        style={({ pressed }) => [styles.doneBtn, (disabled || pressed) && moreShared.pressed]}
        onPress={() => {
          if (confirmSelection && choice) onPick?.(choice);
          onClose();
        }}
      >
        <Text style={styles.doneText}>{t('more.travelers.done')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  /* 设计稿这张卡的圆角是 20、padding 25,与其余页的 32/24 不同 */
  card: {
    gap: 24,
    padding: 25,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.softBlue,
    backgroundColor: colors.surface,
  },
  sheet: { borderWidth: 0, gap: 16, padding: 20, maxHeight: '100%' },
  list: { flexShrink: 1 },
  listContent: { gap: 12, padding: 1 },
  checked: { borderColor: colors.primary, backgroundColor: colors.tintBg },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  headTitle: {
    flexShrink: 1,
    fontFamily: fonts.interBold,
    fontSize: 16,
    lineHeight: 24,
    color: '#0B1C30',
  },

  stateBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 24 },
  emptyText: {
    fontFamily: fonts.inter,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    color: colors.textSoft,
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 17,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.softBlue,
    backgroundColor: colors.surface,
    ...shadows.subtle,
  },
  rowLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 16 },
  avatar: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
    /* 设计稿旅客头像底色,仅此一处 */
    backgroundColor: '#DDE1FF',
  },
  nameBox: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: {
    flexShrink: 1,
    fontFamily: fonts.interBold,
    fontSize: 16,
    lineHeight: 24,
    color: colors.heading,
  },
  defaultBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.tintBg,
  },
  defaultText: {
    fontFamily: fonts.interSemi,
    fontSize: 10,
    lineHeight: 14,
    color: colors.primary,
  },
  sub: { fontFamily: fonts.inter, fontSize: 12, lineHeight: 18, color: colors.textSoft },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },

  addRow: { justifyContent: 'center' },
  addText: { fontFamily: fonts.interBold, fontSize: 16, lineHeight: 24, color: colors.textSoft },

  doneBtn: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: colors.primary,
  },
  doneText: {
    fontFamily: fonts.interSemi,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.14,
    textAlign: 'center',
    color: colors.tintBg,
  },
});

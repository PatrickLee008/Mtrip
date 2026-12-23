/**
 * 新增 / 编辑常旅客(Figma M-Trip / `Add New Guest` 1675:5777)
 *
 * 页壳复用「更多」子页的 `MorePageLayout`,与设计稿的顶部栏一致。
 *
 * **已接后端**:`user-service` 的 `/api/v1/app/user/traveler/{add,update,delete}`
 * (`TravelerController`)。带 `id` 进来即编辑态,额外多一枚删除按钮。
 *
 * 编辑态的证件号:列表接口返回的是**脱敏值**,回填不了原文,故编辑时该栏留空即保持原值
 * (后端 `collect(true)` 已配合放宽为选填)。但**改了证件类型就必须重填**,否则旧号码挂在新类型下。
 *
 * 证件号按类型校验格式(`isTravelerIdNo`,与后端 `TravelerController::validIdNo` 同规则,QA CA_TC_092/093),
 * 占位符随类型给示例;提交前去掉空格,护照转大写。
 */

import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';

import { addTraveler, deleteTraveler, updateTraveler, type TravelerPayload } from '@/api/user';
import HomeIcon from '@/components/home/HomeIcon';
import MorePageLayout from '@/components/more/MorePageLayout';
import { FormInput, FormSelect } from '@/components/hotel/booking/FormField';
import NrcField, { EMPTY_NRC, nrcNumber } from '@/components/hotel/booking/NrcField';
import SelectSheet from '@/components/hotel/booking/SelectSheet';
import WheelPickerSheet from '@/components/hotel/booking/WheelPickerSheet';
import { bookingShared } from '@/components/hotel/booking/bookingShared';
import { formatMonthDayYear } from '@/components/hotel/booking/bookingFormat';
import { TRAVELER_ID_TYPES, TRAVELER_ID_TYPE_I18N } from '@/config/global';
import { colors } from '@/config/theme';
import { fonts } from '@/config/typography';
import type { RootStackParamList } from '@/navigation/types';
import { useCommonStore } from '@/store/commonStore';
import { useUserStore } from '@/store/userStore';
import { isTravelerIdNo } from '@/utils/validate';

/** 证件类型 → 占位符示例 / 格式错误提示的 i18n 键后缀 */
const ID_TYPE_KEY: Record<number, string> = { 1: 'Nrc', 2: 'Passport', 3: 'Other' };

function GuestCheck({ checked, label, onPress }: { checked: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} style={styles.checkRow} onPress={onPress}>
      <HomeIcon name={checked ? 'checkboxIndeterminate' : 'checkbox'} size={20} color={checked ? colors.primary : colors.softBlue} />
      <Text style={styles.checkLabel}>{label}</Text>
    </Pressable>
  );
}

export default function AddGuestScreen() {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'AddGuest'>>();
  const isLogin = useUserStore((s) => s.isLogin);
  const showToast = useCommonStore((s) => s.showToast);

  /** 带 id 即编辑态;其余字段由列表页带过来(列表接口已有全部可编辑字段,不再单独请求详情) */
  const editing = route.params?.traveler ?? null;
  const id = editing?.id ?? 0;

  // 兼容现有旅客接口：护照 given names 存在 first_name 内，保留中间名的全部单词。
  const [given = '', ...middle] = editing?.id_type === 2
    ? editing.first_name.trim().split(/\s+/) : [editing?.first_name ?? ''];
  const [firstName, setFirstName] = useState(given);
  const [middleName, setMiddleName] = useState(middle.join(' '));
  const [lastName, setLastName] = useState(editing?.last_name ?? '');
  const [noLastName, setNoLastName] = useState(Boolean(editing && !editing.last_name));
  const [gender, setGender] = useState(editing?.gender ?? '');
  const [birth, setBirth] = useState(editing?.birth_date ?? '');
  const [nationality, setNationality] = useState(editing?.nationality || (editing?.id_type === 2 ? 'Foreigner' : 'Myanmar'));
  const [idType, setIdType] = useState(editing?.id_type ?? 1);
  const [nrcName, setNrcName] = useState(editing?.nrc_name ?? '');
  const [country, setCountry] = useState(editing?.issue_country ?? '');
  const [sheet, setSheet] = useState<'gender' | 'nationality' | 'birth' | null>(null);
  const now = new Date();
  const year = now.getFullYear();
  const today = [year, String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const cutoff = String(year - 13) + today.slice(4);
  // 用生日计算年龄，不能存一个每年都会过期的标记。
  const [childPicker, setChildPicker] = useState(false);
  const under13 = birth > cutoff;
  const [nrc, setNrc] = useState(EMPTY_NRC);
  const [documentNo, setDocumentNo] = useState('');
  const idNo = idType === 1 ? nrcNumber(nrc) : documentNo;
  const [expireDate, setExpireDate] = useState<string | null>(editing?.id_expire_date ?? null);
  const [isDefault, setIsDefault] = useState((editing?.is_default ?? 0) === 1);

  const [typeOpen, setTypeOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  /** 新增必填;编辑时留空保持原值,但换了证件类型就得重填 */
  const idNoRequired = !id || idType !== editing?.id_type;

  const changeType = (next: number) => {
    if (next === idType) return;
    setIdType(next);
    setDocumentNo('');
    setNrc(EMPTY_NRC);
    if (idType === 2 && middleName.trim()) {
      setFirstName([firstName.trim(), middleName.trim()].filter(Boolean).join(' '));
      setMiddleName('');
    }
    setExpireDate(null);
    setNationality(next === 1 ? 'Myanmar' : 'Foreigner');
  };

  /* 这两个页面都要登录才有数据,未登录直接引导去登录 */
  useEffect(() => {
    if (!isLogin) {
      showToast(t('user.notLogin'));
      navigation.goBack();
    }
  }, [isLogin, navigation, showToast, t]);

  const save = async () => {
    if (!firstName.trim() || (!noLastName && !lastName.trim())) {
      showToast(t('more.travelers.nameRequired'));
      return;
    }
    const givenNames = [firstName.trim(), idType === 2 ? middleName.trim() : ''].filter(Boolean).join(' ');
    if (Array.from(givenNames).length > 50) {
      showToast(t('more.travelers.nameTooLong'));
      return;
    }
    if (!birth || birth > today) {
      showToast(t('more.travelers.dobRequired'));
      return;
    }
    if (idNoRequired && !idNo.trim()) {
      showToast(t('more.travelers.idNoRequired'));
      return;
    }
    if (idNo.trim() && !isTravelerIdNo(idType, idNo)) {
      showToast(t(`more.travelers.idNoInvalid${ID_TYPE_KEY[idType] ?? 'Other'}`));
      return;
    }
    if (idType === 2 && !expireDate) {
      showToast(t('more.travelers.expireDatePlaceholder'));
      return;
    }
    const payload: TravelerPayload = {
      firstName: givenNames,
      lastName: noLastName ? '' : lastName.trim(),
      noLastName: noLastName ? 1 : 0,
      gender,
      birthDate: birth,
      nrcName: idType === 1 ? nrcName.trim() : undefined,
      issueCountry: idType === 2 ? country.trim() : undefined,
      nationality: nationality.trim(),
      idType,
      idExpireDate: idType === 1 ? '' : expireDate ?? '',
      isDefault: isDefault ? 1 : 0,
    };
    /* 编辑时留空 = 保持原值,别把空串传上去覆盖掉 */
    if (idNo.trim()) {
      const compact = idNo.replace(/\s/g, '');
      payload.idNo = idType === 2 ? compact.toUpperCase() : compact;
    }

    setSaving(true);
    try {
      if (id) {
        await updateTraveler(id, payload);
      } else {
        await addTraveler(payload);
      }
      showToast(t('common.success'));
      navigation.goBack();
    } catch {
      /* request.ts 已统一 Toast 过错误信息,这里只解除 loading */
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!id) return;
    setSaving(true);
    try {
      await deleteTraveler(id);
      showToast(t('common.success'));
      navigation.goBack();
    } catch {
      /* 同上 */
    } finally {
      setSaving(false);
    }
  };

  return (
    <MorePageLayout
      title={id ? t('more.travelers.editTitle') : t('more.travelers.addGuest')}
      footer={
        <Pressable
          style={({ pressed }) => [
            bookingShared.primaryBtn,
            styles.saveBtn,
            (saving || !isLogin) && styles.disabled,
            pressed && bookingShared.pressed,
          ]}
          disabled={saving || !isLogin}
          onPress={() => void save()}
        >
          {saving ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={bookingShared.primaryBtnText}>{t('more.travelers.save')}</Text>
          )}
        </Pressable>
      }
    >
      <View style={[bookingShared.panel, styles.card]}>
        <FormSelect
          label={t('more.travelers.nationality')}
          value={nationality === 'Myanmar' ? t('more.travelers.myanmar') : nationality === 'Foreigner' ? t('more.travelers.foreigner') : nationality}
          placeholder={t('more.travelers.nationalityPlaceholder')}
          onPress={() => setSheet('nationality')}
        />
        <FormInput
          label={t('more.travelers.firstName')}
          required
          value={firstName}
          onChangeText={setFirstName}
          placeholder={t('hotels.booking.guests.firstNamePlaceholder')}
        />
        {idType === 2 && (
          <FormInput label={t('more.travelers.middleName')} value={middleName}
            onChangeText={setMiddleName} maxLength={50} placeholder={t('more.travelers.middleName')} />
        )}
        <FormInput
          label={t('more.travelers.lastName')}
          required={!noLastName}
          editable={!noLastName}
          value={noLastName ? '' : lastName}
          onChangeText={setLastName}
          placeholder={t('hotels.booking.guests.lastNamePlaceholder')}
        />
        <GuestCheck checked={noLastName} label={t('more.travelers.noLastName')} onPress={() => setNoLastName(!noLastName)} />
        <FormSelect
          label={t('user.profileSetup.gender')}
          placeholder={t('user.profileSetup.gender')}
          value={gender ? t('user.profileSetup.genders.' + gender) : null}
          onPress={() => setSheet('gender')}
        />
        <FormSelect
          required action
          label={t('user.profileSetup.dob')}
          placeholder={t('user.profileSetup.dob')}
          value={birth ? formatMonthDayYear(birth, i18n.language) : null}
          onPress={() => { setChildPicker(false); setSheet('birth'); }}
        />
        <GuestCheck
          checked={under13}
          label={t('more.travelers.under13')}
          onPress={() => {
            setChildPicker(!under13);
            setSheet('birth');
          }}
        />
      </View>

      <View style={[bookingShared.panel, styles.card]}>

        {idType === 1 ? (
          <FormInput label={t('more.travelers.nrcName')} value={nrcName} onChangeText={setNrcName} maxLength={100} />
        ) : idType === 2 ? (
          <FormInput label={t('more.travelers.issueCountry')} value={country} onChangeText={setCountry} maxLength={50} />
        ) : null}
        <FormSelect
          label={t('more.travelers.idType')}
          value={t(TRAVELER_ID_TYPE_I18N[idType] ?? TRAVELER_ID_TYPE_I18N[2])}
          placeholder={t('more.travelers.idType')}
          onPress={() => setTypeOpen(true)}
        />
        <View style={styles.field}>
          {idType === 1 ? (
            <NrcField value={nrc} onChange={setNrc} required={idNoRequired} />
          ) : (
            <FormInput
              label={t(idType === 2 ? 'more.travelers.passportNo' : 'more.travelers.idNo')}
              required={idNoRequired}
              value={documentNo}
              onChangeText={setDocumentNo}
              placeholder={idNoRequired
                ? t(`more.travelers.idNoPlaceholder${ID_TYPE_KEY[idType] ?? 'Other'}`)
                : t('more.travelers.idNoKeep')}
              autoCapitalize="characters"
            />
          )}
          {!idNoRequired ? (
            <View style={styles.hintRow}>
              <HomeIcon name="infoSmall" size={13.333} color={colors.label} />
              <Text style={styles.hint}>
                {t('more.travelers.idNoMasked', { masked: editing?.id_no ?? '' })}
              </Text>
            </View>
          ) : null}
        </View>
        {idType !== 1 && (
          <FormSelect
            required={idType === 2}
            label={t('more.travelers.expireDate')}
            action
            value={expireDate ? formatMonthDayYear(expireDate, i18n.language) : null}
            placeholder={t('more.travelers.expireDatePlaceholder')}
            onPress={() => setDateOpen(true)}
          />
        )}

        <Pressable
          style={({ pressed }) => [styles.checkRow, pressed && bookingShared.pressed]}
          onPress={() => setIsDefault((v) => !v)}
        >
          <HomeIcon
            name={isDefault ? 'checkboxIndeterminate' : 'checkbox'}
            size={20}
            color={isDefault ? colors.primary : colors.softBlue}
          />
          <Text style={styles.checkLabel}>{t('more.travelers.setDefault')}</Text>
        </Pressable>
      </View>

      {id ? (
        <Pressable
          style={({ pressed }) => [styles.deleteBtn, pressed && bookingShared.pressed]}
          disabled={saving}
          onPress={() => void remove()}
        >
          <Text style={styles.deleteText}>{t('more.travelers.delete')}</Text>
        </Pressable>
      ) : null}

      <SelectSheet
        visible={sheet === 'gender'}
        title={t('user.profileSetup.gender')}
        options={['male', 'female', 'other'].map((key) => ({ key, label: t('user.profileSetup.genders.' + key) }))}
        value={gender}
        onClose={() => setSheet(null)}
        onSelect={setGender}
      />
      <SelectSheet
        visible={sheet === 'nationality'}
        title={t('more.travelers.nationality')}
        options={[
          { key: 'Myanmar', label: t('more.travelers.myanmar') },
          { key: 'Foreigner', label: t('more.travelers.foreigner') },
        ]}
        value={nationality}
        onClose={() => setSheet(null)}
        onSelect={(key) => {
          changeType(key === 'Myanmar' ? 1 : 2);
          setNationality(key);
        }}
      />
      <WheelPickerSheet
        visible={sheet === 'birth'}
        title={t('user.profileSetup.dob')}
        confirmLabel={t('more.travelers.confirm')}
        minYear={childPicker ? year - 13 : 1900}
        maxYear={year}
        value={childPicker ? String(year - 12) + '-01-01' : birth || String(year - 18) + '-01-01'}
        onClose={() => setSheet(null)}
        onConfirm={(value) => {
          if (value > today || (childPicker && value <= cutoff)) showToast(t('more.travelers.dobRequired'));
          else setBirth(value);
        }}
      />
      <SelectSheet
        visible={typeOpen}
        title={t('more.travelers.idType')}
        options={TRAVELER_ID_TYPES.map((v) => ({
          key: String(v),
          label: t(TRAVELER_ID_TYPE_I18N[v]),
        }))}
        value={String(idType)}
        onClose={() => setTypeOpen(false)}
        onSelect={(key) => changeType(Number(key))}
      />
      <WheelPickerSheet
        visible={dateOpen}
        title={t('more.travelers.expireDate')}
        confirmLabel={t('more.travelers.confirm')}
        value={expireDate}
        onClose={() => setDateOpen(false)}
        onConfirm={setExpireDate}
      />
    </MorePageLayout>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16 },
  field: { gap: 6 },

  hintRow: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 4 },
  hint: {
    flex: 1,
    minWidth: 0,
    fontFamily: fonts.inter,
    fontSize: 12,
    lineHeight: 16,
    color: colors.label,
  },

  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkLabel: { fontFamily: fonts.inter, fontSize: 14, lineHeight: 24, color: colors.textSoft },

  saveBtn: { paddingVertical: 16 },
  disabled: { opacity: 0.5 },

  deleteBtn: { alignItems: 'center', justifyContent: 'center', paddingVertical: 12 },
  deleteText: {
    fontFamily: fonts.interSemi,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.14,
    color: colors.hot,
  },
});

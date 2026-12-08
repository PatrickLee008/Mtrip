import React from 'react';
import { Image, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { GoodsDetail } from '@/types/models';
import { resolveMediaUri } from '@/utils/media';
import { detailShared as styles } from './detailShared';
import { liteShared } from './lite/liteShared';

type Section = 'overview' | 'amenities' | 'nearby' | 'policies';

interface Props {
  detail: GoodsDetail;
  section: Section;
  lite?: boolean;
}

export default function PublishedHotelInfo({ detail, section, lite }: Props) {
  const { t } = useTranslation();
  const bodyStyle = lite ? liteShared.bodyLarge : styles.body;
  const amenities = detail.amenities ?? (detail.facilities ?? []).map(name => ({ name, description: '', highlighted: false }));
  const lines: Array<{ title?: string; body?: string; image?: string }> = [];
  const add = (title: string | undefined, ...values: Array<string | undefined>) => {
    const body = values.filter(Boolean).join('\n');
    if (body) lines.push({ title, body });
  };
  if (section === 'overview') {
    add(undefined, detail.goods_detail ?? undefined);
    add(t('hotels.detail.location.title'), detail.address);
    for (const item of amenities.filter(item => item.highlighted)) add(undefined, item.name, item.description);
  } else if (section === 'amenities') {
    for (const item of amenities) add(undefined, item.name, item.description);
  } else if (section === 'nearby') {
    for (const card of detail.nearbyAttractions ?? []) {
      const image = resolveMediaUri(card.image);
      if (image) lines.push({ image });
      for (const stop of card.stops ?? [card]) {
        add(undefined, stop.name, [stop.distance, stop.travelTime, stop.travelMode].filter(Boolean).join(' · '));
      }
    }
  } else {
    const policy = detail.hotelPolicies ?? {};
    const label = (key: string) => t('hotels.detail.policies.' + key);
    add(label('booking.cancellation.title'), policy.booking?.cancellation);
    if (!policy.booking?.cancellation) {
      for (const rule of detail.refundRules ?? []) {
        const room = detail.skus.find(sku => sku.id === rule.sku_id);
        const key = rule.rule_type === 3 ? 'nonRefundable' : rule.rule_type === 1 ? 'freeCancel' : 'tieredRefund';
        add(room?.room_name ?? label('booking.cancellation.title'), t('hotels.lite.policy.' + key), rule.remark);
      }
    }
    add(label('booking.prepayment.title'), policy.booking?.prepayment);
    add(label('taxes.title'), policy.booking?.taxesFees);
    add(label('checkIn.title'), policy.checkIn?.time || detail.open_time, policy.checkIn?.description);
    add(label('requiredDocs'), ...(policy.checkIn?.documents ?? []));
    add(label('checkOut.title'), policy.checkOut?.time || detail.close_time, policy.checkOut?.description);
    add(label('pet.title'), policy.pet?.description);
    for (const row of policy.children ?? []) {
      add(label('extraBeds.title'), row.name, row.description, [row.amount, row.currency, row.unit].filter(Boolean).join(' '));
    }
    for (const row of policy.rules ?? []) {
      add(label('rules.title'), row.name, row.description);
    }
  }
  return (
    <View style={lite ? liteShared.card : [styles.panel, { gap: 12 }]}>
      <Text style={styles.panelTitleDark}>{t('hotels.detail.tabs.' + section)}</Text>
      {lines.length === 0 && <Text style={bodyStyle}>{t('common.empty')}</Text>}
      {lines.map((line, index) => (
        <View key={index} style={{ gap: 4 }}>
          {line.image && <Image source={{ uri: line.image }} style={{ width: '100%', height: 150 }} resizeMode="cover" />}
          {line.title && <Text style={styles.sectionTitle}>{line.title}</Text>}
          {line.body && <Text style={bodyStyle}>{line.body}</Text>}
        </View>
      ))}
    </View>
  );
}

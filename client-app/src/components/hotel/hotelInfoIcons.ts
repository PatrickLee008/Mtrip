import type { TFunction } from 'i18next';
import type { HomeIconName } from '@/components/home/HomeIcon';
import type { GoodsDetail, GoodsSku, HotelAmenity } from '@/types/models';

const icons: Record<string, HomeIconName> = {
  wifiFilled: 'wifiFilled', airConditioning: 'airConditioning', outdoorPool: 'outdoorPool', bar: 'bar',
  wifi: 'wifiFilled', 'air-conditioning': 'airConditioning', housekeeping: 'housekeeping',
  pool: 'outdoorPool', spa: 'spa', gym: 'gym', restaurant: 'restaurant',
  lounge: 'bar', coffee: 'coffee', location: 'location', breakfast: 'breakfast',
  rooms: 'bed', sparkles: 'aiSparkle', parking: 'parking', airport: 'airplane',
  beach: 'beach', park: 'park', security: 'shieldLock', power: 'power',
  shopping: 'cart', landmark: 'building', temple: 'temple', 'no-smoking': 'noSmoking', quiet: 'quietHours',
  pets: 'paw', family: 'children', food: 'food', rules: 'propertyRules', fitness: 'gym',
};

// 旧版房间设施只存名称。优先显示商户选择的图标，再按常见设施名称匹配。
const names: [RegExp, HomeIconName][] = [
  [/wi[ -]?fi|internet|无线|网络/i, 'wifiFilled'],
  [/breakfast|早餐/i, 'breakfast'],
  [/pool|泳池/i, 'swimmingPool'],
  [/parking|停车/i, 'parking'],
  [/air[ -]?con|^a\/?c$|空调/i, 'airConditioning'],
  [/coffee machine|咖啡机/i, 'coffeeMachine'],
  [/coffee|咖啡/i, 'coffee'],
  [/mini[ -]?bar|迷你吧/i, 'miniBar'],
  [/balcony|阳台/i, 'balcony'],
  [/kitchenette|小厨房/i, 'kitchenette'],
  [/hair[ -]?dryer|吹风机/i, 'hairDryer'],
  [/curtains|窗帘/i, 'curtains'],
  [/climate/i, 'airConditioning'],
  [/restaurant|餐厅/i, 'restaurant'],
  [/gym|fitness|健身/i, 'gym'],
  [/housekeeping|清洁/i, 'housekeeping'],
  [/spa|水疗/i, 'spa'],
  [/tv|电视/i, 'smartTv'],
  [/bath|浴室/i, 'bathroom'],
  [/airport|机场/i, 'airplane'],
  [/temple|寺庙/i, 'temple'],
];

export function hotelInfoIcon(name: string, key?: string, fallback: HomeIconName = 'checkmarkCircle'): HomeIconName {
  if (key && Object.prototype.hasOwnProperty.call(icons, key)) return icons[key];
  return names.find(([pattern]) => pattern.test(name))?.[1] ?? fallback;
}

/** 酒店重点设施按商户顺序展示，忽略停用、空白和重名项。 */
export function hotelHighlights(amenities?: HotelAmenity[]) {
  const seen = new Set<string>();
  return (amenities ?? []).flatMap(item => {
    const label = item.name?.trim();
    if (!item.highlighted || item.enabled === false || !label) return [];
    const key = label.toLowerCase();
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ label, icon: hotelInfoIcon(label, item.icon) }];
  });
}

// 商户房型编辑器的标准设施代码。旧版自定义名称保留原文。
const roomIcons: Record<string, HomeIconName> = {
  wifi: 'wifiFilled',
  air_conditioning: 'airConditioning',
  tv: 'smartTv',
  mini_bar: 'miniBar',
  safe: 'lockSmall',
  balcony: 'balcony',
  bathtub: 'bathroom',
  kitchenette: 'kitchenette',
  pool_access: 'swimmingPool',
  coffee_machine: 'coffeeMachine',
  hair_dryer: 'hairDryer',
  blackout_curtains: 'curtains',
};

export function roomFacility(value: string, t: TFunction) {
  const code = value.trim();
  if (Object.prototype.hasOwnProperty.call(roomIcons, code)) {
    return { key: value, label: t('hotels.detail.rooms.amenities.' + code), icon: roomIcons[code] };
  }
  return { key: value, label: value, icon: hotelInfoIcon(value) };
}

export function groupAmenities<T extends HotelAmenity>(items: T[]) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    if (!item.name?.trim() || item.enabled === false) continue;
    const key = item.category === 'essential' || !item.category ? 'essentials' : item.category;
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  return groups;
}

function roomCategory(icon: HomeIconName) {
  if (['swimmingPool', 'outdoorPool', 'gym', 'spa'].includes(icon)) return 'recreation';
  if (['restaurant', 'coffee', 'coffeeMachine', 'miniBar', 'kitchenette', 'breakfast', 'bar'].includes(icon)) return 'dining';
  return 'essentials';
}

// 房型设施只有代码或名称。酒店公共设施保留商户分类，不能算作房内设施。
export function liteRoomAmenities(detail: GoodsDetail, sku: GoodsSku | undefined, t: TFunction): {
  hotelOnly: boolean;
  groups: Map<string, { name: string; icon: HomeIconName; description?: string }[]>;
} {
  const room = (sku?.facilities ?? []).filter(value => value.trim()).map(value => {
    const { label, icon } = roomFacility(value, t);
    return { name: label, icon, category: roomCategory(icon) };
  });
  if (room.length) return { hotelOnly: false, groups: groupAmenities(room) };

  const amenities: HotelAmenity[] = detail.amenities ?? (detail.facilities ?? []).map(name => ({ name }));
  const groups = groupAmenities(amenities.map(item => ({ ...item, icon: hotelInfoIcon(item.name, item.icon) })));
  return { hotelOnly: groups.size > 0, groups };
}

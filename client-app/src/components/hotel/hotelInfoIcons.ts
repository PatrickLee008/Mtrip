import type { HomeIconName } from '@/components/home/HomeIcon';

const icons: Record<string, HomeIconName> = {
  wifiFilled: 'wifiFilled', airConditioning: 'airConditioning', outdoorPool: 'outdoorPool', bar: 'bar',
  wifi: 'wifiFilled', 'air-conditioning': 'airConditioning', housekeeping: 'housekeeping',
  pool: 'outdoorPool', spa: 'spa', gym: 'gym', restaurant: 'restaurant',
  lounge: 'bar', coffee: 'coffee', location: 'location', breakfast: 'breakfast',
  rooms: 'bed', sparkles: 'aiSparkle', parking: 'parking', airport: 'airplane',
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
  [/coffee|咖啡/i, 'coffee'],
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

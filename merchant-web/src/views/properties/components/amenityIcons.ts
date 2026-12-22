import {
  BgColorsOutlined,
  ClearOutlined,
  CoffeeOutlined,
  CompassOutlined,
  CustomerServiceOutlined,
  EnvironmentOutlined,
  HeartOutlined,
  HomeOutlined,
  RocketOutlined,
  ShopOutlined,
  StarOutlined,
  TeamOutlined,
  WifiOutlined,
} from '@ant-design/icons-vue';

export const iconComponents = {
  wifi: WifiOutlined,
  'air-conditioning': ClearOutlined,
  housekeeping: HomeOutlined,
  pool: BgColorsOutlined,
  spa: HeartOutlined,
  gym: RocketOutlined,
  restaurant: ShopOutlined,
  lounge: CustomerServiceOutlined,
  coffee: CoffeeOutlined,
  location: EnvironmentOutlined,
  breakfast: StarOutlined,
  rooms: TeamOutlined,
  sparkles: CompassOutlined,
};

export function iconFor(key: string) {
  return iconComponents[key as keyof typeof iconComponents] || CompassOutlined;
}

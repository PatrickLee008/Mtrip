import {
  Accessibility, AirVent, Baby, Bath, BedDouble, Bike, BrushCleaning, Bus, CarFront, CigaretteOff,
  Clock, Coffee, ConciergeBell, CookingPot, CreditCard, Croissant, Dumbbell, Flower2, KeyRound,
  Languages, Leaf, Luggage, Map, Martini, PawPrint, Plane, ShieldCheck, ShowerHead, Sparkles,
  SquareParking, Tv, Utensils, WashingMachine, WavesLadder, Wifi, Wine,
} from '@lucide/vue';

// 图标键随酒店资料保存，已有键需要保持稳定。
export const iconComponents = {
  wifi: Wifi, 'air-conditioning': AirVent, housekeeping: BrushCleaning, pool: WavesLadder,
  spa: Flower2, gym: Dumbbell, restaurant: Utensils, lounge: Martini, coffee: Coffee,
  location: Map, breakfast: Croissant, rooms: BedDouble, sparkles: Sparkles,
  reception: ConciergeBell, luggage: Luggage, key: KeyRound, clock: Clock, car: CarFront,
  airport: Plane, shuttle: Bus, parking: SquareParking, bike: Bike, accessibility: Accessibility,
  family: Baby, pets: PawPrint, 'non-smoking': CigaretteOff, laundry: WashingMachine,
  shower: ShowerHead, bath: Bath, tv: Tv, wine: Wine, kitchen: CookingPot, garden: Leaf,
  security: ShieldCheck, payment: CreditCard, languages: Languages,
};

export function iconFor(key: string) {
  return Object.prototype.hasOwnProperty.call(iconComponents, key)
    ? iconComponents[key as keyof typeof iconComponents] : Sparkles;
}

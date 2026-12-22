export const IMAGE_LIMIT = 30;

export function cleanPhone(value: string): string {
  return value.replace(/[^\d+ ()-]/g, '').replace(/(?!^)\+/g, '');
}

export function cleanCoordinate(value: string): string {
  const [integer, ...fraction] = value.replace(/[^\d.+-]/g, '').replace(/(?!^)[+-]/g, '').split('.');
  return fraction.length ? integer + '.' + fraction.join('') : integer;
}

export function validCoordinate(value: string, max: number): boolean {
  return /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value) && Math.abs(Number(value)) <= max;
}

export function coordinates(lat: string, lng: string): [number, number] | undefined {
  if (validCoordinate(lat, 90) && validCoordinate(lng, 180)) return [Number(lat), Number(lng)];
}

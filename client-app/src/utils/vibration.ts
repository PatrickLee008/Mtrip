import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

export type VibrationStrength = 'light' | 'medium' | 'strong';

interface VibrationModule {
  capability(): 'adjustable' | 'fixed' | 'none';
  strength(): VibrationStrength;
  setStrength(strength: VibrationStrength): void;
  test(): void;
}

export const vibration = Platform.OS === 'android' ? requireOptionalNativeModule<VibrationModule>('MtripVibration') : null;

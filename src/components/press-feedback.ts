import { Platform, StyleSheet } from 'react-native';

/** Minimum touch target: 44pt on iOS, 48dp on Android. */
export const MIN_TOUCH = Platform.select({ ios: 44, android: 48, default: 44 });

/** Shared press rhythm for the Projects module. */
export const PRESSED_OPACITY = 0.68;
export const PRESSED_SCALE = 0.97;

export function withAlpha(hex: string, alpha: number) {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Android ripple config; returns undefined on iOS and web. */
export function ripple(color: string, alpha = 0.30, radius?: number) {
  if (Platform.OS !== 'android') return undefined;
  const config: { color: string; foreground: boolean; radius?: number } = { color: withAlpha(color, alpha), foreground: true };
  if (radius !== undefined) config.radius = radius;
  return config;
}

/** Vertical hitSlop for the compact glass button (~38dp visual) to reach the 44/48 touch minimum. */
export const compactHitSlop = Platform.OS === 'android' ? { top: 5, bottom: 5 } : { top: 3, bottom: 3 };

/** Vertical hitSlop for the regular glass button (~44dp visual) to reach Android 48dp. */
export const regularHitSlop = Platform.OS === 'android' ? { top: 2, bottom: 2 } : undefined;

/** Invisible touch area that keeps compact visuals unchanged. */
export const touchBox = StyleSheet.create({
  base: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
});

import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { palettes } from '@/theme/colors';

export function getCardMaterial(light: boolean, variant: 'auth' | 'tile') {
  const nativeGlass = !light && isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
  const tile = variant === 'tile';
  const style: ViewStyle = {
    borderCurve: 'continuous',
    overflow: 'hidden',
    backgroundColor: light
      ? tile ? `${palettes.light.surface}66` : palettes.light.surface
      : nativeGlass ? 'transparent' : tile ? 'rgba(22,18,23,0.40)' : 'rgba(22,18,23,0.32)',
    borderWidth: 1,
    borderColor: light
      ? (tile ? `${palettes.light.border}2B` : palettes.light.border)
      : (tile ? 'rgba(245,235,242,0.17)' : 'rgba(245,235,242,0.23)'),
    boxShadow: light
      ? (tile
        ? 'inset 0 1px 0 rgba(255,255,255,0.18), 0 3px 12px rgba(86,76,59,0.12)'
        : '0 12px 32px rgba(86,76,59,0.12)')
      : (tile
        ? 'inset 0 1px 0 rgba(255,255,255,0.18), 0 3px 12px rgba(0,0,0,0.12)'
        : 'inset 0 1px 0 rgba(255,255,255,0.18), 0 12px 32px rgba(0,0,0,0.22)'),
    ...(Platform.OS === 'web' && !light ? { backdropFilter: 'blur(20px) saturate(140%)' } : {}),
  };
  return { nativeGlass, style };
}

export function CardMaterialLayers({ light, nativeGlass, radius, variant = 'auth' }: {
  light: boolean;
  nativeGlass: boolean;
  radius: number;
  variant?: 'auth' | 'tile';
}) {
  if (light && variant !== 'tile') return null;
  return (
    <>
      {!light && nativeGlass && (
        <GlassView pointerEvents="none" accessible={false}
          glassEffectStyle="regular"
          tintColor={variant === 'tile' ? 'rgba(24,16,23,0.28)' : 'rgba(24,16,23,0.22)'}
          colorScheme="dark"
          style={[StyleSheet.absoluteFill, { borderRadius: radius }]} />
      )}
      <View pointerEvents="none" accessible={false} style={styles.highlight} />
    </>
  );
}

const styles = StyleSheet.create({
  highlight: {
    ...StyleSheet.absoluteFill,
    backgroundImage: 'linear-gradient(to bottom, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.025) 45%, rgba(255,255,255,0.01) 100%)',
  },
});

import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { compactHitSlop, MIN_TOUCH, regularHitSlop, ripple } from '@/components/press-feedback';
import { useAppearance } from '@/providers/appearance-provider';
import { dashboard } from '@/theme/colors';

const buttonRadius = dashboard.radius.badge;

const ivory = '#FAF8F5';

/**
 * Professional deep-burgundy button (shadcn/ui-style restrained primary):
 * solid burgundy fill, subtle champagne-pink diagonal hairline, minimal sheen,
 * no neon glow — neutral elevation only. Ivory label, clear pressed fill.
 */
const burgundy = {
  base: '#2C0714',
  label: ivory,
  sheen: 'rgba(255,255,255,0.04)',
  bottomLit: '#D2909A',
  rim: ['rgba(224,203,176,0.72)', 'rgba(176,133,126,0.66)', 'rgba(107,28,51,0.72)', 'rgba(150,110,112,0.66)', 'rgba(190,150,152,0.66)'] as const,
  rimLocations: [0, 0.3, 0.5, 0.78, 1] as const,
  rimTopHot: ['rgba(243,229,209,0)', 'rgba(243,229,209,0.04)', 'rgba(243,229,209,0.30)', 'rgba(243,229,209,0)'] as const,
  rimTopHotLocations: [0, 0.35, 0.64, 1] as const,
  rimBottomHot: ['rgba(216,143,148,0)', 'rgba(236,205,190,0.20)', 'rgba(216,143,148,0)'] as const,
  rimBottomHotLocations: [0, 0.5, 1] as const,
  fill: ['#3B0C1C', '#2C0714', '#330919', '#3F0C1E', '#4D1024'] as const,
  fillPressed: ['#2B0713', '#200510', '#260612', '#310817', '#3E0C1D'] as const,
  fillLocations: [0, 0.28, 0.6, 0.84, 1] as const,
  topBleed: ['rgba(240,205,190,0.05)', 'rgba(240,205,190,0)'] as const,
  sideFade: ['rgba(16,1,8,0.5)', 'rgba(16,1,8,0)', 'rgba(16,1,8,0)', 'rgba(16,1,8,0.45)'] as const,
  sideLocations: [0, 0.22, 0.78, 1] as const,
  bottomRim: ['rgba(216,143,148,0)', 'rgba(198,145,140,0.35)', 'rgba(236,210,198,0.42)', 'rgba(198,145,140,0.35)', 'rgba(216,143,148,0)'] as const,
  bottomRimLocations: [0, 0.25, 0.5, 0.75, 1] as const,
};

type IconName = ComponentProps<typeof SymbolView>['name'];

export function GildedButton({ label, onPress, icon, size = 'regular', loading = false, disabled = false, accessibilityLabel }: {
  label: string;
  onPress: () => void;
  icon?: IconName;
  size?: 'regular' | 'compact';
  loading?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const { appearance } = useAppearance();
  const compact = size === 'compact';
  const inactive = disabled || loading;
  const showBadge = Boolean(icon) && !loading;
  const shadowStyle = {
    boxShadow: appearance === 'light' ? '0 2px 5px rgba(90,68,44,0.16)' : '0 2px 6px rgba(0,0,0,0.35)',
    shadowOpacity: 0,
    elevation: 0,
  };

  return (
    <View style={[styles.touchArea, inactive && styles.disabled]}>
      <View style={[styles.shadowOuter, { backgroundColor: burgundy.base }, shadowStyle]}>
        <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
          accessibilityState={{ disabled: inactive, busy: loading }}
          disabled={inactive} onPress={onPress}
          android_ripple={ripple(burgundy.bottomLit, 0.34)}
          hitSlop={compact ? compactHitSlop : regularHitSlop}
          style={({ pressed }) => [styles.pressable, pressed && !inactive && styles.pressed]}>
          {({ pressed }) => (
            <LinearGradient colors={burgundy.rim} locations={burgundy.rimLocations}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.rimFrame}>
              <LinearGradient pointerEvents="none" colors={burgundy.rimTopHot} locations={burgundy.rimTopHotLocations}
                start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={styles.rimTopHot} />
              <LinearGradient pointerEvents="none" colors={burgundy.rimBottomHot} locations={burgundy.rimBottomHotLocations}
                start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={styles.rimBottomHot} />
              <View style={styles.fillArea}>
                <LinearGradient pointerEvents="none" colors={pressed || loading ? burgundy.fillPressed : burgundy.fill}
                  locations={burgundy.fillLocations} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />
                <LinearGradient pointerEvents="none" colors={burgundy.topBleed}
                  start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 0.12 }} style={StyleSheet.absoluteFill} />
                <LinearGradient pointerEvents="none" colors={burgundy.sideFade} locations={burgundy.sideLocations}
                  start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
                <LinearGradient pointerEvents="none" colors={[burgundy.sheen, 'rgba(255,255,255,0)']}
                  start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 0.5 }} style={StyleSheet.absoluteFill} />
                <LinearGradient pointerEvents="none" colors={burgundy.bottomRim} locations={burgundy.bottomRimLocations}
                  start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={styles.bottomRim} />
                <View style={[styles.content, compact ? styles.contentCompact : styles.contentRegular, {
                  paddingLeft: showBadge ? (compact ? 10 : 12) : (compact ? 12 : 16),
                  paddingRight: compact ? 14 : 18,
                }]}>
                  {loading
                    ? <ActivityIndicator color={burgundy.label} accessibilityLabel={label} />
                    : <>
                        {icon && (
                          <SymbolView name={icon} size={compact ? 14 : 16} tintColor={burgundy.label}
                            accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
                        )}
                        <Text numberOfLines={1} style={[styles.label, compact ? styles.compactLabel : styles.regularLabel,
                          showBadge && { marginLeft: compact ? 6 : 8 }, { color: burgundy.label }]}>
                          {label}
                        </Text>
                      </>}
                </View>
              </View>
            </LinearGradient>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  touchArea: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  pressable: { borderRadius: buttonRadius, borderCurve: 'continuous', overflow: 'hidden' },
  disabled: { opacity: 0.65 },
  pressed: { transform: [{ scale: 0.985 }] },
  shadowOuter: { borderRadius: buttonRadius, borderCurve: 'continuous', shadowRadius: 7, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  rimFrame: { borderRadius: buttonRadius, borderCurve: 'continuous', padding: 1.2, overflow: 'hidden' },
  rimTopHot: { position: 'absolute', top: 0, left: 0, right: 0, height: 2 },
  rimBottomHot: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 2 },
  fillArea: { borderRadius: buttonRadius - 1, borderCurve: 'continuous', overflow: 'hidden', justifyContent: 'center' },
  bottomRim: { position: 'absolute', left: 12, right: 12, bottom: 0, height: 1.5, borderRadius: 999, overflow: 'hidden' },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  contentCompact: { minHeight: 36 },
  contentRegular: { minHeight: 42 },
  label: { fontWeight: '600', letterSpacing: 0.2, flexShrink: 1 },
  regularLabel: { fontSize: 14 },
  compactLabel: { fontSize: 13 },
});

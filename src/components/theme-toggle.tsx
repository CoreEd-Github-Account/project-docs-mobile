import { useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useAppearance } from '@/providers/appearance-provider';
import { dashboard, homePalettes } from '@/theme/colors';

const { size, focusWidth } = dashboard;

export function ThemeToggle({ style }: { style?: StyleProp<ViewStyle> }) {
  const { appearance, toggleAppearance } = useAppearance();
  const [focused, setFocused] = useState(false);
  const light = appearance === 'light';
  const colors = homePalettes[appearance];

  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={light ? 'Switch to dark mode' : 'Switch to light mode'}
      onPress={toggleAppearance} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={[styles.button, style]}>
      {({ pressed }) => (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={[styles.circle, {
            backgroundColor: pressed ? colors.iconSurface : light ? colors.surface : 'rgba(245,235,242,0.07)',
            borderColor: colors.border,
          }]}>
          <SymbolView name={light
            ? { ios: 'moon', android: 'dark_mode', web: 'dark_mode' }
            : { ios: 'sun.max', android: 'sunny', web: 'sunny' }}
            size={18} tintColor={colors.accent} />
          {focused && <View pointerEvents="none" style={[styles.focus, { borderColor: colors.focus }]} />}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: size.target, minHeight: size.target, alignItems: 'center', justifyContent: 'center' },
  circle: { width: size.badge, height: size.badge, borderRadius: size.badge / 2,
    borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  focus: { ...StyleSheet.absoluteFill, borderRadius: size.badge / 2, borderWidth: focusWidth },
});

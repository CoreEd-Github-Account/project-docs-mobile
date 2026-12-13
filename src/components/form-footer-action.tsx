import { Pressable, StyleSheet, Text } from 'react-native';
import { dashboard, type LibraryColors } from '@/theme/colors';

const { spacing, radius } = dashboard;

export function FormFooterAction({ label, colors, onPress, disabled = false, labelColor }: {
  label: string;
  colors: LibraryColors;
  onPress: () => void;
  disabled?: boolean;
  labelColor?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, disabled && styles.disabled, pressed && !disabled && styles.pressed]}>
      <Text style={[styles.label, { color: labelColor ?? colors.accent, backgroundColor: colors.actionSurface }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, minWidth: 44, alignSelf: 'flex-start', alignItems: 'center', justifyContent: 'center' },
  label: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge,
    overflow: 'hidden', fontSize: 13, lineHeight: 18, fontWeight: '600' },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.7 },
});

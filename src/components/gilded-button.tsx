import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

const goldBorder = ['#9D7E50', '#D9BD85', '#8E7149'] as const;
const fillNormal = ['#6E8C3E', '#5C7832', '#3F5224'] as const;
const fillPressed = ['#587230', '#475E26', '#2F3D1B'] as const;
const ivory = '#FAF8F5';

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
  const compact = size === 'compact';
  const inactive = disabled || loading;

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive} onPress={onPress}
      style={[styles.button, compact ? styles.compact : styles.regular, inactive && styles.disabled]}>
      {({ pressed }) => (<>
        <LinearGradient pointerEvents="none" colors={goldBorder}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.borderFrame}>
          <LinearGradient colors={pressed || loading ? fillPressed : fillNormal}
            start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={styles.fill} />
        </LinearGradient>
        <View style={styles.content}>
          {loading
            ? <ActivityIndicator color={ivory} accessibilityLabel={label} />
            : <>
                {icon && <SymbolView name={icon} size={compact ? 16 : 18} tintColor={ivory} />}
                <Text numberOfLines={1} style={[styles.label, compact && styles.compactLabel]}>{label}</Text>
              </>}
        </View>
      </>)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', opacity: 0.90 },
  regular: { minHeight: 46, padding: 12, borderRadius: 12, borderCurve: 'continuous' },
  compact: { minHeight: 44, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12, borderCurve: 'continuous' },
  disabled: { opacity: 0.65 },
  borderFrame: { position: 'absolute', top: -1, right: -1, bottom: -1, left: -1, borderRadius: 12, padding: 1 },
  fill: { flex: 1, borderRadius: 11 },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  label: { color: ivory, fontSize: 15, fontWeight: '600' },
  compactLabel: { fontSize: 13 },
});

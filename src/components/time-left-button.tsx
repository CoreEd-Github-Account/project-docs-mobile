import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dashboard } from '@/theme/colors';

export function TimeLeftButton({ label, accessibilityLabel, tint, backgroundColor, onPress }: {
  label: string;
  accessibilityLabel: string;
  tint: string;
  backgroundColor: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <View style={[styles.badge, { backgroundColor }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SymbolView name={{ ios: 'stopwatch', android: 'timer', web: 'timer' }} size={13} tintColor={tint} />
        <Text style={[styles.label, { color: tint }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

const { spacing, radius } = dashboard;
const styles = StyleSheet.create({
  button: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.badge },
  label: { fontSize: 12, lineHeight: 18, fontWeight: '600' },
  pressed: { opacity: 0.75 },
});

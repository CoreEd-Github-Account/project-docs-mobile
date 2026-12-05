import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { dashboard, libraryPalettes } from '@/theme/colors';

type CategoryOption = { id: string | null; label: string; count?: number };

export function CategoryFilters({ appearance, options, selected, onSelect, countNoun = 'command' }: {
  appearance: keyof typeof libraryPalettes;
  options: CategoryOption[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  countNoun?: string;
}) {
  const colors = libraryPalettes[appearance];

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.row}>
      {options.map(({ id, label, count }) => {
        const active = selected === id;
        return (
          <Pressable key={id === null ? 'all' : `category:${id}`} accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={count === undefined ? label : `${label}, ${count} ${countNoun}${count === 1 ? '' : 's'}`}
            onPress={() => onSelect(id)} style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
            <View style={[styles.pill, active && { backgroundColor: colors.filterSelected }]}>
              <Text style={[styles.label, active && styles.selectedLabel, { color: active ? colors.filterText : colors.filterInactive }]}>
                {label}
                {count !== undefined && <Text style={[styles.count, { color: active ? colors.filterCount : colors.muted }]}>{` ${count}`}</Text>}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', gap: dashboard.spacing.xs },
  option: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  pill: { paddingHorizontal: 8, paddingVertical: 6, minHeight: 36, justifyContent: 'center', borderRadius: 18, overflow: 'hidden' },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  selectedLabel: { fontWeight: '600' },
  count: { fontSize: 11 },
  pressed: { opacity: 0.75 },
});

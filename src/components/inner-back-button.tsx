import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, View } from 'react-native';
import { dashboard, libraryPalettes } from '@/theme/colors';

export function InnerBackButton({ appearance, label, onPress }: {
  appearance: keyof typeof libraryPalettes;
  label: string;
  onPress: () => void;
}) {
  const colors = libraryPalettes[appearance];
  const olive = colors.accent;

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={styles.button}>
      {({ pressed }) => (
        <View style={[styles.surface, {
          borderColor: appearance === 'light' ? colors.border : `${olive}44`,
          backgroundColor: pressed ? colors.oliveBadge : appearance === 'light' ? colors.actionSurface : `${olive}14`,
        }]}>
          <SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }} tintColor={olive} size={17} />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignSelf: 'flex-start', width: 44, height: 44, alignItems: 'center', justifyContent: 'center',
  },
  surface: {
    width: 38, height: 38, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderRadius: dashboard.radius.badge,
  },
});

import { useState } from 'react';
import { Link, Redirect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemeToggle } from '@/components/theme-toggle';
import { useAppearance } from '@/providers/appearance-provider';
import { useAuth } from '@/providers/auth-provider';
import { brand, darkMaterial, palettes } from '@/theme/colors';

export default function Landing() {
  const { session } = useAuth();
  const { appearance } = useAppearance();
  const insets = useSafeAreaInsets();
  const [focused, setFocused] = useState(false);
  const light = appearance === 'light';
  const colors = palettes[appearance];
  const accent = light ? brand.deepBurgundy : brand.gold;

  if (session) return <Redirect href="/welcome" />;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="never"
      automaticallyAdjustContentInsets={false}
      contentContainerStyle={[styles.scrollContent, {
        paddingTop: insets.top + 72,
        paddingBottom: insets.bottom + 24,
        paddingLeft: insets.left + 24,
        paddingRight: insets.right + 24,
      }]}
    >
      <ThemeToggle style={{ position: 'absolute', top: insets.top + 8, right: insets.right + 16 }} />
      <View style={styles.content}>
        <View style={styles.wordmark}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <SymbolView
              name={{ ios: 'square.3.layers.3d', android: 'layers', web: 'layers' }}
              size={27}
              tintColor={accent}
            />
          </View>
          <Text style={[styles.brandName, { color: colors.text }]}>
            Template <Text style={{ color: light ? accent : darkMaterial.brushedGold }}>Studio</Text>
          </Text>
        </View>
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
            {'Better Organization.\nGreater Impact.'}
          </Text>
          <Text style={[styles.description, { color: colors.muted }]}>
            {'Simplify your work.\nElevate your productivity.'}
          </Text>
        </View>
        <Link href="/login" asChild>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Get Started"
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            style={styles.buttonLink}
          >
            {({ pressed }) => (
              <View style={[
                styles.button,
                light && styles.lightButton,
                pressed && styles.buttonPressed,
                light && pressed && styles.lightButtonPressed,
                focused && { borderColor: colors.accent },
              ]}>
                <Text style={styles.buttonText}>Get Started</Text>
              </View>
            )}
          </Pressable>
        </Link>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  content: { width: '100%', maxWidth: 380, gap: 32 },
  wordmark: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  brandName: { fontSize: 20, lineHeight: 27, fontWeight: '700', flexShrink: 1 },
  intro: { gap: 12 },
  title: { fontSize: 32, lineHeight: 38, letterSpacing: -0.8, fontWeight: '600', textAlign: 'center' },
  description: { fontSize: 16, lineHeight: 24, textAlign: 'center' },
  buttonLink: { marginHorizontal: 12 },
  button: {
    minHeight: 52, paddingVertical: 12, paddingHorizontal: 16,
    alignItems: 'center', justifyContent: 'center',
    borderRadius: 12, borderWidth: 1, borderColor: 'rgba(190,130,150,0.18)',
    backgroundColor: brand.burgundy,
    experimental_backgroundImage: 'linear-gradient(155deg, #681C36 0%, #4C1027 42%, #300917 100%)',
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)',
  },
  buttonPressed: {
    backgroundColor: brand.deepBurgundy,
    experimental_backgroundImage: 'linear-gradient(155deg, #501329 0%, #2D0815 100%)',
  },
  lightButton: {
    backgroundColor: '#710E28',
    borderColor: 'rgba(90,11,31,0.24)',
    experimental_backgroundImage: 'linear-gradient(165deg, #8C2037 0%, #710E28 55%, #500718 100%)',
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16), 0 5px 12px rgba(90,11,31,0.14)',
  },
  lightButtonPressed: {
    backgroundColor: '#500718',
    experimental_backgroundImage: 'linear-gradient(165deg, #76182D 0%, #500718 100%)',
  },
  buttonText: { color: brand.ivory, fontSize: 16, lineHeight: 22, fontWeight: '600', flexShrink: 1 },
});

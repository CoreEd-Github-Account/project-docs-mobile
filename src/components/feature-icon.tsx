import { Platform, StyleSheet, Text, View } from 'react-native';
import { dashboard, homePalettes } from '@/theme/colors';

// Original icon identities from project-docs-main/components/WorkspaceHeader.tsx.
export const features = [
  { name: 'Projects', icon: '\u{1F4C1}', description: 'Manage your projects.' },
  { name: 'Subscriptions', icon: '\u23F1\uFE0F', description: 'Track renewals.' },
  { name: 'Expenses', icon: '\u{1F9FE}', description: 'Manage spending.' },
  { name: 'Passwords', icon: '\u{1F511}', description: 'Store credentials.' },
  { name: 'Prompts', icon: '\u{1F4A1}', description: 'Reuse prompts.' },
  { name: 'Commands', icon: '>_', description: 'Save commands.' },
  { name: 'Snippets', icon: '\u{1F4CB}', description: 'Save code & notes.' },
] as const;
export type Feature = typeof features[number];

export function FeatureIcon({ icon, light }: { icon: Feature['icon']; light: boolean }) {
  const colors = homePalettes[light ? 'light' : 'dark'];
  const terminal = icon === '>_';
  return (
    <View accessible={false} style={{
      width: dashboard.size.moduleBadge, height: dashboard.size.moduleBadge, borderRadius: 10,
      backgroundColor: `${colors.iconSurface}88`,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: light ? `${colors.border}8C` : 'rgba(250,248,245,0.15)',
      overflow: 'hidden',
      alignItems: 'center', justifyContent: 'center',
    }}>
      <View pointerEvents="none" accessible={false} style={styles.highlight} />
      <Text accessible={false} allowFontScaling={false} style={[styles.iconDepth, {
        fontSize: terminal ? 23 : 26, lineHeight: 32, includeFontPadding: false,
        textShadowColor: light ? 'rgba(68,58,65,0.22)' : 'rgba(0,0,0,0.42)',
        ...(terminal ? {
          color: colors.terminal, fontWeight: '700',
          fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
        } : {}),
      }]}>{icon}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  iconDepth: {
    opacity: 0.9,
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  highlight: {
    ...StyleSheet.absoluteFill,
    backgroundImage: 'linear-gradient(to bottom, rgba(255,255,255,0.06), transparent 72%)',
  },
});



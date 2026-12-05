import { Platform, Text, View } from 'react-native';
import { dashboard, homePalettes } from '@/theme/colors';

// Original icon identities from project-docs-main/components/WorkspaceHeader.tsx.
export const features = [
  { name: 'Projects', icon: '\u{1F4C1}', description: 'Create and manage\nyour projects.' },
  { name: 'Subscriptions', icon: '\u23F1\uFE0F', description: 'Track renewals.' },
  { name: 'Expenses', icon: '\u{1F9FE}', description: 'Manage spending.' },
  { name: 'Passwords', icon: '\u{1F511}', description: 'Store credentials.' },
  { name: 'Prompts', icon: '\u{1F4A1}', description: 'Save and reuse prompts.' },
  { name: 'Commands', icon: '>_', description: 'Save useful commands.' },
  { name: 'Snippets', icon: '\u{1F4CB}', description: 'Save code and notes.' },
] as const;
export type Feature = typeof features[number];

export function FeatureIcon({ icon, light, olive }: { icon: Feature['icon']; light: boolean; olive: boolean }) {
  const colors = homePalettes[light ? 'light' : 'dark'];
  const terminal = icon === '>_';
  return (
    <View accessible={false} style={{
      width: dashboard.size.moduleBadge, height: dashboard.size.moduleBadge, borderRadius: 10,
      backgroundColor: terminal ? homePalettes.dark.iconSurface : olive ? colors.oliveBadge : colors.iconSurface,
      alignItems: 'center', justifyContent: 'center',
    }}>
      <Text accessible={false} allowFontScaling={false} style={{
        fontSize: terminal ? 21 : 24, lineHeight: 32, includeFontPadding: false,
        ...(terminal ? {
          color: colors.terminal, fontWeight: '700',
          fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
        } : {}),
      }}>{icon}</Text>
    </View>
  );
}



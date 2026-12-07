import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { dashboard, homePalettes } from '@/theme/colors';

export const features = [
  { name: 'Projects', icon: require('../../assets/home-icons/projects.png'), description: 'Manage your projects.' },
  { name: 'Subscriptions', icon: require('../../assets/home-icons/subscriptions.png'), description: 'Track renewals.' },
  { name: 'Expenses', icon: require('../../assets/home-icons/expenses.png'), description: 'Manage spending.' },
  { name: 'Passwords', icon: require('../../assets/home-icons/passwords.png'), description: 'Store credentials.' },
  { name: 'Prompts', icon: require('../../assets/home-icons/prompts.png'), description: 'Reuse prompts.' },
  { name: 'Commands', icon: require('../../assets/home-icons/commands.png'), description: 'Save commands.' },
  { name: 'Snippets', icon: require('../../assets/home-icons/snippets.png'), description: 'Save code & notes.' },
] as const;
export type Feature = typeof features[number];

export function FeatureIcon({ icon, light }: { icon: Feature['icon']; light: boolean }) {
  const colors = homePalettes[light ? 'light' : 'dark'];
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
      <Image source={icon} contentFit="contain" accessible={false} style={styles.icon} />
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 26, height: 26, opacity: 0.9 },
  highlight: {
    ...StyleSheet.absoluteFill,
    backgroundImage: 'linear-gradient(to bottom, rgba(255,255,255,0.06), transparent 72%)',
  },
});



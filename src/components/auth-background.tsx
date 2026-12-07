import { View } from 'react-native';
import { Image } from 'expo-image';
import { usePathname } from 'expo-router';
import type { PropsWithChildren } from 'react';
import { palettes } from '@/theme/colors';
import { useAppearance } from '@/providers/appearance-provider';

export function AuthBackground({ children }: PropsWithChildren) {
  const { appearance } = useAppearance();
  const pathname = usePathname();
  const light = appearance === 'light';
  const library = pathname === '/commands' || pathname === '/snippets' || pathname === '/prompts' ||
    pathname === '/passwords' || pathname === '/expenses' || pathname === '/subscriptions' || pathname === '/projects';
  const home = pathname === '/welcome';
  const auth = pathname === '/login' || pathname === '/signup';
  const wallpaperOpacity = auth ? 0.35
    : library ? (light ? 0.11 : 0.19)
    : home ? (light ? 0.15 : 0.43)
    : (light ? 0.18 : 0.3);
  return (
    <View style={{ flex: 1, backgroundColor: light ? palettes.light.background : '#000000' }}>
      <Image
        source={light
          ? require('../../assets/Elegant Burgundy and Olive Wave Ribbons.png')
          : require('../../assets/Luminous Burgundy Wave Ribbons.png')}
        contentFit="cover"
        accessible={false}
        pointerEvents="none"
        style={{ position: 'absolute', inset: 0, opacity: wallpaperOpacity }}
      />
      {children}
    </View>
  );
}

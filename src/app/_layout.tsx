import { Stack } from "expo-router";
import { AuthProvider } from '@/providers/auth-provider';
import { StatusBar } from 'expo-status-bar';
import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router/react-navigation';
import { AuthBackground } from '@/components/auth-background';
import { AppearanceProvider, useAppearance } from '@/providers/appearance-provider';

const navigationTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: 'transparent' },
};
const lightNavigationTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: 'transparent' },
};

export default function RootLayout() {
  return (
    <AppearanceProvider>
      <AppLayout />
    </AppearanceProvider>
  );
}

function AppLayout() {
  const { appearance } = useAppearance();
  const light = appearance === 'light';
  return (
    <AuthProvider>
      <ThemeProvider value={light ? lightNavigationTheme : navigationTheme}>
        <AuthBackground>
          <StatusBar style={light ? 'dark' : 'light'} />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}>
            <Stack.Screen name="index" options={{ animation: 'fade', animationDuration: 200 }} />
            <Stack.Screen name="login" options={{ animation: 'fade', animationDuration: 200 }} />
            <Stack.Screen name="signup" options={{ animation: 'fade', animationDuration: 200 }} />
          </Stack>
        </AuthBackground>
      </ThemeProvider>
    </AuthProvider>
  );
}

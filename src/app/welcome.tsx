import { useState } from 'react';
import { Redirect, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeatureCard } from '@/components/feature-card';
import { ThemeToggle } from '@/components/theme-toggle';
import { WorkspaceHero } from '@/components/workspace-hero';
import { features } from '@/components/feature-icon';
import { useAuth } from '@/providers/auth-provider';
import { useAppearance } from '@/providers/appearance-provider';
import { darkMaterial, dashboard, homePalettes, type HomeColors } from '@/theme/colors';

const { spacing, radius, size, typography, focusWidth, menuShadow, menuElevation } = dashboard;

export default function Welcome() {
  const { session, signOut } = useAuth();
  const { appearance } = useAppearance();
  const light = appearance === 'light';
  const colors = homePalettes[light ? 'light' : 'dark'];
  const styles = homeStyles[light ? 'light' : 'dark'];
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileFocused, setProfileFocused] = useState(false);
  const [signOutFocused, setSignOutFocused] = useState(false);
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const availableWidth = width - insets.left - insets.right;
  const compact = availableWidth < 380 || height - insets.top - insets.bottom < 620;
  const gutter = compact ? spacing.md : spacing.lg;
  const contentWidth = Math.min(Math.max(0, availableWidth - gutter * 2), 720);
  const centerWordmark = contentWidth >= 420 && fontScale <= 1.15;
  const gap = compact ? 10 : spacing.compact;
  const twoColumns = fontScale <= 1.35 && contentWidth >= 300 * Math.max(1, fontScale);
  const tileWidth = twoColumns ? Math.floor((contentWidth - gap) / 2) : contentWidth;
  const tileHeight = (compact ? size.compactTile : size.tile) + Math.ceil(Math.max(0, fontScale - 1) * 48);

  function closeMenu() {
    setMenuOpen(false);
    setSignOutFocused(false);
  }

  if (!session) return <Redirect href="/login" />;

  return (
    <View style={styles.screen}>
      <StatusBar style={light ? 'dark' : 'light'} />
      <ScrollView
        bounces={false}
        overScrollMode="never"
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        contentContainerStyle={{
          alignItems: 'center',
          paddingTop: insets.top + spacing.md,
          paddingBottom: insets.bottom + spacing.lg,
          paddingLeft: insets.left + gutter,
          paddingRight: insets.right + gutter,
        }}
      >
        <View style={{ width: contentWidth, gap: compact ? spacing.md : spacing.lg }}>
          <View style={styles.header}>
            {centerWordmark && <View style={styles.headerSpacer} />}
            <View style={[styles.wordmark, !centerWordmark && styles.leadingWordmark]}>
              <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <Image source={require('../../assets/auth-stacked-gem-tiles.png')}
                  style={{ width: 28, height: 28, opacity: 0.78 }} contentFit="contain" accessible={false} />
              </View>
              <View style={styles.wordmarkCopy}>
                <Text accessibilityRole="header" style={styles.title}>Template <Text style={styles.brandAccent}>Studio</Text></Text>
                <Text style={styles.wordmarkCaption}>PRODUCTIVITY WORKSPACE</Text>
              </View>
            </View>
            <View style={styles.headerActions}>
              <ThemeToggle />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Profile menu"
                accessibilityState={{ expanded: menuOpen }}
                onPress={() => setMenuOpen(true)}
                onFocus={() => setProfileFocused(true)}
                onBlur={() => setProfileFocused(false)}
                style={styles.profileButton}
              >
                {({ pressed }) => (
                  <View style={[styles.profileCircle, pressed && styles.controlPressed]} accessible={false}>
                    <View style={styles.profileHead} />
                    <View style={styles.profileShoulders} />
                    {profileFocused && <View pointerEvents="none" style={styles.profileFocus} />}
                  </View>
                )}
              </Pressable>
            </View>
          </View>
          <View style={styles.workspaceIntro}>
            <View style={styles.workspaceCopy}>
              <Text accessibilityRole="header" style={styles.workspaceTitle}>Your workspace</Text>
              <Text style={styles.subtitle}>Manage projects and keep your work organized.</Text>
            </View>
            <WorkspaceHero style={[styles.workspaceArt, (contentWidth < 275 || fontScale > 1.2) && styles.compactWorkspaceArt]} />
          </View>
          <View style={{ gap }}>
            <FeatureCard feature={features[0]} width={contentWidth} featured compact={compact} light={light}
              onPress={() => router.push('/projects')} />
            <View style={[styles.grid, { gap }]}>
              {features.slice(1).map(feature => (
                <FeatureCard
                  key={feature.name}
                  feature={feature}
                  width={tileWidth}
                  tileHeight={tileHeight}
                  compact={compact}
                  light={light}
                  onPress={feature.name === 'Subscriptions' ? () => router.push('/subscriptions') :
                    feature.name === 'Expenses' ? () => router.push('/expenses') :
                    feature.name === 'Passwords' ? () => router.push('/passwords') :
                    feature.name === 'Prompts' ? () => router.push('/prompts') :
                    feature.name === 'Commands' ? () => router.push('/commands') :
                    feature.name === 'Snippets' ? () => router.push('/snippets') : undefined}
                />
              ))}
            </View>
          </View>
        </View>
      </ScrollView>
      <Modal visible={menuOpen} transparent animationType="none" onRequestClose={closeMenu}>
        <View style={styles.modal}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close profile menu"
            onPress={closeMenu}
            style={StyleSheet.absoluteFill}
          />
          <View
            accessibilityViewIsModal
            onAccessibilityEscape={closeMenu}
            style={[styles.menu, {
              top: insets.top + spacing.md + size.target + spacing.sm,
              right: insets.right + Math.max(gutter, (availableWidth - contentWidth) / 2),
              width: Math.min(200, contentWidth),
            }]}
          >
            <Pressable
              accessibilityRole="button"
              onFocus={() => setSignOutFocused(true)}
              onBlur={() => setSignOutFocused(false)}
              onPress={() => {
                closeMenu();
                void signOut().catch(() => Alert.alert(
                  'Session storage issue',
                  'You are signed out, but the saved session could not be removed from this device.',
                ));
              }}
              style={({ pressed }) => [styles.menuItem, pressed && styles.controlPressed]}
            >
              <Text style={styles.menuText}>Sign out</Text>
              {signOutFocused && <View pointerEvents="none" style={styles.menuFocus} />}
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (colors: HomeColors, light: boolean) => StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  headerSpacer: { width: size.target * 2 + spacing.xs },
  wordmark: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  leadingWordmark: { justifyContent: 'flex-start' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  wordmarkCopy: { flexShrink: 1 },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  wordmarkCaption: { marginTop: 2, fontSize: 8, letterSpacing: 1.2, fontWeight: '600', color: colors.brandCaption },
  brandAccent: { color: light ? colors.brandAccent : darkMaterial.brushedGold },
  workspaceIntro: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  workspaceCopy: { flex: 1, minWidth: 0, gap: spacing.xs },
  workspaceArt: { width: '46%', maxWidth: 216, aspectRatio: 1.5 },
  compactWorkspaceArt: { width: '34%', maxWidth: 160 },
  workspaceTitle: { ...typography.hero, letterSpacing: -0.35, color: colors.text },
  subtitle: { ...typography.subtitle, fontSize: 13, lineHeight: 18, color: colors.muted },
  profileButton: {
    width: size.target, minHeight: size.target,
    alignItems: 'center', justifyContent: 'center',
  },
  profileCircle: {
    width: size.badge, height: size.badge,
    alignItems: 'center', justifyContent: 'center', gap: 2,
    backgroundColor: colors.menu, borderRadius: size.badge / 2,
    borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth,
  },
  profileHead: { width: 7, height: 7, borderWidth: 1.25, borderRadius: 4, borderColor: colors.accent },
  profileShoulders: {
    width: 14, height: 6, borderWidth: 1.25, borderColor: colors.accent,
    borderTopLeftRadius: 7, borderTopRightRadius: 7, borderBottomLeftRadius: 2, borderBottomRightRadius: 2,
  },
  profileFocus: {
    ...StyleSheet.absoluteFill,
    borderRadius: size.badge / 2, borderColor: colors.focus, borderWidth: focusWidth,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  modal: { flex: 1 },
  menu: {
    position: 'absolute', padding: spacing.xs,
    borderRadius: radius.menu, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: colors.menu, elevation: menuElevation, boxShadow: menuShadow,
  },
  menuItem: {
    minHeight: size.target, paddingVertical: spacing.sm, paddingHorizontal: spacing.compact,
    justifyContent: 'center', borderRadius: radius.badge,
  },
  menuText: { ...typography.menu, color: colors.text },
  menuFocus: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.badge, borderColor: colors.focus, borderWidth: focusWidth,
  },
  controlPressed: { backgroundColor: colors.iconSurface },
});
const homeStyles = { light: createStyles(homePalettes.light, true), dark: createStyles(homePalettes.dark, false) };

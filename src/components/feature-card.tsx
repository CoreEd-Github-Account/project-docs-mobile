import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { FeatureIcon, type Feature } from '@/components/feature-icon';
import { darkMaterial, dashboard, homePalettes, type HomeColors } from '@/theme/colors';

const { spacing, radius, size, typography, motion, focusWidth } = dashboard;

export function FeatureCard({ feature, width, featured = false, compact = false, light, onPress }: {
  feature: Feature;
  width: number;
  featured?: boolean;
  compact?: boolean;
  light: boolean;
  onPress?: () => void;
}) {
  const styles = cardStyles[light ? 'light' : 'dark'];
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  function setPressScale(pressed: boolean) {
    if (reducedMotion) return;
    scale.set(withTiming(pressed ? motion.pressedScale : 1, { duration: motion.duration }));
  }

  return (
    <Animated.View style={[{ width }, animatedStyle]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={feature.name}
        accessibilityHint={onPress ? `Opens your ${feature.name.toLowerCase()}.` : 'Preview only. This feature does not open yet.'}
        onPress={onPress}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => { setFocused(false); setPressScale(false); }}
        onPressIn={() => setPressScale(true)}
        onPressOut={() => setPressScale(false)}
        style={[
          styles.card,
          featured ? styles.projects : styles.tile,
          featured && !light && styles.darkProjectsGlow,
          compact && (featured ? styles.compactProjects : styles.compactTile),
          !featured && width >= 214 && styles.horizontalTile,
        ]}
      >
        {({ pressed }) => (
          <>
            {(pressed || hovered) && <View pointerEvents="none" style={styles.feedback} />}
            {focused && (
              <View pointerEvents="none" style={[styles.focus, featured && styles.projectsFocus]} />
            )}
            {featured ? (
              <View style={styles.projectCopy}>
                <Text style={[styles.projectTitle, light && styles.lightProjectTitle]}>{feature.name}</Text>
                <Text style={[styles.subtitle, styles.projectSubtitle]}>{feature.description}</Text>
              </View>
            ) : (
              <>
                <FeatureIcon icon={feature.icon} light={light} olive={['Expenses', 'Passwords', 'Prompts'].includes(feature.name)} />
                <View style={styles.tileCopy}>
                  <Text style={styles.tileTitle}>{feature.name}</Text>
                  <Text style={styles.tileDescription}>{feature.description}</Text>
                </View>
              </>
            )}
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

const createStyles = (colors: HomeColors) => StyleSheet.create({
  card: { flex: 1, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  projects: {
    minHeight: size.projects,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.compact,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.projects,
    borderColor: colors.featuredBorder,
    backgroundColor: colors.featured,
  },
  compactProjects: { minHeight: size.compactProjects },
  darkProjectsGlow: { boxShadow: `inset 0 0 8px ${darkMaterial.brushedGold}1A` },
  tile: {
    minHeight: size.tile,
    paddingHorizontal: spacing.compact,
    paddingVertical: spacing.sm,
    alignItems: 'flex-start',
    justifyContent: 'flex-start',
    gap: spacing.xs,
    borderRadius: radius.tile,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  compactTile: { minHeight: size.compactTile },
  horizontalTile: { flexDirection: 'row', justifyContent: 'flex-start', alignItems: 'center' },
  tileCopy: { flexShrink: 1, gap: spacing.xs },
  projectCopy: { flex: 1, minWidth: 0, gap: spacing.xs },
  projectTitle: { ...typography.projects, color: colors.cardText },
  lightProjectTitle: { color: colors.brandAccent },
  subtitle: { ...typography.subtitle, color: colors.muted },
  projectSubtitle: { fontWeight: '500' },
  tileTitle: { ...typography.tile, color: colors.cardText, alignSelf: 'stretch' },
  tileDescription: { fontSize: 13, lineHeight: 18, color: colors.muted },
  feedback: { ...StyleSheet.absoluteFill, backgroundColor: colors.feedback },
  focus: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.tile - StyleSheet.hairlineWidth,
    borderColor: colors.focus,
    borderWidth: focusWidth,
  },
  projectsFocus: { borderRadius: radius.projects - StyleSheet.hairlineWidth },
});
const cardStyles = { light: createStyles(homePalettes.light), dark: createStyles(homePalettes.dark) };

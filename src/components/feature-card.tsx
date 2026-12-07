import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { CardMaterialLayers, getCardMaterial } from '@/components/card-material';
import { FeatureIcon, type Feature } from '@/components/feature-icon';
import { darkMaterial, dashboard, homePalettes, type HomeColors } from '@/theme/colors';

const { spacing, radius, size, typography, motion, focusWidth } = dashboard;

export function FeatureCard({ feature, width, tileHeight = size.tile, featured = false, compact = false, light, onPress }: {
  feature: Feature;
  width: number;
  tileHeight?: number;
  featured?: boolean;
  compact?: boolean;
  light: boolean;
  onPress?: () => void;
}) {
  const styles = cardStyles[light ? 'light' : 'dark'];
  const material = getCardMaterial(light, 'tile');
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
          featured ? styles.projects : [styles.tile, { minHeight: tileHeight }],
          featured && compact && styles.compactProjects,
          !featured && width >= 214 && styles.horizontalTile,
          material.style,
        ]}
      >
        {({ pressed }) => (
          <>
            <CardMaterialLayers light={light} nativeGlass={material.nativeGlass}
              radius={featured ? radius.projects : radius.tile} variant="tile" />
            {featured && (
              <View pointerEvents="none" accessible={false} style={styles.projectsGoldLine} />
            )}
            {(pressed || hovered) && <View pointerEvents="none" style={styles.feedback} />}
            {focused && (
              <View pointerEvents="none" style={[styles.focus, featured && styles.projectsFocus]} />
            )}
            {featured ? (
              <>
                <FeatureIcon icon={feature.icon} light={light} />
                <View style={styles.projectCopy}>
                  <Text style={styles.projectTitle}>{feature.name}</Text>
                  <Text style={styles.projectSubtitle}>{feature.description}</Text>
                </View>
              </>
            ) : (
              <>
                <FeatureIcon icon={feature.icon} light={light} />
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

const createStyles = (colors: HomeColors, light: boolean) => StyleSheet.create({
  card: { flex: 1 },
  projects: {
    minHeight: size.projects,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.projects,
  },
  compactProjects: { minHeight: size.compactProjects },
  projectsGoldLine: {
    position: 'absolute', left: 1, top: '33%', bottom: '33%', width: 2,
    borderRadius: 2, backgroundColor: `${darkMaterial.brushedGold}BB`,
  },
  tile: {
    paddingHorizontal: spacing.compact,
    paddingVertical: spacing.sm,
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radius.tile,
  },
  horizontalTile: { flexDirection: 'row', justifyContent: 'flex-start', alignItems: 'center' },
  tileCopy: { flexShrink: 1, minWidth: 0, gap: 2 },
  projectCopy: { flex: 1, minWidth: 0, gap: spacing.xs },
  projectTitle: { ...typography.projects, color: light ? colors.brandAccent : colors.cardText },
  projectSubtitle: { ...typography.subtitle, color: colors.muted, fontWeight: '500' },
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
const cardStyles = { light: createStyles(homePalettes.light, true), dark: createStyles(homePalettes.dark, false) };

import { useCallback, useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  cancelAnimation, Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { useAppearance } from '@/providers/appearance-provider';

const assemblyArt = require('../../assets/startup/splash-assembly.png');
const readyArt = require('../../assets/startup/splash-ready.png');
const topEdge = require('../../assets/startup/splash-top.png');
const bottomEdge = require('../../assets/startup/splash-bottom.png');
// Positions use the reference canvas, with coordinates measured at each visible gold rim.
const tiles = [
  { source: require('../../assets/startup/olive.png'), x: 375, y: 368, width: 336, height: 237, start: 0 },
  { source: require('../../assets/startup/burgundy.png'), x: 375, y: 292, width: 336, height: 225, start: 800 },
  { source: require('../../assets/startup/ivory.png'), x: 376, y: 188, width: 335, height: 233, start: 1600 },
];
const artWidth = 1087;
const artHeight = 1447;
const settleDuration = 800;
const dissolveStart = tiles[tiles.length - 1].start + settleDuration;
const assemblyEnd = dissolveStart + 650;
let assemblyPlayed = false;

function Tile({ tile, scale, clock, onLoadEnd }: {
  tile: typeof tiles[number];
  scale: number;
  clock: SharedValue<number>;
  onLoadEnd: () => void;
}) {
  const motion = useAnimatedStyle(() => {
    const progress = Math.min(1, Math.max(0, (clock.value - tile.start) / settleDuration));
    return { opacity: progress * progress * (3 - 2 * progress) };
  });
  return (
    <Animated.View style={[{
      position: 'absolute', left: tile.x * scale, top: tile.y * scale,
      width: tile.width * scale, height: tile.height * scale,
    }, motion]}>
      <Image source={tile.source} style={StyleSheet.absoluteFill} contentFit="fill"
        accessible={false} onLoadEnd={onLoadEnd} />
    </Animated.View>
  );
}

export function StartupSplash({ onGetStarted, canContinue = true }: {
  onGetStarted: () => void;
  canContinue?: boolean;
}) {
  const { preferenceReady } = useAppearance();
  const reducedMotion = useReducedMotion();
  const [skipAssembly] = useState(() => assemblyPlayed || reducedMotion);
  const [completedAssets, setCompletedAssets] = useState(0);
  const [artVisible, setArtVisible] = useState(false);
  const [assembled, setAssembled] = useState(skipAssembly);
  const ready = assembled && preferenceReady && (completedAssets & 1) !== 0 && canContinue;
  const assetMask = skipAssembly ? 1 : 31;
  const assetsReady = (completedAssets & assetMask) === assetMask;
  const clock = useSharedValue(skipAssembly ? assemblyEnd : 0);
  const reveal = useSharedValue(0);
  const sweep = useSharedValue(0);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const scale = Math.max(0, Math.min(
    width / artWidth,
    (height - insets.top - insets.bottom) / artHeight,
  ));
  const stageWidth = artWidth * scale;
  const stageHeight = artHeight * scale;
  const stageTop = (height - stageHeight + insets.top - insets.bottom) / 2;
  const barWidth = 570 * scale;
  const actionTop = 1082 * scale + 18;

  function markAsset(bit: number) {
    setCompletedAssets(current => current | bit);
  }

  const finishAssembly = useCallback(() => {
    assemblyPlayed = true;
    setAssembled(true);
  }, []);

  useEffect(() => {
    if (skipAssembly || !assetsReady || !artVisible) return;
    clock.value = withTiming(assemblyEnd, { duration: assemblyEnd, easing: Easing.linear }, finished => {
      if (finished) scheduleOnRN(finishAssembly);
    });
    return () => cancelAnimation(clock);
  }, [artVisible, assetsReady, clock, finishAssembly, skipAssembly]);

  useEffect(() => {
    if (!ready) return;
    reveal.value = withTiming(1, { duration: reducedMotion ? 0 : 280, easing: Easing.inOut(Easing.quad) });
    return () => cancelAnimation(reveal);
  }, [ready, reducedMotion, reveal]);

  useEffect(() => {
    if (!artVisible || reducedMotion || ready) return;
    sweep.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.linear }), -1);
    return () => cancelAnimation(sweep);
  }, [artVisible, ready, reducedMotion, sweep]);

  const finalOpacity = useAnimatedStyle(() => {
    const progress = interpolate(clock.value, [dissolveStart, assemblyEnd], [0, 1], 'clamp');
    return { opacity: progress * progress * (3 - 2 * progress) };
  });
  const barOpacity = useAnimatedStyle(() => ({ opacity: 1 - reveal.value }));
  const buttonOpacity = useAnimatedStyle(() => ({ opacity: reveal.value }));
  const shimmer = useAnimatedStyle(() => ({
    transform: [{ translateX: reducedMotion ? barWidth * 0.34 : (sweep.value * 1.32 - 0.32) * barWidth }],
  }));

  return (
    <View style={styles.screen}>
      <Image source={topEdge} pointerEvents="none" accessible={false} contentFit="fill"
        style={[styles.backgroundEdge, { top: 0, height: Math.max(0, stageTop + 1) }]} />
      <Image source={bottomEdge} pointerEvents="none" accessible={false} contentFit="fill"
        style={[styles.backgroundEdge, { top: stageTop + stageHeight - 1, bottom: 0 }]} />
      <View style={{ position: 'absolute', top: stageTop, width: stageWidth, height: stageHeight }}>
        <View accessible accessibilityRole="image"
          accessibilityLabel="Template Studio. Productivity workspace. Better Organization. Greater Impact. Simplify your work. Elevate your Productivity."
          pointerEvents="none" style={StyleSheet.absoluteFill}>
          {!assembled && (
            <>
              <Image source={assemblyArt} style={StyleSheet.absoluteFill} contentFit="fill"
                accessible={false} onLoadEnd={() => markAsset(2)}
                onDisplay={() => setArtVisible(true)} onError={() => setArtVisible(true)} />
              {tiles.map((tile, index) => (
                <Tile key={tile.start} tile={tile} scale={scale} clock={clock}
                  onLoadEnd={() => markAsset(4 << index)} />
              ))}
            </>
          )}
          <Animated.View style={[StyleSheet.absoluteFill, finalOpacity]}>
            <Image source={readyArt} style={StyleSheet.absoluteFill} contentFit="fill"
              accessible={false} onLoadEnd={() => markAsset(1)}
              onDisplay={skipAssembly ? () => setArtVisible(true) : undefined}
              onError={skipAssembly ? () => setArtVisible(true) : undefined} />
          </Animated.View>
        </View>
        <View style={[styles.actionSlot, { top: actionTop }]}>
          <Animated.View pointerEvents="none" accessibilityRole="progressbar" accessibilityLabel="Loading Template Studio"
            accessibilityElementsHidden={ready || !artVisible}
            importantForAccessibility={ready || !artVisible ? 'no-hide-descendants' : 'yes'}
            style={[styles.bar, { width: barWidth }, barOpacity, !artVisible && styles.hidden]}>
            <Animated.View style={[{ width: barWidth * 0.32, height: '100%' }, shimmer]}>
              <LinearGradient colors={['#E9A33200', '#FFE7AE', '#E9A33200']}
                start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
            </Animated.View>
          </Animated.View>
          <Animated.View pointerEvents={ready ? 'auto' : 'none'} accessibilityElementsHidden={!ready}
            importantForAccessibility={ready ? 'auto' : 'no-hide-descendants'}
            style={[styles.buttonSlot, buttonOpacity]}>
            <Pressable onPress={onGetStarted} disabled={!ready} accessibilityRole="button"
              style={({ pressed }) => [styles.button, {
                transform: [{ scale: pressed ? 0.98 : 1 }], opacity: pressed ? 0.92 : 1,
              }]}>
              <Text style={styles.buttonText}>Get Started</Text>
            </Pressable>
          </Animated.View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#19040C' },
  backgroundEdge: { position: 'absolute', left: 0, right: 0 },
  hidden: { display: 'none' },
  actionSlot: { position: 'absolute', left: 0, right: 0, height: 48, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 8, borderWidth: 1, borderColor: '#FFE5A8', borderRadius: 8, overflow: 'hidden' },
  buttonSlot: { ...StyleSheet.absoluteFill, justifyContent: 'center', transform: [{ translateY: 6 }] },
  button: {
    width: '70%', maxWidth: 260, height: 48, alignSelf: 'center', borderRadius: 24,
    borderWidth: 1, borderColor: '#FFE5A8', backgroundColor: '#290610',
    alignItems: 'center', justifyContent: 'center',
  },
  buttonText: { color: '#FFE5A8', fontSize: 17, fontWeight: '700', letterSpacing: 0.3 },
});

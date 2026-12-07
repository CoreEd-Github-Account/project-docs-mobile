import { useCallback, useRef, useState, type ComponentProps } from 'react';
import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { AccessibilityInfo, AppState, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';

const original = require('../../assets/home-workspace-hero.png');
const artwork = {
  folderBack: require('../../assets/home-hero/folder-back-aligned.png'),
  documentFront: require('../../assets/home-hero/document-front.png'),
  documentRear: require('../../assets/home-hero/document-rear.png'),
  thirdSheet: require('../../assets/home-hero/document-third.png'),
  folderFront: require('../../assets/home-hero/folder-front-aligned.png'),
  calendar: require('../../assets/home-hero/calendar.png'),
  page: require('../../assets/home-hero/calendar-page.png'),
  reversePage: require('../../assets/home-hero/calendar-page-back.png'),
  graph: require('../../assets/home-hero/graph-face.png'),
  shortBar: require('../../assets/home-hero/graph-bar-short.png'),
  middleBar: require('../../assets/home-hero/graph-bar-middle.png'),
  tallBar: require('../../assets/home-hero/graph-bar-tall.png'),
  arrow: require('../../assets/home-hero/graph-arrow.png'),
  clock: require('../../assets/home-hero/clock-face.png'),
  hourHand: require('../../assets/home-hero/clock-hour-hand.png'),
  minuteHand: require('../../assets/home-hero/clock-minute-hand.png'),
  hub: require('../../assets/home-hero/clock-hub.png'),
};
const assetCount = Object.keys(artwork).length + 1;
const fade = 1750;
const motionEnd = fade + 15000;
const holdStart = motionEnd + fade;
const cycle = holdStart + 45000;

function smooth(from: number, to: number, value: number) {
  'worklet';
  const x = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return x * x * (3 - 2 * x);
}

function calendarTurn(time: number) {
  'worklet';
  const elapsed = time < 4250 ? time : time - 4250;
  const angle = -180 * smooth(0, 3550, elapsed);
  const opacity = smooth(0, 260, elapsed) * (1 - smooth(3100, 3550, elapsed));
  return { angle, opacity };
}

function graphBarScale(time: number, start: number, end: number) {
  'worklet';
  const lowered = smooth(0, 1100, time);
  return 1 - 0.72 * lowered * (1 - smooth(start, end, time));
}

function position(x: number, y: number, width: number, height: number): ViewStyle {
  function percent(value: number, total: number): DimensionValue {
    return `${value / total * 100}%`;
  }
  return { position: 'absolute', left: percent(x, 1536), top: percent(y, 1024),
    width: percent(width, 1536), height: percent(height, 1024) };
}

function Layer({ source, style, onLoad }: {
  source: number; style: ComponentProps<typeof Animated.View>['style']; onLoad: (source: number) => void;
}) {
  return (
    <Animated.View style={style}>
      <Image source={source} contentFit="contain" accessible={false}
        onLoad={() => onLoad(source)} style={styles.fill} />
    </Animated.View>
  );
}

export function WorkspaceHero({ style }: { style: StyleProp<ViewStyle> }) {
  const reducedMotion = useReducedMotion();
  const [systemReduced, setSystemReduced] = useState(reducedMotion);
  const [ready, setReady] = useState(false);
  const loaded = useRef(new Set<number>());
  const offset = useRef(0);
  const timeline = useSharedValue(0);
  const [width, setWidth] = useState(0);

  const markLoaded = useCallback((source: number) => {
    loaded.current.add(source);
    if (loaded.current.size === assetCount) setReady(true);
  }, []);

  useFocusEffect(useCallback(() => {
    let started: number | null = null;
    let subscribed = true;
    const syncReducedMotion = () => {
      void AccessibilityInfo.isReduceMotionEnabled().then(value => {
        if (subscribed) setSystemReduced(value);
      }).catch(() => {});
    };
    const finishSegment = (start: number) => {
      const move = withTiming(holdStart, { duration: holdStart - start, easing: Easing.linear });
      const hold = withDelay(45000, withTiming(cycle, { duration: 0 }));
      return withSequence(move, hold, withTiming(0, { duration: 0 }));
    };
    function stop() {
      if (started === null) return;
      offset.current = (offset.current + Date.now() - started) % cycle;
      started = null;
      cancelAnimation(timeline);
      timeline.set(offset.current >= holdStart ? holdStart : offset.current);
    }
    function start() {
      if (!ready || systemReduced || started !== null) return;
      const elapsed = offset.current;
      const loop = withRepeat(finishSegment(0), -1);
      timeline.set(elapsed >= holdStart ? holdStart : elapsed);
      const tail = elapsed >= holdStart
        ? withDelay(cycle - elapsed, withTiming(0, { duration: 0 }))
        : finishSegment(elapsed);
      timeline.set(withSequence(tail, loop));
      started = Date.now();
    }
    const app = AppState.addEventListener('change', state => {
      if (state === 'active') { syncReducedMotion(); start(); }
      else stop();
    });
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemReduced);
    syncReducedMotion();
    if (systemReduced) {
      offset.current = 0;
      timeline.set(0);
    } else if (AppState.currentState === 'active' || AppState.currentState === null) start();
    return () => { subscribed = false; app.remove(); motion.remove(); stop(); };
  }, [ready, systemReduced, timeline]));

  const rebuilt = useAnimatedStyle(() => {
    const time = timeline.get();
    return { opacity: smooth(0, fade, time) * (1 - smooth(motionEnd, holdStart, time)) };
  });
  const still = useAnimatedStyle(() => {
    const time = timeline.get();
    return { opacity: 1 - smooth(0, fade, time) * (1 - smooth(motionEnd, holdStart, time)) };
  });
  const documents = useAnimatedStyle(() => {
    const t = timeline.get() - fade;
    const lift = smooth(0, 2200, t) * (1 - smooth(3000, 5000, t));
    const opacity = 1 - 0.6 * smooth(750, 2200, t) + 0.6 * smooth(2200, 3000, t);
    return { opacity, transform: [{ translateY: -width * 0.055 * lift }] };
  });
  const pageFront = useAnimatedStyle(() => {
    const t = timeline.get() - fade - 5000;
    const { angle, opacity } = calendarTurn(t);
    return { opacity: opacity * (1 - smooth(85, 90, -angle)),
      transformOrigin: 'center top', transform: [{ perspective: 220 }, { rotateX: `${angle}deg` }] };
  });
  const pageBack = useAnimatedStyle(() => {
    const t = timeline.get() - fade - 5000;
    const { angle, opacity } = calendarTurn(t);
    return { opacity: opacity * smooth(90, 95, -angle),
      transformOrigin: 'center top', transform: [{ perspective: 220 }, { rotateX: `${angle}deg` }] };
  });
  const bars = useAnimatedStyle(() => {
    const time = timeline.get() - fade - 5000;
    return { transformOrigin: 'center bottom', transform: [{ scaleY: graphBarScale(time, 1100, 3000) }] };
  });
  const middleBar = useAnimatedStyle(() => {
    const time = timeline.get() - fade - 5000;
    return { transformOrigin: 'center bottom', transform: [{ scaleY: graphBarScale(time, 3000, 4950) }] };
  });
  const tallBar = useAnimatedStyle(() => {
    const time = timeline.get() - fade - 5000;
    return { transformOrigin: 'center bottom', transform: [{ scaleY: graphBarScale(time, 4950, 6950) }] };
  });
  const arrow = useAnimatedStyle(() => {
    const time = timeline.get() - fade - 5000;
    const offset = smooth(0, 1100, time) * (1 - smooth(5800, 8950, time));
    return { opacity: 1 - 0.24 * offset, transform: [{ translateY: width * 0.012 * offset }, { rotate: '-5deg' }] };
  });
  const hour = useAnimatedStyle(() => {
    const portion = Math.max(0, Math.min(1, (timeline.get() - fade) / 15000));
    return { transformOrigin: 'right bottom', transform: [{ rotate: `${360 * portion}deg` }] };
  });
  const minute = useAnimatedStyle(() => {
    const portion = Math.max(0, Math.min(1, (timeline.get() - fade) / 15000));
    return { transformOrigin: 'left bottom', transform: [{ rotate: `${4320 * portion}deg` }] };
  });

  return (
    <View accessible={false} pointerEvents="none" style={style}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {!systemReduced && (
        <Animated.View style={[styles.fill, rebuilt]}>
          <Layer source={artwork.graph} style={[position(1060, 293, 191, 188), styles.graphTilt]} onLoad={markLoaded} />
          <Layer source={artwork.shortBar} style={[position(1120, 404, 29, 44), bars]} onLoad={markLoaded} />
          <Layer source={artwork.middleBar} style={[position(1154, 389, 29, 59), middleBar]} onLoad={markLoaded} />
          <Layer source={artwork.tallBar} style={[position(1188, 367, 29, 81), tallBar]} onLoad={markLoaded} />
          <Layer source={artwork.arrow} style={[position(1097, 320, 124, 80), arrow]} onLoad={markLoaded} />
          <View style={[position(310, 277, 239, 275), styles.calendarTilt]}>
            <Layer source={artwork.calendar} style={styles.fill} onLoad={markLoaded} />
            <Layer source={artwork.page} style={[styles.calendarPage, pageFront]} onLoad={markLoaded} />
            <Layer source={artwork.reversePage} style={[styles.calendarPage, pageBack]} onLoad={markLoaded} />
          </View>
          <Layer source={artwork.folderBack} style={position(425, 391, 672, 426)} onLoad={markLoaded} />
          <Layer source={artwork.thirdSheet} style={position(920, 228, 147, 189)} onLoad={markLoaded} />
          <Layer source={artwork.documentRear} style={[position(516, 146, 548, 448), styles.documentTilt]} onLoad={markLoaded} />
          <Animated.View style={[styles.fill, documents]}>
            <Layer source={artwork.documentFront} style={[position(516, 146, 548, 448), styles.documentTilt]} onLoad={markLoaded} />
          </Animated.View>
          <Layer source={artwork.folderFront} style={position(445, 414, 684, 412)} onLoad={markLoaded} />
          <Layer source={artwork.clock} style={[position(1000, 525, 201, 205), styles.clockTilt]} onLoad={markLoaded} />
          <Layer source={artwork.hourHand} style={[position(1060, 587, 39, 41), hour]} onLoad={markLoaded} />
          <Layer source={artwork.minuteHand} style={[position(1093, 587, 63, 41), minute]} onLoad={markLoaded} />
          <Layer source={artwork.hub} style={position(1085, 612, 24, 25)} onLoad={markLoaded} />
        </Animated.View>
      )}
      <Layer source={original} style={[styles.fill, !systemReduced && still]} onLoad={markLoaded} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill },
  graphTilt: { transform: [{ rotate: '-3deg' }] },
  calendarTilt: { transform: [{ rotate: '-6deg' }] },
  calendarPage: { position: 'absolute', left: '9.2%', top: '32%', width: '87%', height: '64%' },
  documentTilt: { transform: [{ rotate: '-5deg' }] },
  clockTilt: { transform: [{ rotate: '7deg' }] },
});

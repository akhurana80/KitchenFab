import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontWeights, spacing } from '../../theme';

const PARTICLE_COUNT = 12;
const PARTICLE_COLORS = [
  colors.primary,
  colors.success,
  colors.accentIndigo,
  colors.accentPink,
  colors.goldSoft,
  colors.infoBright,
];
const BURST_RADIUS = 86;
const DISMISS_MS = 1600;

export type CelebrationProps = {
  visible: boolean;
  /** Fired after the auto-dismiss (~1.6s). Use to hide the component. */
  onDone?: () => void;
  /** Optional caption rendered under the check. */
  message?: string;
  /** Accent for the check circle + ring. Defaults to success green. */
  accent?: string;
};

/**
 * Built-in-Animated celebration burst: a check-circle springs in (0→1.1→1),
 * a ring expands outward and ~12 colored particles burst from the centre.
 * Auto-dismisses after ~1.6s via onDone.
 */
export function Celebration({ visible, onDone, message, accent = colors.success }: CelebrationProps) {
  const checkScale = useRef(new Animated.Value(0)).current;
  const ring = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const [run, setRun] = useState(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const particles = useMemo(
    () =>
      Array.from({ length: PARTICLE_COUNT }, (_, i) => {
        const angle = (i / PARTICLE_COUNT) * Math.PI * 2;
        const r = BURST_RADIUS * (i % 2 === 0 ? 1 : 0.72);
        return {
          dx: Math.cos(angle) * r,
          dy: Math.sin(angle) * r,
          color: PARTICLE_COLORS[i % PARTICLE_COLORS.length],
          size: i % 3 === 0 ? 9 : 6,
        };
      }),
    []
  );

  useEffect(() => {
    if (!visible) { setRun(false); return; }
    setRun(true);
    checkScale.setValue(0);
    ring.setValue(0);
    burst.setValue(0);

    Animated.parallel([
      Animated.sequence([
        Animated.spring(checkScale, { toValue: 1.1, tension: 160, friction: 7, useNativeDriver: true }),
        Animated.spring(checkScale, { toValue: 1, tension: 160, friction: 9, useNativeDriver: true }),
      ]),
      Animated.timing(ring, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(burst, { toValue: 1, duration: 850, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    ]).start();

    const t = setTimeout(() => {
      setRun(false);
      onDoneRef.current?.();
    }, DISMISS_MS);
    return () => clearTimeout(t);
  }, [visible, checkScale, ring, burst]);

  if (!visible || !run) return null;

  const ringScale = ring.interpolate({ inputRange: [0, 1], outputRange: [0.4, 2.6] });
  const ringOpacity = ring.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.7, 0] });
  const particleOpacity = burst.interpolate({ inputRange: [0, 0.1, 0.75, 1], outputRange: [0, 1, 1, 0] });

  return (
    <View pointerEvents="none" style={styles.root}>
      <View style={styles.stage}>
        {/* Expanding ring */}
        <Animated.View
          style={[
            styles.ring,
            { borderColor: accent, opacity: ringOpacity, transform: [{ scale: ringScale }] },
          ]}
        />

        {/* Particle burst */}
        {particles.map((p, i) => (
          <Animated.View
            key={i}
            style={[
              styles.particle,
              {
                width: p.size,
                height: p.size,
                borderRadius: p.size / 2,
                backgroundColor: p.color,
                opacity: particleOpacity,
                transform: [
                  { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [0, p.dx] }) },
                  { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [0, p.dy] }) },
                  { scale: burst.interpolate({ inputRange: [0, 1], outputRange: [1, 0.4] }) },
                ],
              },
            ]}
          />
        ))}

        {/* Check circle */}
        <Animated.View style={[styles.check, { backgroundColor: accent, transform: [{ scale: checkScale }] }]}>
          <Ionicons name="checkmark" size={40} color={colors.onDark} />
        </Animated.View>
      </View>

      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
    elevation: 999,
  },
  stage: {
    width: 120,
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 3,
  },
  particle: {
    position: 'absolute',
  },
  check: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  message: {
    marginTop: spacing.md,
    fontSize: 16,
    fontWeight: fontWeights.heavy,
    color: colors.text,
    textAlign: 'center',
    paddingHorizontal: spacing.xxl,
  },
});

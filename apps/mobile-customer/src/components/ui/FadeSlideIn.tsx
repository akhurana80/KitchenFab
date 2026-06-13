import React, { useEffect, useRef } from 'react';
import { Animated, StyleProp, ViewStyle } from 'react-native';

export interface FadeSlideInProps {
  children: React.ReactNode;
  /** Delay before the entrance starts (ms). Use index * 60 for stagger. */
  delay?: number;
  /** Entrance duration (ms). Defaults to 320. */
  duration?: number;
  /** Starting translateY offset. Defaults to 12. */
  fromY?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Entrance animation wrapper: opacity 0→1 + translateY fromY→0.
 * Stagger list items by passing `delay={index * 60}` (cap the index so
 * late items don't wait forever: `Math.min(index, 8) * 60`).
 */
export function FadeSlideIn({ children, delay = 0, duration = 320, fromY = 12, style }: FadeSlideInProps) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(fromY)).current;

  useEffect(() => {
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration,
        delay,
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        delay,
        speed: 18,
        bounciness: 5,
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

export default FadeSlideIn;

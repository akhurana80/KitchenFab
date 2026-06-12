import React, { useEffect, useRef } from "react";
import { Animated, StyleProp, ViewStyle } from "react-native";

type Props = {
  children: React.ReactNode;
  /** List index — used to stagger entrances. */
  index?: number;
  /** Per-item stagger delay in ms. Default 60. */
  stagger?: number;
  /** Max delay cap so long lists don't crawl. Default 420ms. */
  maxDelay?: number;
  /** Slide distance in px. Default 14. */
  distance?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
};

/** Fade + slide-up entrance, staggered by index. Wrap list rows for premium feel. */
export function FadeSlideIn({ children, index = 0, stagger = 60, maxDelay = 420, distance = 14, duration = 320, style }: Props) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(distance)).current;

  useEffect(() => {
    const delay = Math.min(index * stagger, maxDelay);
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration, delay, useNativeDriver: true }),
      Animated.spring(translateY, { toValue: 0, delay, useNativeDriver: true, speed: 16, bounciness: 5 }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

import React, { useRef } from "react";
import { Animated, GestureResponderEvent, Pressable, PressableProps, ViewStyle, StyleProp } from "react-native";
import { haptics } from "../../utils/haptics";

type HapticKind = "light" | "medium" | "selection" | "success" | "warning" | "error" | "none";

type Props = PressableProps & {
  /** Scale factor while pressed. Default 0.97. */
  scaleTo?: number;
  /** Haptic feedback fired on press-in. Default "none". */
  haptic?: HapticKind;
  /** Visual style — applied to the inner Animated.View (scales with press). */
  style?: StyleProp<ViewStyle>;
  /** Layout style for the outer Pressable (use for flex:1 / width in rows). */
  containerStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
};

/**
 * Pressable that springs down to `scaleTo` while pressed and springs back on
 * release, with an optional haptic tick. The standard touchable for the app.
 */
export function PressableScale({ scaleTo = 0.97, haptic = "none", style, containerStyle, onPressIn, onPressOut, children, ...rest }: Props) {
  const scale = useRef(new Animated.Value(1)).current;

  const handlePressIn = (e: GestureResponderEvent) => {
    if (haptic !== "none") haptics[haptic]();
    Animated.spring(scale, { toValue: scaleTo, useNativeDriver: true, speed: 50, bounciness: 0 }).start();
    onPressIn?.(e);
  };

  const handlePressOut = (e: GestureResponderEvent) => {
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 6 }).start();
    onPressOut?.(e);
  };

  return (
    <Pressable onPressIn={handlePressIn} onPressOut={handlePressOut} style={containerStyle} {...rest}>
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

import React, { useRef, useState } from 'react';
import { Animated, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { colors } from '../../theme';

export type FoodImageProps = {
  /** Photo URL — when missing (or load fails) the emoji/fallback tile renders instead. */
  uri?: string | null;
  /** Square size shortcut. Omit if the `style` prop provides dimensions. */
  size?: number;
  borderRadius?: number;
  /** Emoji used by the default fallback tile. */
  emoji?: string;
  emojiSize?: number;
  /** Custom fallback node (overrides emoji tile). */
  fallback?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Food photo with fade-in on load and graceful emoji-tile fallback when the
 * photo URL is missing or fails to load.
 */
export function FoodImage({
  uri,
  size,
  borderRadius = 0,
  emoji = '🍽️',
  emojiSize = 28,
  fallback,
  style,
}: FoodImageProps) {
  const [failed, setFailed] = useState(false);
  const opacity = useRef(new Animated.Value(0)).current;
  const showImage = !!uri && !failed;

  return (
    <View
      style={[
        styles.box,
        size != null && { width: size, height: size },
        { borderRadius },
        style,
      ]}
    >
      {showImage ? (
        <Animated.Image
          source={{ uri: uri as string }}
          style={[StyleSheet.absoluteFillObject, { opacity }]}
          resizeMode="cover"
          onLoad={() => {
            Animated.timing(opacity, { toValue: 1, duration: 240, useNativeDriver: true }).start();
          }}
          onError={() => setFailed(true)}
        />
      ) : (
        fallback ?? <Text style={{ fontSize: emojiSize }}>{emoji}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.surface,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

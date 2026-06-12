import React from 'react';
import { StyleProp, StyleSheet, View, ViewProps, ViewStyle } from 'react-native';
import { colors, radius, shadows, spacing } from '../../theme';

export interface CardProps extends ViewProps {
  /** Elevation level. Defaults to 'sm'. */
  elevation?: 'none' | 'sm' | 'md' | 'lg';
  /** Amber glow halo + tinted border for highlighted / selected cards. */
  glow?: boolean;
  /** Remove default inner padding. */
  noPadding?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Standard surface card: consistent radius, hairline border and
 * dark-tuned elevation. Pass `glow` for the amber accent treatment.
 */
export function Card({ elevation = 'sm', glow = false, noPadding = false, style, children, ...rest }: CardProps) {
  return (
    <View
      {...rest}
      style={[
        styles.base,
        shadows[elevation],
        noPadding ? null : styles.padding,
        glow ? styles.glow : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  padding: { padding: spacing.lg },
  glow: {
    borderColor: 'rgba(245,158,11,0.35)',
    ...shadows.glowSoft,
  },
});

export default Card;

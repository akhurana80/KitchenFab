import React from 'react';
import { StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { fontWeights, letterSpacing, radius, spacing } from '../../theme';

export interface BadgeProps {
  label: string;
  /** Accent color — text + border are this color, background is a faded tint. */
  color: string;
  /** Override the auto-derived faded background. */
  fadedColor?: string;
  /** Optional element (e.g. small icon / dot) before the label. */
  icon?: React.ReactNode;
  size?: 'sm' | 'md';
  uppercase?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

/** Derive a translucent tint from a hex accent color. */
function fade(color: string, alpha = 0.14): string {
  if (color.startsWith('#') && (color.length === 7 || color.length === 4)) {
    let hex = color.slice(1);
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return color;
}

/**
 * Status badge: accent-colored label on a faded tint with a subtle
 * matching border. Used for order statuses, tiers, labels.
 */
export function Badge({
  label,
  color,
  fadedColor,
  icon,
  size = 'md',
  uppercase = true,
  style,
  textStyle,
}: BadgeProps) {
  return (
    <View
      style={[
        styles.base,
        size === 'sm' ? styles.sm : styles.md,
        { backgroundColor: fadedColor ?? fade(color), borderColor: fade(color, 0.35) },
        style,
      ]}
    >
      {icon ? <View style={styles.icon}>{icon}</View> : null}
      <Text
        style={[
          styles.text,
          size === 'sm' ? styles.textSm : styles.textMd,
          { color },
          uppercase ? styles.uppercase : null,
          textStyle,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: radius.full,
    gap: spacing.xs,
  },
  sm: { paddingHorizontal: spacing.sm, paddingVertical: 3 },
  md: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 1 },
  text: { fontWeight: fontWeights.heavy },
  textSm: { fontSize: 10, letterSpacing: letterSpacing.wide },
  textMd: { fontSize: 11, letterSpacing: letterSpacing.wider },
  uppercase: { textTransform: 'uppercase' },
  icon: { alignItems: 'center', justifyContent: 'center' },
});

export default Badge;

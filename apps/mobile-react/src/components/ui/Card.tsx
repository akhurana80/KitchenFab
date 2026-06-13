import React from "react";
import { StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { colors, radius, shadows, alpha } from "../../theme";

type Props = {
  children?: React.ReactNode;
  /** Soft colored glow shadow around the card. */
  glow?: string;
  /** Left accent bar color (e.g. warning tint for action-needed cards). */
  accent?: string;
  /** Use the lighter elevated surface. Default true. */
  elevated?: boolean;
  /** Remove default padding. */
  unpadded?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Elevated dark surface with border, soft shadow and optional glow / accent bar. */
export function Card({ children, glow, accent, elevated = true, unpadded = false, style }: Props) {
  return (
    <View
      style={[
        styles.base,
        elevated ? styles.elevated : styles.flat,
        glow ? { ...shadows.glow(glow), borderColor: alpha(glow, "40") } : null,
        accent ? { borderLeftWidth: 3, borderLeftColor: accent } : null,
        unpadded ? null : styles.padded,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "visible",
  },
  elevated: { backgroundColor: colors.surface, ...shadows.md },
  flat: { backgroundColor: colors.inset },
  padded: { padding: 16 },
});

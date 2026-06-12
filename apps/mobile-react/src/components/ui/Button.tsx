import React from "react";
import { ActivityIndicator, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from "react-native";
import { colors, radius, shadows, alpha } from "../../theme";
import { PressableScale } from "./PressableScale";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "success";
type Size = "sm" | "md" | "lg";

type Props = {
  title: string;
  onPress?: () => void;
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  disabled?: boolean;
  /** Override the accent color (e.g. a role accent) for primary/ghost variants. */
  accent?: string;
  /** Optional leading element (icon). */
  icon?: React.ReactNode;
  /** Haptic fired on press-in. Defaults per variant. */
  haptic?: "light" | "medium" | "selection" | "success" | "warning" | "error" | "none";
  style?: StyleProp<ViewStyle>;
  /** Layout style for the outer Pressable (use for flex:1 in button rows). */
  containerStyle?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
};

const SIZES: Record<Size, { height: number; px: number; font: number }> = {
  sm: { height: 36, px: 14, font: 13 },
  md: { height: 46, px: 18, font: 15 },
  lg: { height: 54, px: 22, font: 16 },
};

export function Button({
  title,
  onPress,
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  accent,
  icon,
  haptic,
  style,
  containerStyle,
  textStyle,
}: Props) {
  const dim = SIZES[size];
  const base = accent ?? colors.brand;

  let container: ViewStyle = {};
  let label: TextStyle = {};
  switch (variant) {
    case "primary":
      container = { backgroundColor: base, ...shadows.glow(base) };
      label = { color: "#FFFFFF" };
      break;
    case "secondary":
      container = { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderLight };
      label = { color: colors.text };
      break;
    case "ghost":
      container = { backgroundColor: alpha(base, "14"), borderWidth: 1, borderColor: alpha(base, "40") };
      label = { color: base };
      break;
    case "danger":
      container = { backgroundColor: alpha(colors.danger, "16"), borderWidth: 1, borderColor: alpha(colors.danger, "50") };
      label = { color: colors.danger };
      break;
    case "success":
      container = { backgroundColor: colors.success, ...shadows.glow(colors.success) };
      label = { color: "#FFFFFF" };
      break;
  }

  const defaultHaptic = variant === "danger" ? "warning" : variant === "ghost" || variant === "secondary" ? "light" : "medium";
  const inactive = disabled || loading;
  const spinnerColor = (label.color as string) ?? colors.text;

  return (
    <PressableScale
      onPress={onPress}
      disabled={inactive}
      haptic={inactive ? "none" : haptic ?? defaultHaptic}
      scaleTo={0.97}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      containerStyle={containerStyle}
      style={[
        styles.base,
        { height: dim.height, paddingHorizontal: dim.px },
        container,
        inactive && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={spinnerColor} />
      ) : (
        <View style={styles.inner}>
          {icon}
          <Text style={[styles.label, { fontSize: dim.font }, label, textStyle]} numberOfLines={1}>
            {title}
          </Text>
        </View>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  inner: { flexDirection: "row", alignItems: "center", gap: 7 },
  label: { fontWeight: "700", letterSpacing: 0.2 },
  disabled: { opacity: 0.45, shadowOpacity: 0, elevation: 0 },
});

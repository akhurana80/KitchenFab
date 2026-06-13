import React from "react";
import { StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, alpha } from "../../theme";
import { Button } from "./Button";

type Props = {
  /** Ionicons name, e.g. "receipt-outline". */
  icon?: keyof typeof Ionicons.glyphMap;
  /** Fallback: render an emoji/string instead of an Ionicon. */
  emoji?: string;
  title: string;
  subtitle?: string;
  /** Tint for the icon circle. Default muted. */
  tint?: string;
  ctaLabel?: string;
  onCtaPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

/** Centered empty state: soft tinted icon circle + title + subtitle + optional CTA. */
export function EmptyState({ icon, emoji, title, subtitle, tint = colors.sub, ctaLabel, onCtaPress, style }: Props) {
  return (
    <View style={[styles.wrap, style]}>
      <View style={[styles.circle, { backgroundColor: alpha(tint, "14"), borderColor: alpha(tint, "26") }]}>
        {icon ? (
          <Ionicons name={icon} size={30} color={tint} />
        ) : (
          <Text style={styles.emoji}>{emoji ?? "🍽️"}</Text>
        )}
      </View>
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {ctaLabel && onCtaPress ? (
        <Button title={ctaLabel} onPress={onCtaPress} variant="ghost" accent={tint} size="sm" style={styles.cta} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", paddingVertical: 48, paddingHorizontal: 32 },
  circle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  emoji: { fontSize: 30 },
  title: { color: colors.text, fontSize: 16, fontWeight: "700", letterSpacing: -0.3, textAlign: "center" },
  subtitle: { color: colors.sub, fontSize: 13, textAlign: "center", marginTop: 6, lineHeight: 19 },
  cta: { marginTop: 18 },
});

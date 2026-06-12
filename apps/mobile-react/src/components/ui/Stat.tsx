import React from "react";
import { StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, shadows, alpha, type as t } from "../../theme";

type StatCardProps = {
  /** Big number / value. */
  value: string;
  label: string;
  /** Tint for the icon chip and trend. Default info blue. */
  tint?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  emoji?: string;
  /** Optional trend line, e.g. "+12% today". */
  trend?: string;
  trendUp?: boolean;
  /** Soft glow around the card in the tint color. */
  glow?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Dashboard / earnings stat: tinted icon chip, big tabular number, muted label. */
export function StatCard({ value, label, tint = colors.info, icon, emoji, trend, trendUp = true, glow = false, style }: StatCardProps) {
  return (
    <View style={[styles.card, glow && { ...shadows.glow(tint), borderColor: alpha(tint, "40") }, style]}>
      {(icon || emoji) && (
        <View style={[styles.iconChip, { backgroundColor: alpha(tint, "16"), borderColor: alpha(tint, "30") }]}>
          {icon ? <Ionicons name={icon} size={15} color={tint} /> : <Text style={styles.emoji}>{emoji}</Text>}
        </View>
      )}
      <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
      {trend ? (
        <Text style={[styles.trend, { color: trendUp ? colors.success : colors.danger }]} numberOfLines={1}>
          {trend}
        </Text>
      ) : null}
    </View>
  );
}

type StatRowProps = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** Lays out StatCards in an evenly-spaced row. */
export function StatRow({ children, style }: StatRowProps) {
  return (
    <View style={[styles.row, style]}>
      {React.Children.map(children, child => (child ? <View style={styles.cell}>{child}</View> : null))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 10 },
  cell: { flex: 1 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    ...shadows.sm,
  },
  iconChip: {
    width: 28,
    height: 28,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  emoji: { fontSize: 14 },
  value: { ...t.stat, fontSize: 22 },
  label: { ...t.label, marginTop: 4 },
  trend: { fontSize: 11, fontWeight: "700", marginTop: 6, letterSpacing: 0.2 },
});

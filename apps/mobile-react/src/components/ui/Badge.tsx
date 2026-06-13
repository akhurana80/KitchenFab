import React from "react";
import { StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { colors, radius, alpha } from "../../theme";
import { titleCase } from "../../utils";

/**
 * Single source of truth for how order/entity statuses render across ALL
 * roles. Every status chip in the app should come from this map so a
 * "preparing" order looks identical to restaurant, driver, customer & admin.
 */
export const STATUS_META: Record<string, { color: string; label?: string }> = {
  // Order lifecycle
  created: { color: colors.pending, label: "New" },
  pending: { color: colors.pending },
  accepted: { color: colors.info },
  preparing: { color: colors.preparing },
  ready: { color: colors.ready },
  picked_up: { color: colors.info, label: "Picked Up" },
  out_for_delivery: { color: colors.success, label: "Out for Delivery" },
  delivered: { color: colors.success },
  completed: { color: colors.success },
  cancelled: { color: colors.danger },
  rejected: { color: colors.danger },
  refunded: { color: colors.purple },
  // Dine-in
  table_confirmed: { color: colors.info, label: "Table Confirmed" },
  deposit_paid: { color: colors.purple, label: "Deposit Paid" },
  dine_in_arrived: { color: colors.success, label: "Arrived" },
  // Approval / account
  approved: { color: colors.success },
  active: { color: colors.success },
  online: { color: colors.success },
  offline: { color: colors.muted },
  suspended: { color: colors.danger },
  blocked: { color: colors.danger },
  inactive: { color: colors.muted },
  // Payouts / payments
  paid: { color: colors.success },
  failed: { color: colors.danger },
  processing: { color: colors.info },
};

export function statusMeta(status?: string | null): { color: string; label: string } {
  const key = (status ?? "").toLowerCase();
  const meta = STATUS_META[key];
  return {
    color: meta?.color ?? colors.muted,
    label: meta?.label ?? titleCase(key.replace(/_/g, " ")),
  };
}

type Size = "sm" | "md";

type Props = {
  /** Raw status string — resolved through STATUS_META. */
  status?: string;
  /** Explicit label (overrides status label). */
  label?: string;
  /** Explicit color (overrides status color). */
  color?: string;
  size?: Size;
  /** Show a small leading dot. */
  dot?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Tinted status chip: translucent bg + matching border + colored text. */
export function Badge({ status, label, color, size = "sm", dot = false, style }: Props) {
  const meta = statusMeta(status);
  const c = color ?? meta.color;
  const text = label ?? meta.label;
  const md = size === "md";

  return (
    <View
      style={[
        styles.base,
        md ? styles.md : styles.sm,
        { backgroundColor: alpha(c, "1A"), borderColor: alpha(c, "55") },
        style,
      ]}
    >
      {dot && <View style={[styles.dot, { backgroundColor: c }]} />}
      <Text style={[styles.text, md && styles.textMd, { color: c }]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: radius.sm,
    gap: 5,
  },
  sm: { paddingHorizontal: 8, paddingVertical: 3 },
  md: { paddingHorizontal: 10, paddingVertical: 5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  text: { fontSize: 11, fontWeight: "700", letterSpacing: 0.3 },
  textMd: { fontSize: 12 },
});

import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, radius } from "../../theme";
import { AdminReportsScreen } from "./ReportsScreen";
import { AdminChargesScreen } from "./ChargesScreen";

// Financials combines Reports and Charges into a single admin tab, mirroring
// KREW web's /admin/financials with its Reports | Charges sub-options.

const OPTIONS = [
  { id: "reports", label: "Reports" },
  { id: "charges", label: "Charges" },
] as const;

type OptionId = (typeof OPTIONS)[number]["id"];

export function AdminFinancialsScreen() {
  const insets = useSafeAreaInsets();
  const [active, setActive] = useState<OptionId>("reports");

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.segment}>
        {OPTIONS.map(o => {
          const isActive = o.id === active;
          return (
            <Pressable
              key={o.id}
              onPress={() => setActive(o.id)}
              style={[styles.segmentBtn, isActive && styles.segmentBtnActive]}
            >
              <Text style={[styles.segmentText, isActive && styles.segmentTextActive]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {active === "reports" ? <AdminReportsScreen embedded /> : <AdminChargesScreen embedded />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  segment: {
    flexDirection: "row", alignSelf: "flex-start", marginHorizontal: 16, marginBottom: 4,
    padding: 3, gap: 3, backgroundColor: colors.card, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border,
  },
  segmentBtn: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: radius.sm },
  segmentBtnActive: { backgroundColor: colors.purple },
  segmentText: { color: colors.sub, fontSize: 13, fontWeight: "700" },
  segmentTextActive: { color: "#FFFFFF" },
});

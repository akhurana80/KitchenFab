import React from "react";
import { StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";
import { colors, type as t } from "../../theme";

type Props = {
  children: React.ReactNode;
  /** Draw a hairline extending to the right of the label. */
  line?: boolean;
  /** Override label color (e.g. a status tint). */
  color?: string;
  style?: StyleProp<ViewStyle>;
};

/** Uppercase, letter-spaced, muted section heading. */
export function SectionLabel({ children, line = false, color, style }: Props) {
  return (
    <View style={[styles.row, style]}>
      <Text style={[t.label, color ? { color } : null]}>{children}</Text>
      {line && <View style={[styles.line, color ? { backgroundColor: color, opacity: 0.25 } : null]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  line: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.borderLight },
});

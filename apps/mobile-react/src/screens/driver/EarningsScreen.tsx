import React from "react";
import { StyleSheet, Text, View } from "react-native";

export function DriverEarningsScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Earnings & Wallet</Text>
      <Text style={styles.sub}>Wallet balance, payouts, and transactions — coming soon</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f", justifyContent: "center", alignItems: "center" },
  text: { color: "#fff", fontSize: 20, fontWeight: "bold" },
  sub: { color: "#666", fontSize: 14, marginTop: 8 },
});

import React from "react";
import { StyleSheet, Text, View } from "react-native";

export function DriverOrdersScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Available Orders</Text>
      <Text style={styles.sub}>Accept and manage deliveries — coming soon</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f", justifyContent: "center", alignItems: "center" },
  text: { color: "#fff", fontSize: 20, fontWeight: "bold" },
  sub: { color: "#666", fontSize: 14, marginTop: 8 },
});

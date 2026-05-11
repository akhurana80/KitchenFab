import React from "react";
import { StyleSheet, Text, View } from "react-native";

export function RestaurantMenuScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Menu Management</Text>
      <Text style={styles.sub}>Add, edit and manage menu items — coming soon</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f", justifyContent: "center", alignItems: "center" },
  text: { color: "#fff", fontSize: 20, fontWeight: "bold" },
  sub: { color: "#666", fontSize: 14, marginTop: 8 },
});

import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../../context/AuthContext";

export function RestaurantProfileScreen() {
  const { logout } = useAuth();
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Restaurant Profile</Text>
      <Text style={styles.sub}>Business details and settings — coming soon</Text>
      <Pressable style={styles.logoutBtn} onPress={logout}>
        <Text style={styles.logoutText}>Log out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f", justifyContent: "center", alignItems: "center" },
  text: { color: "#fff", fontSize: 20, fontWeight: "bold" },
  sub: { color: "#666", fontSize: 14, marginTop: 8 },
  logoutBtn: { marginTop: 32, backgroundColor: "#E23744", borderRadius: 8, paddingHorizontal: 24, paddingVertical: 12 },
  logoutText: { color: "#fff", fontWeight: "700", fontSize: 15 },
});

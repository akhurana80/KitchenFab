import React, { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Network from "expo-network";
import { colors, shadows } from "../theme";

export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  const translateY = useRef(new Animated.Value(-64)).current;

  useEffect(() => {
    let mounted = true;

    async function check() {
      const state = await Network.getNetworkStateAsync();
      if (mounted) setOffline(!state.isConnected);
    }

    check();

    const interval = setInterval(check, 5000);
    return () => { mounted = false; clearInterval(interval); };
  }, []);

  useEffect(() => {
    Animated.spring(translateY, {
      toValue: offline ? 0 : -64,
      useNativeDriver: true,
      speed: 20,
    }).start();
  }, [offline, translateY]);

  return (
    <Animated.View style={[styles.banner, { transform: [{ translateY }] }]} pointerEvents="none">
      <View style={styles.inner}>
        <Ionicons name="cloud-offline-outline" size={15} color="#fff" />
        <Text style={styles.text}>No internet connection</Text>
        <View style={styles.dot} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.danger,
    paddingTop: 10,
    paddingBottom: 10,
    paddingHorizontal: 16,
    alignItems: "center",
    zIndex: 9998,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.15)",
    ...shadows.md,
  },
  inner: { flexDirection: "row", alignItems: "center", gap: 7 },
  text: { color: "#fff", fontWeight: "700", fontSize: 13, letterSpacing: 0.2 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.8)" },
});

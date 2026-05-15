import React, { useEffect, useState } from "react";
import { Animated, StyleSheet, Text } from "react-native";
import * as Network from "expo-network";

export function OfflineBanner() {
  const [isOffline, setIsOffline] = useState(false);
  const slideAnim = React.useRef(new Animated.Value(-40)).current;

  useEffect(() => {
    let mounted = true;

    async function checkInitial() {
      const state = await Network.getNetworkStateAsync();
      if (mounted) setIsOffline(!state.isConnected || !state.isInternetReachable);
    }
    void checkInitial();

    const sub = Network.addNetworkStateListener(state => {
      if (mounted) setIsOffline(!state.isConnected || !state.isInternetReachable);
    });

    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    Animated.timing(slideAnim, {
      toValue: isOffline ? 0 : -40,
      duration: 250,
      useNativeDriver: true,
    }).start();
  }, [isOffline, slideAnim]);

  return (
    <Animated.View style={[styles.banner, { transform: [{ translateY: slideAnim }] }]}>
      <Text style={styles.text}>No internet connection</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 9999,
    backgroundColor: "#b91c1c",
    paddingTop: 48,
    paddingBottom: 10,
    alignItems: "center",
  },
  text: { color: "#fff", fontSize: 13, fontWeight: "600" },
});

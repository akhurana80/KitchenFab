import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, View, ViewStyle } from "react-native";

function usePulse() {
  const anim = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 0.75, duration: 750, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0.35, duration: 750, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);
  return anim;
}

function SkeletonBox({ style }: { style?: ViewStyle }) {
  const opacity = usePulse();
  return <Animated.View style={[styles.box, style, { opacity }]} />;
}

export function UserCardSkeleton() {
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={styles.info}>
          <SkeletonBox style={{ width: "60%", height: 14, marginBottom: 6 }} />
          <SkeletonBox style={{ width: "40%", height: 11 }} />
        </View>
        <SkeletonBox style={{ width: 52, height: 22, borderRadius: 6 }} />
      </View>
      <View style={styles.btnRow}>
        <SkeletonBox style={{ flex: 1, height: 32, borderRadius: 7 }} />
        <SkeletonBox style={{ flex: 1, height: 32, borderRadius: 7 }} />
      </View>
    </View>
  );
}

export function OrderCardSkeleton() {
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <SkeletonBox style={{ width: 120, height: 13 }} />
        <SkeletonBox style={{ width: 64, height: 22, borderRadius: 6 }} />
      </View>
      <View style={[styles.row, { marginTop: 6 }]}>
        <SkeletonBox style={{ flex: 1, height: 13, marginRight: 12 }} />
        <SkeletonBox style={{ width: 52, height: 13 }} />
      </View>
      <SkeletonBox style={{ width: 80, height: 11, marginTop: 6 }} />
    </View>
  );
}

export function RestaurantCardSkeleton() {
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <SkeletonBox style={{ flex: 1, height: 15, marginRight: 8 }} />
        <SkeletonBox style={{ width: 70, height: 22, borderRadius: 6 }} />
      </View>
      <SkeletonBox style={{ width: "55%", height: 12, marginTop: 6, marginBottom: 10 }} />
      <SkeletonBox style={{ width: 80, height: 20, borderRadius: 6 }} />
    </View>
  );
}

export function HomeCardSkeleton() {
  return (
    <View style={styles.card}>
      <View style={[styles.row, { marginBottom: 6 }]}>
        <SkeletonBox style={{ flex: 1, height: 15, marginRight: 8 }} />
        <SkeletonBox style={{ width: 36, height: 13 }} />
      </View>
      <SkeletonBox style={{ width: "50%", height: 12, marginBottom: 8 }} />
      <View style={styles.row}>
        <SkeletonBox style={{ width: 60, height: 20, borderRadius: 6 }} />
        <SkeletonBox style={{ width: 40, height: 13 }} />
        <SkeletonBox style={{ width: 40, height: 13 }} />
      </View>
    </View>
  );
}

export function CustomerOrderSkeleton() {
  return (
    <View style={styles.card}>
      <View style={[styles.row, { marginBottom: 6 }]}>
        <SkeletonBox style={{ width: 100, height: 14 }} />
        <SkeletonBox style={{ width: 64, height: 22, borderRadius: 6 }} />
      </View>
      <SkeletonBox style={{ width: "55%", height: 12, marginBottom: 8 }} />
      <View style={styles.row}>
        <SkeletonBox style={{ flex: 1, height: 12 }} />
        <SkeletonBox style={{ width: 52, height: 14 }} />
      </View>
    </View>
  );
}

export function DriverOrderSkeleton() {
  return (
    <View style={styles.card}>
      <View style={[styles.row, { marginBottom: 6 }]}>
        <SkeletonBox style={{ flex: 1, height: 15, marginRight: 8 }} />
        <SkeletonBox style={{ width: 52, height: 15 }} />
      </View>
      <SkeletonBox style={{ width: "65%", height: 12, marginBottom: 10 }} />
      <SkeletonBox style={{ height: 36, borderRadius: 8 }} />
    </View>
  );
}

export function DriverIncentiveSkeleton() {
  return (
    <View style={styles.card}>
      <View style={[styles.row, { marginBottom: 6 }]}>
        <SkeletonBox style={{ flex: 1, height: 14, marginRight: 8 }} />
        <SkeletonBox style={{ width: 48, height: 20, borderRadius: 6 }} />
      </View>
      <SkeletonBox style={{ width: "70%", height: 12 }} />
    </View>
  );
}

export function WalletCardSkeleton() {
  return (
    <View style={[styles.card, { alignItems: "center", padding: 20, marginBottom: 20 }]}>
      <SkeletonBox style={{ width: 100, height: 13, marginBottom: 10 }} />
      <SkeletonBox style={{ width: 160, height: 40, marginBottom: 18, borderRadius: 6 }} />
      <View style={[styles.row, { width: "100%", marginBottom: 16 }]}>
        <View style={{ flex: 1, alignItems: "center" }}>
          <SkeletonBox style={{ width: 70, height: 15, marginBottom: 4 }} />
          <SkeletonBox style={{ width: 50, height: 11 }} />
        </View>
        <View style={{ width: 1, backgroundColor: "#2a2a2a" }} />
        <View style={{ flex: 1, alignItems: "center" }}>
          <SkeletonBox style={{ width: 40, height: 15, marginBottom: 4 }} />
          <SkeletonBox style={{ width: 60, height: 11 }} />
        </View>
        <View style={{ width: 1, backgroundColor: "#2a2a2a" }} />
        <View style={{ flex: 1, alignItems: "center" }}>
          <SkeletonBox style={{ width: 60, height: 15, marginBottom: 4 }} />
          <SkeletonBox style={{ width: 50, height: 11 }} />
        </View>
      </View>
      <SkeletonBox style={{ width: "100%", height: 44, borderRadius: 8 }} />
    </View>
  );
}

export function TransactionSkeleton() {
  return (
    <View style={[styles.card, { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }]}>
      <View>
        <SkeletonBox style={{ width: 80, height: 14, marginBottom: 6 }} />
        <SkeletonBox style={{ width: 60, height: 11 }} />
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <SkeletonBox style={{ width: 70, height: 15, marginBottom: 6 }} />
        <SkeletonBox style={{ width: 44, height: 11 }} />
      </View>
    </View>
  );
}

export function RestaurantOrderSkeleton() {
  return (
    <View style={styles.card}>
      <View style={[styles.row, { marginBottom: 8 }]}>
        <SkeletonBox style={{ width: 90, height: 15 }} />
        <SkeletonBox style={{ width: 64, height: 22, borderRadius: 6 }} />
      </View>
      <SkeletonBox style={{ width: 80, height: 16, marginBottom: 14 }} />
      <View style={styles.btnRow}>
        <SkeletonBox style={{ flex: 1, height: 36, borderRadius: 8 }} />
        <SkeletonBox style={{ flex: 1, height: 36, borderRadius: 8 }} />
      </View>
    </View>
  );
}

export function MenuItemSkeleton() {
  return (
    <View style={styles.card}>
      <View style={[styles.row, { marginBottom: 6 }]}>
        <SkeletonBox style={{ flex: 1, height: 14, marginRight: 8 }} />
        <SkeletonBox style={{ width: 24, height: 24, borderRadius: 12 }} />
      </View>
      <SkeletonBox style={{ width: "70%", height: 12, marginBottom: 8 }} />
      <SkeletonBox style={{ width: 60, height: 14 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: "#2a2a2a", borderRadius: 4 },
  card: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#222",
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  info: { flex: 1 },
  btnRow: { flexDirection: "row", gap: 8, marginTop: 10 },
});

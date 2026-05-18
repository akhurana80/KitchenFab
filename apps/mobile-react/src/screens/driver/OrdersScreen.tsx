import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Location from "expo-location";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { DriverOrder } from "../../types";
import { formatCurrency, orderStatusColor, titleCase, TEAL, useOperation } from "../../utils";
import { DriverOrderSkeleton, DriverIncentiveSkeleton } from "../../components/Skeleton";

type Incentive = { id: string; title: string; target_deliveries: number; reward_paise: number; status: string };

export function DriverOrdersScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [orders, setOrders] = useState<DriverOrder[]>([]);
  const [incentives, setIncentives] = useState<Incentive[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [ordersLimit, setOrdersLimit] = useState(10);
  const [incentivesLimit, setIncentivesLimit] = useState(5);

  const activeOrder = orders.find(o =>
    ["accepted", "picked_up", "out_for_delivery"].includes(o.status)
  );
  const availableOrders = orders.filter(o => o.status === "pending");

  const load = useCallback(async () => {
    const [ordersResult, incentivesResult] = await Promise.allSettled([
      api.availableDeliveryOrders(token),
      api.driverIncentives(token),
    ]);
    if (ordersResult.status === "fulfilled" && ordersResult.value) {
      setOrders(ordersResult.value);
    }
    if (incentivesResult.status === "fulfilled" && incentivesResult.value) {
      setIncentives(incentivesResult.value);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  async function shareLocation(orderId: string) {
    await run("Share location", async () => {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") throw new Error("Location permission denied.");
      const pos = await Location.getCurrentPositionAsync({});
      await api.sendDriverLocation(token, orderId, pos.coords.latitude, pos.coords.longitude);
    });
  }

  async function updateStatus(orderId: string, status: string) {
    await run(`Updating to ${titleCase(status)}`, async () => {
      await api.updateOrderStatus(token, orderId, status);
      await load();
    });
  }

  async function acceptOrder(orderId: string) {
    await run("Accepting order", async () => {
      await api.acceptDeliveryOrder(token, orderId);
      await load();
    });
  }

  function renderActiveOrder() {
    if (!activeOrder) return null;
    return (
      <View style={styles.card}>
        <View style={styles.cardRow}>
          <Text style={styles.cardTitle}>Active Order</Text>
          <View style={[styles.badge, { backgroundColor: orderStatusColor(activeOrder.status) }]}>
            <Text style={styles.badgeText}>{titleCase(activeOrder.status)}</Text>
          </View>
        </View>
        <Text style={styles.cardSub}>{activeOrder.restaurant_name}</Text>
        <Text style={styles.cardMeta}>{activeOrder.restaurant_address}</Text>
        <Text style={styles.cardMeta}>→ {activeOrder.delivery_address}</Text>
        <Text style={styles.amount}>{formatCurrency(activeOrder.total_paise)}</Text>
        <View style={styles.actionRow}>
          <Pressable style={[styles.actionBtn, { backgroundColor: TEAL }]} onPress={() => shareLocation(activeOrder.id)}>
            <Text style={styles.actionBtnText}>Share Location</Text>
          </Pressable>
          {activeOrder.status === "accepted" && (
            <Pressable style={styles.actionBtn} onPress={() => updateStatus(activeOrder.id, "picked_up")}>
              <Text style={styles.actionBtnText}>Picked Up</Text>
            </Pressable>
          )}
          {activeOrder.status === "picked_up" && (
            <Pressable style={[styles.actionBtn, { backgroundColor: "#22c55e" }]} onPress={() => {
              Alert.alert("Confirm delivery", "Mark this order as delivered?", [
                { text: "Cancel", style: "cancel" },
                { text: "Delivered", onPress: () => updateStatus(activeOrder.id, "delivered") },
              ]);
            }}>
              <Text style={styles.actionBtnText}>Delivered</Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  }

  function renderOrder({ item }: { item: DriverOrder }) {
    return (
      <View style={styles.listCard}>
        <View style={styles.cardRow}>
          <Text style={styles.cardTitle}>{item.restaurant_name}</Text>
          <Text style={styles.amount}>{formatCurrency(item.total_paise)}</Text>
        </View>
        <Text style={styles.cardMeta}>{item.delivery_address}</Text>
        <Pressable style={styles.acceptBtn} onPress={() => acceptOrder(item.id)}>
          <Text style={styles.acceptBtnText}>Accept</Text>
        </Pressable>
      </View>
    );
  }

  function renderIncentive({ item }: { item: Incentive }) {
    return (
      <View style={styles.listCard}>
        <View style={styles.cardRow}>
          <Text style={styles.cardTitle}>{item.title}</Text>
          <View style={[styles.badge, { backgroundColor: item.status === "active" ? "#22c55e" : "#6b7280" }]}>
            <Text style={styles.badgeText}>{titleCase(item.status)}</Text>
          </View>
        </View>
        <Text style={styles.cardMeta}>
          Complete {item.target_deliveries} deliveries → earn {formatCurrency(item.reward_paise)}
        </Text>
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#E23744" />}
      ListHeaderComponent={
        <>
          {renderActiveOrder()}
          <Text style={styles.sectionLabel}>Available Orders</Text>
          {loading && !refreshing && availableOrders.length === 0 && (
            <View>{Array.from({ length: 3 }).map((_, i) => <DriverOrderSkeleton key={i} />)}</View>
          )}
          {availableOrders.length === 0 && !loading && (
            <Text style={styles.empty}>No available orders right now.</Text>
          )}
        </>
      }
      data={availableOrders.slice(0, ordersLimit)}
      keyExtractor={item => item.id}
      renderItem={renderOrder}
      ListFooterComponent={
        <>
          {availableOrders.length > ordersLimit && (
            <Pressable style={styles.moreBtn} onPress={() => setOrdersLimit(l => l + 10)}>
              <Text style={styles.moreBtnText}>Load more orders</Text>
            </Pressable>
          )}
          <Text style={styles.sectionLabel}>Incentives</Text>
          {loading && !refreshing && incentives.length === 0 && (
            <View>{Array.from({ length: 2 }).map((_, i) => <DriverIncentiveSkeleton key={i} />)}</View>
          )}
          {incentives.length === 0 && !loading && (
            <Text style={styles.empty}>No active incentives.</Text>
          )}
          {incentives.slice(0, incentivesLimit).map(item => renderIncentive({ item }))}
          {incentives.length > incentivesLimit && (
            <Pressable style={styles.moreBtn} onPress={() => setIncentivesLimit(l => l + 5)}>
              <Text style={styles.moreBtnText}>Load more incentives</Text>
            </Pressable>
          )}
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f" },
  content: { padding: 16, paddingBottom: 40 },
  card: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  listCard: {
    backgroundColor: "#1a1a1a",
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  cardRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  cardTitle: { color: "#fff", fontSize: 15, fontWeight: "600", flexShrink: 1 },
  cardSub: { color: "#ccc", fontSize: 13, marginBottom: 2 },
  cardMeta: { color: "#888", fontSize: 12, marginBottom: 2 },
  amount: { color: "#E23744", fontSize: 15, fontWeight: "700" },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "600" },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  actionBtn: {
    flex: 1,
    backgroundColor: "#E23744",
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
  },
  actionBtnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  acceptBtn: {
    marginTop: 10,
    backgroundColor: "#E23744",
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: "center",
  },
  acceptBtnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  sectionLabel: { color: "#888", fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1, marginBottom: 10, marginTop: 8 },
  empty: { color: "#555", fontSize: 14, textAlign: "center", marginVertical: 16 },
  moreBtn: { alignItems: "center", paddingVertical: 12, marginBottom: 8 },
  moreBtnText: { color: "#E23744", fontSize: 14 },
});

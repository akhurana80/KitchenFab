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
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { formatCurrency, orderStatusColor, titleCase, useOperation } from "../../utils";
import { RestaurantOrderSkeleton } from "../../components/Skeleton";

type Restaurant = { id: string; name: string; approval_status: string; onboarding_status: string };
type Order = { id: string; status: string; total_paise: number };

export function RestaurantOrdersScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [restaurant, setRestaurant] = useState<Restaurant | null | undefined>(undefined);
  const [orders, setOrders] = useState<Order[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [limit, setLimit] = useState(10);

  const load = useCallback(async () => {
    const restaurants = await run("Loading restaurant", () => api.myRestaurants(token));
    if (!restaurants || restaurants.length === 0) {
      setRestaurant(null);
      return;
    }
    const r = restaurants[0];
    setRestaurant(r);
    const ordersResult = await run("Loading orders", () => api.restaurantOrders(token, r.id));
    if (ordersResult) setOrders(ordersResult);
  }, [token, run]);

  useEffect(() => { void load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  async function decide(orderId: string, decision: "accepted" | "cancelled") {
    const label = decision === "accepted" ? "Accepting" : "Declining";
    await run(label, async () => {
      await api.decideRestaurantOrder(token, orderId, decision);
      await load();
    });
  }

  function renderOrder({ item }: { item: Order }) {
    const shortId = item.id.slice(-8).toUpperCase();
    const isPending = item.status === "pending" || item.status === "created";
    return (
      <View style={styles.card}>
        <View style={styles.cardRow}>
          <Text style={styles.orderId}>#{shortId}</Text>
          <View style={[styles.badge, { backgroundColor: orderStatusColor(item.status) }]}>
            <Text style={styles.badgeText}>{titleCase(item.status)}</Text>
          </View>
        </View>
        <Text style={styles.amount}>{formatCurrency(item.total_paise)}</Text>
        {isPending && (
          <View style={styles.actionRow}>
            <Pressable
              style={[styles.actionBtn, styles.acceptBtn]}
              onPress={() => Alert.alert("Accept order?", `Accept order #${shortId}?`, [
                { text: "Cancel", style: "cancel" },
                { text: "Accept", onPress: () => decide(item.id, "accepted") },
              ])}
            >
              <Text style={styles.actionBtnText}>Accept</Text>
            </Pressable>
            <Pressable
              style={[styles.actionBtn, styles.declineBtn]}
              onPress={() => Alert.alert("Decline order?", `Decline order #${shortId}?`, [
                { text: "Cancel", style: "cancel" },
                { text: "Decline", style: "destructive", onPress: () => decide(item.id, "cancelled") },
              ])}
            >
              <Text style={styles.actionBtnText}>Decline</Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  }

  if (restaurant === undefined || (loading && !refreshing && orders.length === 0)) {
    return (
      <View style={[styles.container, { padding: 16, paddingTop: 24 }]}>
        {Array.from({ length: 5 }).map((_, i) => <RestaurantOrderSkeleton key={i} />)}
      </View>
    );
  }

  if (restaurant === null) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyTitle}>No restaurant account</Text>
        <Text style={styles.emptySub}>Complete onboarding in the Profile tab to get started.</Text>
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#E23744" />}
      ListHeaderComponent={
        <Text style={styles.restaurantName}>{restaurant.name}</Text>
      }
      data={orders.slice(0, limit)}
      keyExtractor={item => item.id}
      renderItem={renderOrder}
      ListEmptyComponent={
        <Text style={styles.empty}>No pending orders — pull down to refresh.</Text>
      }
      ListFooterComponent={
        orders.length > limit ? (
          <Pressable style={styles.moreBtn} onPress={() => setLimit(l => l + 10)}>
            <Text style={styles.moreBtnText}>Load more</Text>
          </Pressable>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f" },
  content: { padding: 16, paddingBottom: 40 },
  centered: { flex: 1, backgroundColor: "#0f0f0f", justifyContent: "center", alignItems: "center", padding: 24 },
  restaurantName: { color: "#fff", fontSize: 20, fontWeight: "800", marginBottom: 16 },
  card: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  cardRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  orderId: { color: "#fff", fontSize: 15, fontWeight: "700" },
  amount: { color: "#E23744", fontSize: 16, fontWeight: "700", marginBottom: 4 },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "600" },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  actionBtn: { flex: 1, borderRadius: 8, paddingVertical: 10, alignItems: "center" },
  acceptBtn: { backgroundColor: "#22c55e" },
  declineBtn: { backgroundColor: "#ef4444" },
  actionBtnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  empty: { color: "#555", fontSize: 14, textAlign: "center", marginVertical: 24 },
  emptyTitle: { color: "#fff", fontSize: 18, fontWeight: "700", marginBottom: 8 },
  emptySub: { color: "#888", fontSize: 14, textAlign: "center" },
  moreBtn: { alignItems: "center", paddingVertical: 12 },
  moreBtnText: { color: "#E23744", fontSize: 14 },
});

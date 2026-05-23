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
type Order = {
  id: string; status: string; total_paise: number;
  order_type?: 'delivery' | 'pickup' | 'dine_in';
  party_size?: number;
  scheduled_at?: string;
};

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

  async function confirmTable(orderId: string) {
    await run("Confirming table", async () => {
      await api.tableConfirm(token, orderId);
      await load();
    });
  }

  async function declineTable(orderId: string) {
    await run("Declining table", async () => {
      await api.tableDecline(token, orderId);
      await load();
    });
  }

  function promptSendBill(orderId: string, shortId: string) {
    let extra = "";
    Alert.alert(
      "Send Bill",
      `Order #${shortId}\nEnter any extra charges (drinks, service, etc.) or leave blank.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Send Bill",
          onPress: async () => {
            const extraPaise = Math.round(parseFloat(extra || "0") * 100);
            await run("Sending bill", async () => {
              await api.sendBill(token, orderId, isNaN(extraPaise) ? 0 : extraPaise);
              await load();
            });
          },
        },
      ]
    );
  }

  function renderOrder({ item }: { item: Order }) {
    const shortId = item.id.slice(-8).toUpperCase();
    const isPending = item.status === "pending" || item.status === "created";
    const isDineIn = item.order_type === "dine_in";
    const isTableRequested = item.status === "table_requested";
    const isArrivedDineIn = item.status === "dine_in_arrived";
    return (
      <View style={[styles.card, isDineIn && styles.dineInCard]}>
        <View style={styles.cardRow}>
          <View style={styles.orderIdRow}>
            <Text style={styles.orderId}>#{shortId}</Text>
            {isDineIn && (
              <View style={styles.dineInBadge}>
                <Text style={styles.dineInBadgeText}>
                  🍽️ Dine-In{item.party_size ? ` · ${item.party_size}p` : ""}
                  {item.scheduled_at
                    ? ` · ${new Date(item.scheduled_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}`
                    : " · ASAP"}
                </Text>
              </View>
            )}
          </View>
          <View style={[styles.badge, { backgroundColor: orderStatusColor(item.status) }]}>
            <Text style={styles.badgeText}>{titleCase(item.status)}</Text>
          </View>
        </View>
        <Text style={styles.amount}>{formatCurrency(item.total_paise)}</Text>

        {/* Regular delivery/pickup: accept/decline */}
        {isPending && !isDineIn && (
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

        {/* Dine-in: confirm/decline table */}
        {isTableRequested && (
          <View style={styles.actionRow}>
            <Pressable
              style={[styles.actionBtn, styles.acceptBtn]}
              onPress={() => Alert.alert("Confirm Table?", `Confirm table for order #${shortId}?`, [
                { text: "Cancel", style: "cancel" },
                { text: "Confirm Table", onPress: () => confirmTable(item.id) },
              ])}
            >
              <Text style={styles.actionBtnText}>Confirm Table</Text>
            </Pressable>
            <Pressable
              style={[styles.actionBtn, styles.declineBtn]}
              onPress={() => Alert.alert("Decline Table?", `Decline table request #${shortId}?`, [
                { text: "Cancel", style: "cancel" },
                { text: "Decline", style: "destructive", onPress: () => declineTable(item.id) },
              ])}
            >
              <Text style={styles.actionBtnText}>Decline</Text>
            </Pressable>
          </View>
        )}

        {/* Dine-in: send bill when customer has arrived */}
        {isArrivedDineIn && (
          <Pressable
            style={[styles.actionBtn, styles.sendBillBtn, { marginTop: 12 }]}
            onPress={() => promptSendBill(item.id, shortId)}
          >
            <Text style={styles.actionBtnText}>🧾 Send Bill</Text>
          </Pressable>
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
  sendBillBtn: { backgroundColor: "#F59E0B", flex: 1 },
  actionBtnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  dineInCard: { borderColor: "#3b82f6" },
  orderIdRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dineInBadge: {
    backgroundColor: "rgba(59,130,246,0.15)", borderRadius: 99,
    paddingHorizontal: 6, paddingVertical: 2,
    borderWidth: 1, borderColor: "#3b82f6",
  },
  dineInBadgeText: { fontSize: 10, fontWeight: "700", color: "#3b82f6" },
  empty: { color: "#555", fontSize: 14, textAlign: "center", marginVertical: 24 },
  emptyTitle: { color: "#fff", fontSize: 18, fontWeight: "700", marginBottom: 8 },
  emptySub: { color: "#888", fontSize: 14, textAlign: "center" },
  moreBtn: { alignItems: "center", paddingVertical: 12 },
  moreBtnText: { color: "#E23744", fontSize: 14 },
});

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
import { fmtDate, formatCurrency, orderStatusColor, titleCase, useOperation } from "../../utils";
import { CustomerOrderSkeleton } from "../../components/Skeleton";

type Order = { id: string; status: string; total_paise: number; restaurant_name: string; created_at: string };

function decodeUserId(token: string): string | null {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    return payload?.id ?? payload?.sub ?? null;
  } catch {
    return null;
  }
}

export function CustomerOrdersScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [orders, setOrders] = useState<Order[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [limit, setLimit] = useState(20);

  const userId = decodeUserId(token);

  const load = useCallback(async () => {
    if (!userId) return;
    const result = await run("Loading orders", () => api.adminUserOrders(token, userId));
    if (result) setOrders(result);
  }, [token, userId, run]);

  useEffect(() => { void load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  async function handleReorder(orderId: string) {
    Alert.alert("Reorder?", "Place the same order again?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Reorder",
        onPress: async () => {
          await run("Reordering", async () => {
            const order = await api.reorder(token, orderId);
            if (order) Alert.alert("Order placed!", `New order ID: ${order.id.slice(-8).toUpperCase()}`);
            await load();
          });
        },
      },
    ]);
  }

  function renderOrder({ item }: { item: Order }) {
    return (
      <View style={styles.card}>
        <View style={styles.cardRow}>
          <Text style={styles.orderId}>#{item.id.slice(-8).toUpperCase()}</Text>
          <View style={[styles.badge, { backgroundColor: orderStatusColor(item.status) }]}>
            <Text style={styles.badgeText}>{titleCase(item.status)}</Text>
          </View>
        </View>
        <Text style={styles.restaurant}>{item.restaurant_name}</Text>
        <View style={styles.cardRow}>
          <Text style={styles.date}>{fmtDate(item.created_at)}</Text>
          <Text style={styles.amount}>{formatCurrency(item.total_paise)}</Text>
        </View>
        {["delivered", "cancelled"].includes(item.status) && (
          <Pressable style={styles.reorderBtn} onPress={() => handleReorder(item.id)}>
            <Text style={styles.reorderBtnText}>Reorder</Text>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#E23744" />}
      ListHeaderComponent={
        <Text style={styles.heading}>My Orders</Text>
      }
      data={orders.slice(0, limit)}
      keyExtractor={item => item.id}
      renderItem={renderOrder}
      ListEmptyComponent={
        loading && !refreshing ? (
          <View>{Array.from({ length: 5 }).map((_, i) => <CustomerOrderSkeleton key={i} />)}</View>
        ) : (
          <Text style={styles.empty}>No orders yet.</Text>
        )
      }
      ListFooterComponent={
        orders.length > limit ? (
          <Pressable style={styles.moreBtn} onPress={() => setLimit(l => l + 20)}>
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
  heading: { color: "#fff", fontSize: 22, fontWeight: "800", marginBottom: 16 },
  card: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  cardRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  orderId: { color: "#fff", fontSize: 14, fontWeight: "700" },
  restaurant: { color: "#888", fontSize: 13, marginBottom: 6 },
  date: { color: "#666", fontSize: 12 },
  amount: { color: "#E23744", fontSize: 14, fontWeight: "700" },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "600" },
  reorderBtn: {
    marginTop: 10,
    backgroundColor: "#1e3a5f",
    borderRadius: 7,
    paddingVertical: 8,
    alignItems: "center",
  },
  reorderBtnText: { color: "#93c5fd", fontWeight: "600", fontSize: 13 },
  empty: { color: "#555", fontSize: 14, textAlign: "center", marginVertical: 24 },
  moreBtn: { alignItems: "center", paddingVertical: 12 },
  moreBtnText: { color: "#E23744", fontSize: 14 },
});

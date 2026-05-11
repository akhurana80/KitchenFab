import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { fmtDate, formatCurrency, orderStatusColor, TEAL, titleCase, useOperation } from "../../utils";

type Order = { id: string; status: string; total_paise: number; restaurant_name: string; created_at?: string };
type Payout = { id: string; amount_paise: number; method: string; status: string; phone: string | null; role: string; created_at?: string };

const STATUS_FILTERS = ["all", "pending", "accepted", "preparing", "picked_up", "delivered", "cancelled"] as const;
type StatusFilter = typeof STATUS_FILTERS[number];

export function AdminOrdersScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [orders, setOrders] = useState<Order[]>([]);
  const [searchResults, setSearchResults] = useState<Order[] | null>(null);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [ordersLimit, setOrdersLimit] = useState(20);
  const [payoutsLimit, setPayoutsLimit] = useState(20);

  const displayed = searchResults ?? orders;
  const filtered = filter === "all" ? displayed : displayed.filter(o => o.status === filter);

  const load = useCallback(async () => {
    const [ordersResult, payoutsResult] = await Promise.allSettled([
      api.adminAllOrders(token),
      api.adminPayouts(token),
    ]);
    if (ordersResult.status === "fulfilled" && ordersResult.value) setOrders(ordersResult.value);
    if (payoutsResult.status === "fulfilled" && payoutsResult.value) setPayouts(payoutsResult.value);
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setSearchResults(null);
    setQuery("");
    await load();
    setRefreshing(false);
  }, [load]);

  async function handleSearch() {
    if (!query.trim()) { setSearchResults(null); return; }
    setSearching(true);
    try {
      const result = await api.adminOrdersSearch(token, query.trim());
      setSearchResults(result ?? []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }

  function clearSearch() {
    setQuery("");
    setSearchResults(null);
  }

  async function handlePayoutAction(id: string, action: "approved" | "rejected") {
    const label = action === "approved" ? "Approving" : "Rejecting";
    await run(label, async () => {
      await api.updatePayoutApproval(token, id, action);
      const updated = await api.adminPayouts(token);
      if (updated) setPayouts(updated);
    });
  }

  function renderOrder({ item }: { item: Order }) {
    return (
      <View style={styles.orderCard}>
        <View style={styles.orderTopRow}>
          <Text style={styles.orderId}>#{item.id.slice(-10).toUpperCase()}</Text>
          <View style={[styles.badge, { backgroundColor: orderStatusColor(item.status) }]}>
            <Text style={styles.badgeText}>{titleCase(item.status)}</Text>
          </View>
        </View>
        <View style={styles.orderBottomRow}>
          <Text style={styles.restaurantName} numberOfLines={1}>{item.restaurant_name}</Text>
          <Text style={styles.orderAmount}>{formatCurrency(item.total_paise)}</Text>
        </View>
        {item.created_at && (
          <Text style={styles.orderDate}>{fmtDate(item.created_at)}</Text>
        )}
      </View>
    );
  }

  function renderPayout({ item }: { item: Payout }) {
    const isPending = item.status === "pending";
    return (
      <View style={styles.payoutCard}>
        <View style={styles.orderTopRow}>
          <Text style={styles.payoutAmount}>{formatCurrency(item.amount_paise)}</Text>
          <View style={[styles.badge, { backgroundColor: isPending ? "#f59e0b" : item.status === "approved" ? "#22c55e" : "#ef4444" }]}>
            <Text style={styles.badgeText}>{titleCase(item.status)}</Text>
          </View>
        </View>
        <Text style={styles.payoutMeta}>
          {item.phone ?? "—"} · {titleCase(item.role)} · {item.method.toUpperCase()}
        </Text>
        {isPending && (
          <View style={styles.actionRow}>
            <Pressable
              style={[styles.actionBtn, { backgroundColor: "#14532d" }]}
              onPress={() => Alert.alert("Approve payout?", `Approve ${formatCurrency(item.amount_paise)}?`, [
                { text: "Cancel", style: "cancel" },
                { text: "Approve", onPress: () => handlePayoutAction(item.id, "approved") },
              ])}
            >
              <Text style={styles.actionBtnText}>Approve</Text>
            </Pressable>
            <Pressable
              style={[styles.actionBtn, { backgroundColor: "#7f1d1d" }]}
              onPress={() => Alert.alert("Reject payout?", `Reject ${formatCurrency(item.amount_paise)}?`, [
                { text: "Cancel", style: "cancel" },
                { text: "Reject", style: "destructive", onPress: () => handlePayoutAction(item.id, "rejected") },
              ])}
            >
              <Text style={styles.actionBtnText}>Reject</Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  }

  const pendingPayouts = payouts.filter(p => p.status === "pending");

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#E23744" />}
      ListHeaderComponent={
        <>
          {/* Search */}
          <View style={styles.searchRow}>
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Search by order ID, restaurant…"
              placeholderTextColor="#555"
              returnKeyType="search"
              onSubmitEditing={handleSearch}
              autoCapitalize="none"
            />
            {searching
              ? <ActivityIndicator color="#E23744" style={styles.searchIcon} size="small" />
              : query.length > 0
                ? <Pressable style={styles.searchIcon} onPress={clearSearch}>
                    <Text style={styles.clearText}>✕</Text>
                  </Pressable>
                : null
            }
          </View>

          {/* Filter chips */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
            {STATUS_FILTERS.map(f => (
              <Pressable
                key={f}
                style={[styles.chip, filter === f && styles.chipActive]}
                onPress={() => { setFilter(f); setOrdersLimit(20); }}
              >
                <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>
                  {f === "all" ? "All" : titleCase(f)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          {loading && !refreshing && <ActivityIndicator color="#E23744" style={{ marginVertical: 8 }} />}
          <Text style={styles.sectionLabel}>Orders ({filtered.length})</Text>
        </>
      }
      data={filtered.slice(0, ordersLimit)}
      keyExtractor={item => item.id}
      renderItem={renderOrder}
      ListEmptyComponent={
        <Text style={styles.empty}>No orders found.</Text>
      }
      ListFooterComponent={
        <>
          {filtered.length > ordersLimit && (
            <Pressable style={styles.moreBtn} onPress={() => setOrdersLimit(l => l + 20)}>
              <Text style={styles.moreBtnText}>Load more orders</Text>
            </Pressable>
          )}

          <Text style={[styles.sectionLabel, { marginTop: 12 }]}>
            Pending Payouts ({pendingPayouts.length})
          </Text>
          {pendingPayouts.length === 0 && (
            <Text style={styles.empty}>No pending payouts.</Text>
          )}
          {payouts.slice(0, payoutsLimit).map(item => renderPayout({ item }))}
          {payouts.length > payoutsLimit && (
            <Pressable style={styles.moreBtn} onPress={() => setPayoutsLimit(l => l + 20)}>
              <Text style={styles.moreBtnText}>Load more payouts</Text>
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
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1a1a1a",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#2a2a2a",
    marginBottom: 12,
    paddingHorizontal: 12,
  },
  searchInput: { flex: 1, color: "#fff", fontSize: 14, paddingVertical: 12 },
  searchIcon: { paddingLeft: 8 },
  clearText: { color: "#888", fontSize: 16 },
  filterRow: { marginBottom: 14 },
  chip: { borderRadius: 20, paddingHorizontal: 13, paddingVertical: 7, borderWidth: 1, borderColor: "#333", marginRight: 8 },
  chipActive: { backgroundColor: TEAL, borderColor: TEAL },
  chipText: { color: "#aaa", fontSize: 12 },
  chipTextActive: { color: "#fff", fontWeight: "600" },
  sectionLabel: { color: "#888", fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 },
  orderCard: {
    backgroundColor: "#1a1a1a",
    borderRadius: 10,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  orderTopRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  orderBottomRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  orderId: { color: "#fff", fontSize: 13, fontWeight: "700" },
  restaurantName: { color: "#888", fontSize: 13, flex: 1 },
  orderAmount: { color: "#E23744", fontSize: 13, fontWeight: "700" },
  orderDate: { color: "#555", fontSize: 11, marginTop: 4 },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "600" },
  payoutCard: {
    backgroundColor: "#1a1a1a",
    borderRadius: 10,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  payoutAmount: { color: "#fff", fontSize: 15, fontWeight: "700" },
  payoutMeta: { color: "#666", fontSize: 12, marginTop: 4, marginBottom: 4 },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 8 },
  actionBtn: { flex: 1, borderRadius: 7, paddingVertical: 8, alignItems: "center" },
  actionBtnText: { color: "#fff", fontWeight: "600", fontSize: 12 },
  empty: { color: "#555", fontSize: 14, textAlign: "center", marginVertical: 16 },
  moreBtn: { alignItems: "center", paddingVertical: 12 },
  moreBtnText: { color: "#E23744", fontSize: 14 },
});

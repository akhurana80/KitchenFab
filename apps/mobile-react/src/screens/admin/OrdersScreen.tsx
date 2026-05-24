import React, { useCallback, useEffect, useRef, useState } from "react";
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
import { Toast } from "../../components/Toast";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { OrderCardSkeleton } from "../../components/Skeleton";
import { fmtDate, formatCurrency, orderStatusColor, TEAL, titleCase, useOperation } from "../../utils";

type Order = { id: string; status: string; total_paise: number; restaurant_name: string; created_at?: string };
type Payout = { id: string; amount_paise: number; method: string; status: string; phone: string | null; role: string; created_at?: string };

const STATUS_FILTERS = ["all", "pending", "accepted", "preparing", "picked_up", "delivered", "cancelled"] as const;
type StatusFilter = typeof STATUS_FILTERS[number];
const PAGE_SIZE = 50;

export function AdminOrdersScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [orders, setOrders] = useState<Order[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [payoutsLimit, setPayoutsLimit] = useState(20);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadOrders = useCallback(async (p: number, search: string, append = false) => {
    const result = await run("Loading orders", () => api.adminAllOrders(token, { page: p, limit: PAGE_SIZE, search: search || undefined }));
    if (result) {
      setOrders(prev => append ? [...prev, ...result.items] : result.items);
      setPage(result.page);
      setTotalPages(result.totalPages);
      setTotal(result.total);
    }
  }, [token, run]);

  const loadPayouts = useCallback(async () => {
    const result = await api.adminPayouts(token);
    if (result) setPayouts(result);
  }, [token]);

  const load = useCallback(async () => {
    await Promise.allSettled([loadOrders(1, query.trim()), loadPayouts()]);
  }, [loadOrders, loadPayouts, query]);

  useEffect(() => { void loadOrders(1, ""); void loadPayouts(); }, [loadOrders, loadPayouts]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setQuery("");
    await Promise.allSettled([loadOrders(1, ""), loadPayouts()]);
    setRefreshing(false);
  }, [loadOrders, loadPayouts]);

  const onQueryChange = useCallback((text: string) => {
    setQuery(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void loadOrders(1, text.trim());
    }, 350);
  }, [loadOrders]);

  const loadMore = useCallback(async () => {
    if (page >= totalPages || loadingMore) return;
    setLoadingMore(true);
    await loadOrders(page + 1, query.trim(), true);
    setLoadingMore(false);
  }, [page, totalPages, loadingMore, loadOrders, query]);

  const onFilterChange = useCallback((f: StatusFilter) => {
    setFilter(f);
  }, []);

  const displayed = filter === "all" ? orders : orders.filter(o => o.status === filter);

  async function handlePayoutAction(id: string, action: "approved" | "rejected") {
    const label = action === "approved" ? "Approving" : "Rejecting";
    await run(label, async () => {
      await api.updatePayoutApproval(token, id, action);
      const updated = await api.adminPayouts(token);
      if (updated) {
        setPayouts(updated);
        Toast.show({ type: "success", text1: action === "approved" ? "Payout approved" : "Payout rejected", position: "bottom" });
      }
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
          <View style={styles.searchRow}>
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={onQueryChange}
              placeholder="Search by order ID, restaurant…"
              placeholderTextColor="#555"
              returnKeyType="search"
              autoCapitalize="none"
            />
            {query.length > 0 && (
              <Pressable style={styles.searchIcon} onPress={() => onQueryChange("")}>
                <Text style={styles.clearText}>✕</Text>
              </Pressable>
            )}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
            {STATUS_FILTERS.map(f => (
              <Pressable
                key={f}
                style={[styles.chip, filter === f && styles.chipActive]}
                onPress={() => onFilterChange(f)}
              >
                <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>
                  {f === "all" ? "All" : titleCase(f)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          {loading && !refreshing && <ActivityIndicator color="#E23744" style={{ marginVertical: 8 }} />}
          <Text style={styles.sectionLabel}>Orders ({total})</Text>
        </>
      }
      data={displayed}
      keyExtractor={item => item.id}
      renderItem={renderOrder}
      ListEmptyComponent={
        loading && !refreshing ? (
          <View>
            {Array.from({ length: 6 }).map((_, i) => <OrderCardSkeleton key={i} />)}
          </View>
        ) : (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyIcon}>📋</Text>
            <Text style={styles.emptyTitle}>No orders found</Text>
            <Text style={styles.emptySub}>
              {query.trim() ? "Try a different search." : filter !== "all" ? `No ${titleCase(filter)} orders.` : "No orders in the system yet."}
            </Text>
          </View>
        )
      }
      ListFooterComponent={
        <>
          {page < totalPages && (
            <Pressable style={styles.moreBtn} onPress={loadMore} disabled={loadingMore}>
              {loadingMore
                ? <ActivityIndicator color="#E23744" />
                : <Text style={styles.moreBtnText}>Load more orders ({total - orders.length} remaining)</Text>
              }
            </Pressable>
          )}

          <Text style={[styles.sectionLabel, { marginTop: 12 }]}>
            Pending Payouts ({pendingPayouts.length})
          </Text>
          {pendingPayouts.length === 0 && (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyIcon}>✅</Text>
              <Text style={styles.emptyTitle}>All caught up</Text>
              <Text style={styles.emptySub}>No pending payouts to review.</Text>
            </View>
          )}
          {payouts.slice(0, payoutsLimit).map(item => (
            <React.Fragment key={item.id}>
              {renderPayout({ item })}
            </React.Fragment>
          ))}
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
  emptyBox: { alignItems: "center", paddingVertical: 32 },
  emptyIcon: { fontSize: 36, marginBottom: 10 },
  emptyTitle: { color: "#aaa", fontSize: 15, fontWeight: "600", marginBottom: 4 },
  emptySub: { color: "#555", fontSize: 13, textAlign: "center" },
  moreBtn: { alignItems: "center", paddingVertical: 16 },
  moreBtnText: { color: "#E23744", fontSize: 14 },
});

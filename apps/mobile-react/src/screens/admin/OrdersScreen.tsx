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
  View,
  TextInput,
} from "react-native";
import { useFocusEffect, useRoute, RouteProp } from "@react-navigation/native";
import { Toast } from "../../components/Toast";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { OrderCardSkeleton } from "../../components/Skeleton";
import { OrderDetailSheet } from "../../components/OrderDetailSheet";
import { formatCurrency, orderStatusColor, timeAgo, titleCase, useOperation } from "../../utils";
import { AdminTabParamList } from "../../navigation/types";

type Order  = { id: string; status: string; order_type: string; total_paise: number; restaurant_name: string; customer_name?: string | null; customer_phone?: string | null; created_at?: string };
type Payout = { id: string; amount_paise: number; method: string; status: string; phone: string | null; role: string; created_at?: string };

// All statuses across all order types (delivery / pickup / dine_in)
const STATUS_FILTERS = [
  "all",
  "created",       // awaiting restaurant acceptance (all types)
  "accepted",      // restaurant accepted
  "preparing",     // kitchen preparing
  "ready",         // ready for driver/customer
  "picked_up",     // driver collected (delivery) or customer collected (pickup)
  "delivered",     // delivered to customer
  "completed",     // dine-in or pickup completed
  "table_confirmed",
  "deposit_paid",
  "dine_in_arrived",
  "cancelled",
] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

const STATUS_LABEL: Record<string, string> = {
  all:             "All",
  created:         "Pending",
  accepted:        "Accepted",
  preparing:       "Preparing",
  ready:           "Ready",
  picked_up:       "Picked Up",
  delivered:       "Delivered",
  completed:       "Completed",
  table_confirmed: "Table Confirmed",
  deposit_paid:    "Deposit Paid",
  dine_in_arrived: "Arrived",
  cancelled:       "Cancelled",
};

// Context-aware status label based on order type
function statusLabel(status: string, orderType: string): string {
  if (status === "picked_up") {
    return orderType === "pickup" ? "Collected" : "Driver Collected";
  }
  if (status === "completed") {
    return orderType === "dine_in" ? "Dine-In Done" : "Completed";
  }
  return STATUS_LABEL[status] ?? titleCase(status.replace(/_/g, " "));
}

// Visual status color — map dine-in specific statuses to sensible colors
function statusColor(status: string): string {
  const map: Record<string, string> = {
    table_confirmed: "#0A84FF",
    deposit_paid:    "#BF5AF2",
    dine_in_arrived: "#30D158",
    completed:       "#34C759",
  };
  return map[status] ?? orderStatusColor(status === "created" ? "pending" : status);
}

const ORDER_TYPE_META: Record<string, { icon: string; label: string; color: string }> = {
  delivery:      { icon: "🛵", label: "Delivery",  color: "#FF9F0A" },
  pickup:        { icon: "🥡", label: "Pickup",    color: "#30D158" },
  dine_in:       { icon: "🍽️", label: "Dine-In",  color: "#BF5AF2" },
  quick_dine_in: { icon: "⚡", label: "Instant Table",  color: "#FF9F0A" },
};

const ORDER_TYPE_FILTERS = ["all", "delivery", "pickup", "dine_in", "quick_dine_in"] as const;
type OrderTypeFilter = (typeof ORDER_TYPE_FILTERS)[number];

const PAYOUT_STATUS_COLOR: Record<string, string> = {
  pending:  "#FF9F0A",
  approved: "#34C759",
  rejected: "#FF3B30",
};

const PAGE_SIZE = 50;

// Only show these chips in the filter strip; the rare dine-in ones show in "all"
const VISIBLE_STATUS_FILTERS: StatusFilter[] = [
  "all", "created", "accepted", "preparing", "ready", "picked_up", "delivered", "completed", "cancelled",
];

export function AdminOrdersScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();
  const route = useRoute<RouteProp<AdminTabParamList, "AdminOrders">>();

  const [orders, setOrders]         = useState<Order[]>([]);
  const [payouts, setPayouts]       = useState<Payout[]>([]);
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [filter, setFilter]         = useState<StatusFilter>("all");
  const [orderTypeFilter, setOrderTypeFilter] = useState<OrderTypeFilter>("all");
  const [page, setPage]             = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal]           = useState(0);
  const [payoutsLimit, setPayoutsLimit] = useState(20);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Apply filter from navigation params on focus
  const lastAppliedFilter = useRef<string | undefined>(undefined);
  useFocusEffect(useCallback(() => {
    const f = route.params?.initialFilter;
    if (f && f !== lastAppliedFilter.current && STATUS_FILTERS.includes(f as StatusFilter)) {
      lastAppliedFilter.current = f;
      setFilter(f as StatusFilter);
    }
  }, [route.params?.initialFilter]));

  const loadOrders = useCallback(async (
    p: number, search: string, statusF: StatusFilter, typeF: OrderTypeFilter, append = false
  ) => {
    const result = await run("Loading orders", () =>
      api.adminAllOrders(token, {
        page:      p,
        limit:     PAGE_SIZE,
        search:    search || undefined,
        status:    statusF !== "all" ? statusF : undefined,
        orderType: typeF   !== "all" ? typeF   : undefined,
      })
    );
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

  // Initial load
  useEffect(() => {
    void loadOrders(1, "", "all", "all");
    void loadPayouts();
  }, [loadOrders, loadPayouts]);

  // Reload when filter or order type changes
  useEffect(() => {
    void loadOrders(1, searchQuery, filter, orderTypeFilter);
  }, [filter, orderTypeFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setSearchQuery("");
    await Promise.allSettled([loadOrders(1, "", filter, orderTypeFilter), loadPayouts()]);
    setRefreshing(false);
  }, [loadOrders, loadPayouts, filter, orderTypeFilter]);

  const onSearchChange = useCallback((text: string) => {
    setSearchQuery(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void loadOrders(1, text.trim(), filter, orderTypeFilter);
    }, 350);
  }, [loadOrders, filter, orderTypeFilter]);

  const loadMore = useCallback(async () => {
    if (page >= totalPages || loadingMore) return;
    setLoadingMore(true);
    await loadOrders(page + 1, searchQuery.trim(), filter, orderTypeFilter, true);
    setLoadingMore(false);
  }, [page, totalPages, loadingMore, loadOrders, searchQuery, filter, orderTypeFilter]);

  const pendingPayouts = payouts.filter(p => p.status === "pending");

  async function handlePayoutAction(id: string, action: "approved" | "rejected") {
    await run(action === "approved" ? "Approving payout" : "Rejecting payout", async () => {
      await api.updatePayoutApproval(token, id, action);
      const updated = await api.adminPayouts(token);
      if (updated) {
        setPayouts(updated);
        Toast.show({
          type: "success",
          text1: action === "approved" ? "Payout approved" : "Payout rejected",
          position: "bottom",
        });
      }
    });
  }

  function renderOrder({ item }: { item: Order }) {
    const sColor  = statusColor(item.status);
    const typeMeta = ORDER_TYPE_META[item.order_type] ?? { icon: "📦", label: titleCase(item.order_type), color: "#8E8E93" };
    const mins    = item.created_at
      ? Math.floor((Date.now() - new Date(item.created_at).getTime()) / 60000)
      : null;
    const slow    = mins !== null && mins > 10 && ["created", "accepted", "preparing"].includes(item.status);

    return (
      <Pressable
        style={({ pressed }) => [styles.orderCard, pressed && { opacity: 0.88 }]}
        onPress={() => setDetailOrderId(item.id)}
      >
        <View style={[styles.orderAccent, { backgroundColor: sColor }]} />
        <View style={styles.orderBody}>
          {/* Top row: ID + slow badge + time */}
          <View style={styles.orderTopRow}>
            <View style={styles.orderIdRow}>
              <Text style={styles.orderId}>#{item.id.slice(-8).toUpperCase()}</Text>
              {slow && <View style={styles.slowBadge}><Text style={styles.slowText}>SLOW</Text></View>}
            </View>
            <Text style={styles.orderTime}>{item.created_at ? timeAgo(item.created_at) : "—"}</Text>
          </View>

          {/* Mid row: restaurant + amount */}
          <View style={styles.orderMidRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.restaurantName} numberOfLines={1}>{item.restaurant_name}</Text>
              {(item.customer_name || item.customer_phone) && (
                <Text style={styles.customerName} numberOfLines={1}>
                  👤 {item.customer_name ?? item.customer_phone}
                </Text>
              )}
            </View>
            <Text style={styles.orderAmount}>{formatCurrency(item.total_paise)}</Text>
          </View>

          {/* Bottom row: type badge + status badge + chevron */}
          <View style={styles.orderBadgeRow}>
            <View style={[styles.typeBadge, { backgroundColor: typeMeta.color + "18", borderColor: typeMeta.color + "50" }]}>
              <Text style={styles.typeBadgeIcon}>{typeMeta.icon}</Text>
              <Text style={[styles.typeBadgeText, { color: typeMeta.color }]}>{typeMeta.label}</Text>
            </View>
            <View style={[styles.statusBadge, { backgroundColor: sColor + "18", borderColor: sColor + "50" }]}>
              <Text style={[styles.statusBadgeText, { color: sColor }]}>
                {statusLabel(item.status, item.order_type)}
              </Text>
            </View>
            <Text style={styles.orderChevron}>›</Text>
          </View>
        </View>
      </Pressable>
    );
  }

  function renderPayout({ item }: { item: Payout }) {
    const color     = PAYOUT_STATUS_COLOR[item.status] ?? "#8E8E93";
    const isPending = item.status === "pending";
    return (
      <View style={styles.payoutCard}>
        <View style={[styles.orderAccent, { backgroundColor: color }]} />
        <View style={styles.orderBody}>
          <View style={styles.orderTopRow}>
            <Text style={styles.payoutAmount}>{formatCurrency(item.amount_paise)}</Text>
            <View style={[styles.statusBadge, { backgroundColor: color + "18", borderColor: color + "50" }]}>
              <Text style={[styles.statusBadgeText, { color }]}>{titleCase(item.status)}</Text>
            </View>
          </View>
          <Text style={styles.payoutMeta}>
            {item.phone ?? "—"} · {titleCase(item.role)} · {item.method.toUpperCase()}
            {item.created_at ? ` · ${timeAgo(item.created_at)}` : ""}
          </Text>
          {isPending && (
            <View style={styles.payoutActions}>
              <Pressable
                style={[styles.payoutBtn, styles.approveBtn]}
                onPress={() => Alert.alert("Approve payout?", `Approve ${formatCurrency(item.amount_paise)}?`, [
                  { text: "Cancel", style: "cancel" },
                  { text: "Approve", onPress: () => handlePayoutAction(item.id, "approved") },
                ])}
              >
                <Text style={[styles.payoutBtnText, { color: "#34C759" }]}>✓ Approve</Text>
              </Pressable>
              <Pressable
                style={[styles.payoutBtn, styles.rejectBtn]}
                onPress={() => Alert.alert("Reject payout?", `Reject ${formatCurrency(item.amount_paise)}?`, [
                  { text: "Cancel", style: "cancel" },
                  { text: "Reject", style: "destructive", onPress: () => handlePayoutAction(item.id, "rejected") },
                ])}
              >
                <Text style={[styles.payoutBtnText, { color: "#FF3B30" }]}>✕ Reject</Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>
    );
  }

  return (
    <>
    <OrderDetailSheet
      orderId={detailOrderId}
      hint={detailOrderId ? (() => { const o = orders.find(x => x.id === detailOrderId); return o ? { restaurant_name: o.restaurant_name, order_type: o.order_type, total_paise: o.total_paise, status: o.status } : undefined; })() : undefined}
      onClose={() => setDetailOrderId(null)}
    />
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FF3B30" />}
      ListHeaderComponent={
        <>
          {/* Pending payouts urgent banner */}
          {pendingPayouts.length > 0 && (
            <View style={styles.urgentBanner}>
              <Text style={styles.urgentIcon}>💳</Text>
              <Text style={styles.urgentText}>
                {pendingPayouts.length} payout{pendingPayouts.length > 1 ? "s" : ""} pending review
              </Text>
              <View style={styles.urgentDot} />
            </View>
          )}

          {/* Search */}
          <View style={styles.searchBox}>
            <Text style={styles.searchMagnifier}>⌕</Text>
            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={onSearchChange}
              placeholder="Search order ID, restaurant…"
              placeholderTextColor="#3A3A3C"
              returnKeyType="search"
              autoCapitalize="none"
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => onSearchChange("")}>
                <Text style={styles.clearText}>✕</Text>
              </Pressable>
            )}
          </View>

          {/* Order type filter: All | Delivery | Pickup | Dine-In */}
          <View style={styles.typeFilterRow}>
            {ORDER_TYPE_FILTERS.map(t => {
              const active = orderTypeFilter === t;
              const meta   = t === "all" ? null : ORDER_TYPE_META[t];
              const color  = meta?.color ?? "#FF3B30";
              return (
                <Pressable
                  key={t}
                  style={[styles.typeChip, active && { backgroundColor: color + "18", borderColor: color }]}
                  onPress={() => setOrderTypeFilter(t)}
                >
                  {meta && <Text style={styles.typeChipIcon}>{meta.icon}</Text>}
                  <Text style={[styles.typeChipText, active && { color }]}>
                    {t === "all" ? "All Types" : meta!.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Status filter strip */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterStrip} contentContainerStyle={{ paddingRight: 16 }}>
            {VISIBLE_STATUS_FILTERS.map(f => {
              const active = filter === f;
              const color  = f === "all" ? "#FF3B30" : statusColor(f);
              return (
                <Pressable
                  key={f}
                  style={[styles.chip, active && { backgroundColor: color + "1A", borderColor: color }]}
                  onPress={() => setFilter(f)}
                >
                  <Text style={[styles.chipText, active && { color }]}>
                    {STATUS_LABEL[f]}
                  </Text>
                  {active && total > 0 && (
                    <View style={[styles.chipCount, { backgroundColor: color }]}>
                      <Text style={[styles.chipCountText, { color: "#fff" }]}>{total}</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Stats line */}
          <View style={styles.statsBar}>
            {loading && !refreshing
              ? <ActivityIndicator size="small" color="#FF3B30" />
              : <Text style={styles.statsText}>
                  {total} {filter === "all" ? "total" : (STATUS_LABEL[filter] ?? filter).toLowerCase()} order{total !== 1 ? "s" : ""}
                  {orderTypeFilter !== "all" ? ` · ${ORDER_TYPE_META[orderTypeFilter]?.label ?? orderTypeFilter}` : ""}
                </Text>
            }
          </View>
        </>
      }
      data={orders}
      keyExtractor={item => item.id}
      renderItem={renderOrder}
      ListEmptyComponent={
        loading && !refreshing ? (
          <View>{Array.from({ length: 5 }).map((_, i) => <OrderCardSkeleton key={i} />)}</View>
        ) : (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyIcon}>📋</Text>
            <Text style={styles.emptyTitle}>No orders found</Text>
            <Text style={styles.emptySub}>
              {searchQuery.trim()
                ? "Try a different search."
                : filter !== "all" || orderTypeFilter !== "all"
                  ? "No orders match the current filters."
                  : "No orders in the system yet."}
            </Text>
          </View>
        )
      }
      ListFooterComponent={
        <>
          {page < totalPages && (
            <Pressable style={styles.loadMoreBtn} onPress={loadMore} disabled={loadingMore}>
              {loadingMore
                ? <ActivityIndicator color="#FF3B30" />
                : <Text style={styles.loadMoreText}>Load more · {total - orders.length} remaining</Text>
              }
            </Pressable>
          )}

          {/* Payouts section */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>PAYOUTS</Text>
            {pendingPayouts.length > 0 && (
              <View style={styles.pendingBadge}>
                <Text style={styles.pendingBadgeText}>{pendingPayouts.length} pending</Text>
              </View>
            )}
          </View>

          {payouts.length === 0 && !loading ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyIcon}>✅</Text>
              <Text style={styles.emptyTitle}>No payouts yet</Text>
            </View>
          ) : (
            payouts.slice(0, payoutsLimit).map(item => (
              <React.Fragment key={item.id}>{renderPayout({ item })}</React.Fragment>
            ))
          )}

          {payouts.length > payoutsLimit && (
            <Pressable style={styles.loadMoreBtn} onPress={() => setPayoutsLimit(l => l + 20)}>
              <Text style={styles.loadMoreText}>Load more payouts</Text>
            </Pressable>
          )}

          <View style={{ height: 48 }} />
        </>
      }
    />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0A0A0A" },
  content:   { paddingTop: 16, paddingHorizontal: 16, paddingBottom: 8 },

  urgentBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FF9F0A15",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#FF9F0A40",
    padding: 12,
    marginBottom: 12,
    gap: 8,
  },
  urgentIcon: { fontSize: 16 },
  urgentText: { flex: 1, color: "#FF9F0A", fontSize: 13, fontWeight: "600" },
  urgentDot:  { width: 8, height: 8, borderRadius: 4, backgroundColor: "#FF9F0A" },

  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#141414",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#1E1E1E",
    paddingHorizontal: 12,
    marginBottom: 12,
    gap: 8,
  },
  searchMagnifier: { fontSize: 16, color: "#3A3A3C" },
  searchInput:     { flex: 1, color: "#fff", fontSize: 14, paddingVertical: 13 },
  clearText:       { color: "#3A3A3C", fontSize: 16, paddingLeft: 4 },

  // Order type filter row
  typeFilterRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 10,
  },
  typeChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: "#1E1E1E",
    backgroundColor: "#141414",
    gap: 4,
  },
  typeChipIcon: { fontSize: 13 },
  typeChipText: { color: "#3A3A3C", fontSize: 11, fontWeight: "700" },

  filterStrip: { marginBottom: 10 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginRight: 8,
    borderWidth: 1,
    borderColor: "#1E1E1E",
    backgroundColor: "#141414",
    gap: 5,
  },
  chipText:      { color: "#3A3A3C", fontSize: 12, fontWeight: "600" },
  chipCount: {
    backgroundColor: "#2C2C2E",
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  chipCountText: { color: "#8E8E93", fontSize: 10, fontWeight: "700" },

  statsBar:  { marginBottom: 14, height: 20, justifyContent: "center" },
  statsText: { color: "#3A3A3C", fontSize: 12 },

  orderCard: {
    flexDirection: "row",
    backgroundColor: "#141414",
    borderRadius: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#1E1E1E",
    overflow: "hidden",
  },
  payoutCard: {
    flexDirection: "row",
    backgroundColor: "#141414",
    borderRadius: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#1E1E1E",
    overflow: "hidden",
  },
  orderAccent: { width: 3 },
  orderBody:   { flex: 1, padding: 13 },

  orderTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 5,
  },
  orderIdRow:  { flexDirection: "row", alignItems: "center", gap: 6 },
  orderId:     { color: "#fff", fontSize: 13, fontWeight: "800", letterSpacing: 0.5 },
  orderTime:   { color: "#3A3A3C", fontSize: 11 },

  slowBadge: { backgroundColor: "#FF9F0A20", borderRadius: 5, paddingHorizontal: 5, paddingVertical: 2, borderWidth: 1, borderColor: "#FF9F0A60" },
  slowText:  { color: "#FF9F0A", fontSize: 9, fontWeight: "800", letterSpacing: 1 },

  orderMidRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  restaurantName: { color: "#8E8E93", fontSize: 13, marginRight: 8 },
  customerName:   { color: "#FFFFFF", fontSize: 13, fontWeight: "700", marginTop: 2 },
  orderAmount:    { color: "#34C759", fontSize: 14, fontWeight: "800" },

  orderBadgeRow: { flexDirection: "row", gap: 6, alignItems: "center" },

  typeBadge: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderWidth: 1,
    gap: 3,
  },
  typeBadgeIcon: { fontSize: 11 },
  typeBadgeText: { fontSize: 11, fontWeight: "700" },

  statusBadge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1 },
  statusBadgeText: { fontSize: 11, fontWeight: "700" },
  orderChevron: { color: "#3A3A3C", fontSize: 16, marginLeft: "auto" },

  payoutAmount: { color: "#fff", fontSize: 16, fontWeight: "800" },
  payoutMeta:   { color: "#3A3A3C", fontSize: 12, marginTop: 4, marginBottom: 10 },
  payoutActions: { flexDirection: "row", gap: 8 },
  payoutBtn: { flex: 1, borderRadius: 8, paddingVertical: 9, alignItems: "center", borderWidth: 1 },
  approveBtn: { borderColor: "#34C75940", backgroundColor: "#34C75908" },
  rejectBtn:  { borderColor: "#FF3B3040", backgroundColor: "#FF3B3008" },
  payoutBtnText: { fontSize: 12, fontWeight: "700" },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 20,
    marginBottom: 12,
  },
  sectionTitle: { color: "#3A3A3C", fontSize: 11, fontWeight: "700", letterSpacing: 1.5 },
  pendingBadge: {
    backgroundColor: "#FF9F0A20",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: "#FF9F0A50",
  },
  pendingBadgeText: { color: "#FF9F0A", fontSize: 11, fontWeight: "700" },

  emptyBox:   { alignItems: "center", paddingVertical: 40 },
  emptyIcon:  { fontSize: 36, marginBottom: 10 },
  emptyTitle: { color: "#636366", fontSize: 15, fontWeight: "600", marginBottom: 4 },
  emptySub:   { color: "#3A3A3C", fontSize: 13, textAlign: "center" },

  loadMoreBtn:  { alignItems: "center", paddingVertical: 18 },
  loadMoreText: { color: "#FF3B30", fontSize: 13, fontWeight: "600" },
});

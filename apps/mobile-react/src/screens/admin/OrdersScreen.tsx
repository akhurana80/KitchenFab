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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Toast } from "../../components/Toast";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { OrderCardSkeleton } from "../../components/Skeleton";
import { OrderDetailSheet } from "../../components/OrderDetailSheet";
import { formatCurrency, orderStatusColor, timeAgo, titleCase, useOperation } from "../../utils";
import { AdminTabParamList } from "../../navigation/types";
import { colors, radius, alpha, type as ty } from "../../theme";
import { Badge, Button, Card, EmptyState, FadeSlideIn, PressableScale, SectionLabel } from "../../components/ui";
import { haptics } from "../../utils/haptics";

const RED   = colors.danger;
const GREEN = colors.success;
const AMBER = colors.warning;
const TEXT2 = colors.sub;
const TEXT3 = colors.borderStrong;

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
    table_confirmed: colors.info,
    deposit_paid:    colors.purple,
    dine_in_arrived: colors.successAlt,
    completed:       colors.success,
  };
  return map[status] ?? orderStatusColor(status === "created" ? "pending" : status);
}

const ORDER_TYPE_META: Record<string, { icon: string; label: string; color: string }> = {
  delivery:      { icon: "🛵", label: "Delivery",  color: colors.warning },
  pickup:        { icon: "🥡", label: "Pickup",    color: colors.successAlt },
  dine_in:       { icon: "🍽️", label: "Dine-In",  color: colors.purple },
  quick_dine_in: { icon: "⚡", label: "Instant Table",  color: colors.warning },
};

const ORDER_TYPE_FILTERS = ["all", "delivery", "pickup", "dine_in", "quick_dine_in"] as const;
type OrderTypeFilter = (typeof ORDER_TYPE_FILTERS)[number];

const PAYOUT_STATUS_COLOR: Record<string, string> = {
  pending:  colors.pending,
  approved: colors.success,
  rejected: colors.danger,
};

const PAGE_SIZE = 50;

// Only show these chips in the filter strip; the rare dine-in ones show in "all"
const VISIBLE_STATUS_FILTERS: StatusFilter[] = [
  "all", "created", "accepted", "preparing", "ready", "picked_up", "delivered", "completed", "cancelled",
];

export function AdminOrdersScreen() {
  const insets = useSafeAreaInsets();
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
        haptics.success();
        Toast.show({
          type: "success",
          text1: action === "approved" ? "Payout approved" : "Payout rejected",
          position: "bottom",
        });
      }
    });
  }

  function renderOrder({ item, index }: { item: Order; index: number }) {
    const sColor  = statusColor(item.status);
    const typeMeta = ORDER_TYPE_META[item.order_type] ?? { icon: "📦", label: titleCase(item.order_type), color: TEXT2 };
    const mins    = item.created_at
      ? Math.floor((Date.now() - new Date(item.created_at).getTime()) / 60000)
      : null;
    const slow    = mins !== null && mins > 10 && ["created", "accepted", "preparing"].includes(item.status);

    return (
      <FadeSlideIn index={index} stagger={40}>
        <PressableScale haptic="light" scaleTo={0.985} onPress={() => setDetailOrderId(item.id)}>
          <Card unpadded style={styles.orderCard}>
            <View style={[styles.orderAccent, { backgroundColor: sColor }]} />
            <View style={styles.orderBody}>
              {/* Top row: ID + slow badge + time */}
              <View style={styles.orderTopRow}>
                <View style={styles.orderIdRow}>
                  <Text style={styles.orderId}>#{item.id.slice(-8).toUpperCase()}</Text>
                  {slow && <Badge label="SLOW" color={AMBER} />}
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
                <Badge label={`${typeMeta.icon} ${typeMeta.label}`} color={typeMeta.color} />
                <Badge label={statusLabel(item.status, item.order_type)} color={sColor} />
                <Text style={styles.orderChevron}>›</Text>
              </View>
            </View>
          </Card>
        </PressableScale>
      </FadeSlideIn>
    );
  }

  function renderPayout({ item }: { item: Payout }) {
    const color     = PAYOUT_STATUS_COLOR[item.status] ?? TEXT2;
    const isPending = item.status === "pending";
    return (
      <Card unpadded style={styles.orderCard}>
        <View style={[styles.orderAccent, { backgroundColor: color }]} />
        <View style={styles.orderBody}>
          <View style={styles.orderTopRow}>
            <Text style={styles.payoutAmount}>{formatCurrency(item.amount_paise)}</Text>
            <Badge status={item.status} color={color} />
          </View>
          <Text style={styles.payoutMeta}>
            {item.phone ?? "—"} · {titleCase(item.role)} · {item.method.toUpperCase()}
            {item.created_at ? ` · ${timeAgo(item.created_at)}` : ""}
          </Text>
          {isPending && (
            <View style={styles.payoutActions}>
              <Button
                title="✓ Approve"
                variant="ghost"
                accent={GREEN}
                size="sm"
                haptic="light"
                onPress={() => Alert.alert("Approve payout?", `Approve ${formatCurrency(item.amount_paise)}?`, [
                  { text: "Cancel", style: "cancel" },
                  { text: "Approve", onPress: () => handlePayoutAction(item.id, "approved") },
                ])}
                containerStyle={{ flex: 1 }}
                style={{ width: "100%" }}
              />
              <Button
                title="✕ Reject"
                variant="danger"
                size="sm"
                haptic="warning"
                onPress={() => Alert.alert("Reject payout?", `Reject ${formatCurrency(item.amount_paise)}?`, [
                  { text: "Cancel", style: "cancel" },
                  { text: "Reject", style: "destructive", onPress: () => handlePayoutAction(item.id, "rejected") },
                ])}
                containerStyle={{ flex: 1 }}
                style={{ width: "100%" }}
              />
            </View>
          )}
        </View>
      </Card>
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
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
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
              placeholderTextColor={colors.muted}
              returnKeyType="search"
              autoCapitalize="none"
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => { haptics.light(); onSearchChange(""); }}>
                <Text style={styles.clearText}>✕</Text>
              </Pressable>
            )}
          </View>

          {/* Order type filter: All | Delivery | Pickup | Dine-In */}
          <View style={styles.typeFilterRow}>
            {ORDER_TYPE_FILTERS.map(t => {
              const active = orderTypeFilter === t;
              const meta   = t === "all" ? null : ORDER_TYPE_META[t];
              const color  = meta?.color ?? RED;
              return (
                <PressableScale
                  key={t}
                  haptic="selection"
                  scaleTo={0.94}
                  containerStyle={{ flex: 1 }}
                  style={[styles.typeChip, active && { backgroundColor: alpha(color, "18"), borderColor: color }]}
                  onPress={() => setOrderTypeFilter(t)}
                >
                  {meta && <Text style={styles.typeChipIcon}>{meta.icon}</Text>}
                  <Text style={[styles.typeChipText, active && { color }]}>
                    {t === "all" ? "All Types" : meta!.label}
                  </Text>
                </PressableScale>
              );
            })}
          </View>

          {/* Status filter strip */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterStrip} contentContainerStyle={{ paddingRight: 16 }}>
            {VISIBLE_STATUS_FILTERS.map(f => {
              const active = filter === f;
              const color  = f === "all" ? RED : statusColor(f);
              return (
                <PressableScale
                  key={f}
                  haptic="selection"
                  scaleTo={0.94}
                  style={[styles.chip, active && { backgroundColor: alpha(color, "1A"), borderColor: color }]}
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
                </PressableScale>
              );
            })}
          </ScrollView>

          {/* Stats line */}
          <View style={styles.statsBar}>
            {loading && !refreshing
              ? <ActivityIndicator size="small" color={RED} />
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
          <EmptyState
            emoji="📋"
            title="No orders found"
            subtitle={searchQuery.trim()
              ? "Try a different search."
              : filter !== "all" || orderTypeFilter !== "all"
                ? "No orders match the current filters."
                : "No orders in the system yet."}
            tint={RED}
          />
        )
      }
      ListFooterComponent={
        <>
          {page < totalPages && (
            <Pressable style={styles.loadMoreBtn} onPress={() => { haptics.light(); void loadMore(); }} disabled={loadingMore}>
              {loadingMore
                ? <ActivityIndicator color={RED} />
                : <Text style={styles.loadMoreText}>Load more · {total - orders.length} remaining</Text>
              }
            </Pressable>
          )}

          {/* Payouts section */}
          <View style={styles.sectionHeader}>
            <SectionLabel style={{ marginBottom: 0 }}>Payouts</SectionLabel>
            {pendingPayouts.length > 0 && (
              <Badge label={`${pendingPayouts.length} pending`} color={AMBER} />
            )}
          </View>

          {payouts.length === 0 && !loading ? (
            <EmptyState emoji="✅" title="No payouts yet" tint={GREEN} />
          ) : (
            payouts.slice(0, payoutsLimit).map(item => (
              <React.Fragment key={item.id}>{renderPayout({ item })}</React.Fragment>
            ))
          )}

          {payouts.length > payoutsLimit && (
            <Pressable style={styles.loadMoreBtn} onPress={() => { haptics.light(); setPayoutsLimit(l => l + 20); }}>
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
  container: { flex: 1, backgroundColor: colors.bg },
  content:   { paddingTop: 16, paddingHorizontal: 16, paddingBottom: 8 },

  urgentBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: alpha(AMBER, "15"),
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: alpha(AMBER, "40"),
    padding: 12,
    marginBottom: 12,
    gap: 8,
  },
  urgentIcon: { fontSize: 16 },
  urgentText: { flex: 1, color: AMBER, fontSize: 13, fontWeight: "600" },
  urgentDot:  { width: 8, height: 8, borderRadius: 4, backgroundColor: AMBER },

  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    marginBottom: 12,
    gap: 8,
  },
  searchMagnifier: { fontSize: 16, color: TEXT3 },
  searchInput:     { flex: 1, color: colors.text, fontSize: 14, paddingVertical: 13 },
  clearText:       { color: TEXT3, fontSize: 16, paddingLeft: 4 },

  // Order type filter row
  typeFilterRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 10,
  },
  typeChip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 4,
  },
  typeChipIcon: { fontSize: 13 },
  typeChipText: { color: TEXT3, fontSize: 11, fontWeight: "700" },

  filterStrip: { marginBottom: 10 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginRight: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 5,
  },
  chipText:      { color: colors.text, fontSize: 12, fontWeight: "600" },
  chipCount: {
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  chipCountText: { fontSize: 10, fontWeight: "700" },

  statsBar:  { marginBottom: 14, height: 20, justifyContent: "center" },
  statsText: { ...ty.caption, color: colors.muted },

  orderCard: {
    flexDirection: "row",
    marginBottom: 8,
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
  orderId:     { color: colors.text, fontSize: 13, fontWeight: "800", letterSpacing: 0.5 },
  orderTime:   { color: colors.muted, fontSize: 11 },

  orderMidRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  restaurantName: { color: TEXT2, fontSize: 13, marginRight: 8 },
  customerName:   { color: colors.text, fontSize: 13, fontWeight: "700", marginTop: 2 },
  orderAmount:    { color: GREEN, fontSize: 14, fontWeight: "800", fontVariant: ["tabular-nums"] },

  orderBadgeRow: { flexDirection: "row", gap: 6, alignItems: "center" },
  orderChevron: { color: TEXT3, fontSize: 16, marginLeft: "auto" },

  payoutAmount: { color: colors.text, fontSize: 16, fontWeight: "800", letterSpacing: -0.3, fontVariant: ["tabular-nums"] },
  payoutMeta:   { color: colors.muted, fontSize: 12, marginTop: 4, marginBottom: 10 },
  payoutActions: { flexDirection: "row", gap: 8 },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 20,
    marginBottom: 12,
  },

  loadMoreBtn:  { alignItems: "center", paddingVertical: 18 },
  loadMoreText: { color: RED, fontSize: 13, fontWeight: "600" },
});

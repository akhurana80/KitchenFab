import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { AdminDashboard } from "../../types";
import { formatCurrency, useOperation } from "../../utils";

const BG = "#0A0A0A";
const CARD = "#141414";
const BORDER = "#1E1E1E";
const RED = "#FF3B30";
const GREEN = "#34C759";
const AMBER = "#FF9F0A";
const BLUE = "#0A84FF";
const PURPLE = "#BF5AF2";
const TEAL = "#32D74B";
const TEXT = "#FFFFFF";
const TEXT2 = "#8E8E93";
const TEXT3 = "#48484A";

const STATUS_COLOR: Record<string, string> = {
  pending: AMBER,
  accepted: BLUE,
  preparing: PURPLE,
  ready: TEAL,
  picked_up: "#0A84FF",
  out_for_delivery: GREEN,
  delivered: GREEN,
  cancelled: RED,
  refunded: "#FF6B6B",
};

function LiveDot() {
  const anim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 0.2, duration: 900, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 1, duration: 900, useNativeDriver: true }),
      ])
    ).start();
  }, [anim]);
  return <Animated.View style={[styles.liveDot, { opacity: anim }]} />;
}

function HeroCard({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <View style={[styles.heroCard, color && { borderColor: color + "40" }]}>
      <Text style={[styles.heroValue, color && { color }]}>{value}</Text>
      <Text style={styles.heroLabel}>{label}</Text>
      {sub ? <Text style={styles.heroSub}>{sub}</Text> : null}
    </View>
  );
}

export function AdminDashboardScreen() {
  const { token } = useAuth();
  const { run } = useOperation();

  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefresh, setLastRefresh] = useState(new Date());
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setError(null);
    try {
      const result = await run("Loading dashboard", () => api.adminDashboard(token));
      if (result) {
        setDashboard(result);
        setLastRefresh(new Date());
      } else if (!silent) {
        setError("Could not load dashboard.");
      }
    } catch (e) {
      if (!silent) setError(e instanceof Error ? e.message : "Failed to load.");
    }
  }, [token, run]);

  useEffect(() => { void load(); }, [load]);

  // Auto-refresh every 30s
  useEffect(() => {
    const id = setInterval(() => { void load(true); }, 30000);
    return () => clearInterval(id);
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  if (!dashboard && error) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyIcon}>⚠️</Text>
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={styles.retryBtn} onPress={() => load()}>
          <Text style={styles.retryBtnText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  const activeStatuses = ["accepted", "preparing", "ready", "picked_up", "out_for_delivery"];
  const activeOrders = dashboard
    ? dashboard.ordersByStatus.filter(r => activeStatuses.includes(r.status)).reduce((s, r) => s + r.count, 0)
    : 0;
  const pendingOrders = dashboard
    ? (dashboard.ordersByStatus.find(r => r.status === "pending")?.count ?? 0)
    : 0;

  const lastRefreshLabel = (() => {
    const mins = Math.floor((Date.now() - lastRefresh.getTime()) / 60000);
    if (mins < 1) return "just now";
    return `${mins}m ago`;
  })();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
    >
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.heading}>Platform Overview</Text>
          <View style={styles.liveRow}>
            <LiveDot />
            <Text style={styles.liveTxt}>Live · Updated {lastRefreshLabel}</Text>
          </View>
        </View>
      </View>

      {/* Hero metrics */}
      <View style={styles.heroRow}>
        <HeroCard
          label="GMV Today"
          value={dashboard ? formatCurrency(dashboard.revenuePaise) : "—"}
          color={GREEN}
        />
        <HeroCard
          label="Active Orders"
          value={dashboard ? String(activeOrders) : "—"}
          sub={pendingOrders > 0 ? `${pendingOrders} pending` : undefined}
          color={activeOrders > 0 ? AMBER : TEXT2}
        />
        <HeroCard
          label="Users"
          value={dashboard ? String(dashboard.users) : "—"}
        />
      </View>

      {/* Pending alert */}
      {pendingOrders > 0 && (
        <View style={styles.alertBanner}>
          <Text style={styles.alertDot}>●</Text>
          <Text style={styles.alertText}>
            {pendingOrders} order{pendingOrders > 1 ? "s" : ""} waiting for restaurant acceptance
          </Text>
        </View>
      )}

      {/* Order pipeline */}
      <Text style={styles.sectionLabel}>Order Pipeline</Text>
      <View style={styles.pipelineGrid}>
        {dashboard?.ordersByStatus
          .filter(r => r.count > 0)
          .sort((a, b) => b.count - a.count)
          .map(row => {
            const color = STATUS_COLOR[row.status] ?? TEXT3;
            return (
              <View key={row.status} style={[styles.pipelineCard, { borderTopColor: color, borderTopWidth: 2 }]}>
                <Text style={[styles.pipelineCount, { color }]}>{row.count}</Text>
                <Text style={styles.pipelineStatus}>{row.status.replace(/_/g, " ")}</Text>
              </View>
            );
          })}
      </View>

      {/* Payments */}
      {dashboard && dashboard.payments.length > 0 && (
        <>
          <Text style={styles.sectionLabel}>Payments</Text>
          <View style={styles.card}>
            {dashboard.payments.map((p, i) => (
              <View key={i} style={[styles.tableRow, i === dashboard.payments.length - 1 && { borderBottomWidth: 0 }]}>
                <View style={styles.tableLeft}>
                  <Text style={styles.tableProvider}>{p.provider.toUpperCase()}</Text>
                  <Text style={styles.tableStatus}>{p.status}</Text>
                </View>
                <Text style={styles.tableCount}>{p.count}</Text>
              </View>
            ))}
          </View>
        </>
      )}

      {/* Recent orders */}
      <Text style={styles.sectionLabel}>Recent Orders</Text>
      {dashboard?.recentOrders.length === 0 && (
        <View style={styles.emptyBox}>
          <Text style={styles.emptySub}>No orders yet.</Text>
        </View>
      )}
      {dashboard?.recentOrders.map(order => {
        const color = STATUS_COLOR[order.status] ?? TEXT3;
        const mins = order.created_at
          ? Math.floor((Date.now() - new Date(order.created_at).getTime()) / 60000)
          : null;
        return (
          <View key={order.id} style={styles.orderCard}>
            <View style={[styles.orderAccent, { backgroundColor: color }]} />
            <View style={styles.orderBody}>
              <View style={styles.orderTopRow}>
                <Text style={styles.orderId}>#{order.id.slice(-6).toUpperCase()}</Text>
                <Text style={styles.orderAmount}>{formatCurrency(order.total_paise)}</Text>
              </View>
              <View style={styles.orderBottomRow}>
                <Text style={styles.orderRestaurant} numberOfLines={1}>{order.restaurant_name}</Text>
                <View style={styles.orderMeta}>
                  {mins !== null && <Text style={styles.orderTime}>{mins < 1 ? "just now" : `${mins}m ago`}</Text>}
                  <View style={[styles.statusChip, { backgroundColor: color + "20" }]}>
                    <Text style={[styles.statusChipText, { color }]}>{order.status.replace(/_/g, " ")}</Text>
                  </View>
                </View>
              </View>
            </View>
          </View>
        );
      })}

      {!dashboard && (
        <View style={styles.skeleton}>
          {Array.from({ length: 5 }).map((_, i) => (
            <View key={i} style={styles.skeletonRow} />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  content: { padding: 16, paddingBottom: 48 },
  centered: { flex: 1, backgroundColor: BG, justifyContent: "center", alignItems: "center", padding: 32 },

  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 },
  heading: { color: TEXT, fontSize: 24, fontWeight: "800", letterSpacing: -0.5 },
  liveRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: GREEN },
  liveTxt: { color: TEXT2, fontSize: 12 },

  heroRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  heroCard: { flex: 1, backgroundColor: CARD, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: BORDER },
  heroValue: { color: TEXT, fontSize: 18, fontWeight: "800", letterSpacing: -0.5 },
  heroLabel: { color: TEXT2, fontSize: 10, marginTop: 2, fontWeight: "600" },
  heroSub: { color: AMBER, fontSize: 10, marginTop: 2, fontWeight: "600" },

  alertBanner: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: AMBER + "15", borderRadius: 10, padding: 12, marginBottom: 16, borderWidth: 1, borderColor: AMBER + "40" },
  alertDot: { color: AMBER, fontSize: 10 },
  alertText: { color: AMBER, fontSize: 13, fontWeight: "600", flex: 1 },

  sectionLabel: { color: TEXT3, fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 10, marginTop: 4 },

  pipelineGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 20 },
  pipelineCard: { backgroundColor: CARD, borderRadius: 10, padding: 12, minWidth: 80, borderWidth: 1, borderColor: BORDER, alignItems: "center" },
  pipelineCount: { fontSize: 22, fontWeight: "800" },
  pipelineStatus: { color: TEXT2, fontSize: 10, fontWeight: "600", marginTop: 2, textAlign: "center" },

  card: { backgroundColor: CARD, borderRadius: 14, marginBottom: 20, borderWidth: 1, borderColor: BORDER, overflow: "hidden" },
  tableRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: BORDER },
  tableLeft: { flex: 1 },
  tableProvider: { color: TEXT, fontSize: 13, fontWeight: "700" },
  tableStatus: { color: TEXT2, fontSize: 11, marginTop: 1 },
  tableCount: { color: TEXT, fontSize: 16, fontWeight: "800" },

  orderCard: { flexDirection: "row", backgroundColor: CARD, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: BORDER, overflow: "hidden" },
  orderAccent: { width: 3 },
  orderBody: { flex: 1, padding: 12 },
  orderTopRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  orderBottomRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  orderId: { color: TEXT, fontSize: 13, fontWeight: "800" },
  orderAmount: { color: TEXT, fontSize: 13, fontWeight: "700" },
  orderRestaurant: { color: TEXT2, fontSize: 12, flex: 1, marginRight: 8 },
  orderMeta: { flexDirection: "row", alignItems: "center", gap: 6 },
  orderTime: { color: TEXT3, fontSize: 10 },
  statusChip: { borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 },
  statusChipText: { fontSize: 9, fontWeight: "700", textTransform: "uppercase" },

  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyBox: { alignItems: "center", paddingVertical: 20 },
  emptySub: { color: TEXT2, fontSize: 13 },
  errorText: { color: TEXT2, fontSize: 14, textAlign: "center", marginBottom: 16 },
  retryBtn: { backgroundColor: RED, borderRadius: 10, paddingHorizontal: 24, paddingVertical: 10 },
  retryBtnText: { color: TEXT, fontWeight: "700", fontSize: 14 },

  skeleton: { gap: 8 },
  skeletonRow: { height: 70, backgroundColor: CARD, borderRadius: 12, borderWidth: 1, borderColor: BORDER },
});

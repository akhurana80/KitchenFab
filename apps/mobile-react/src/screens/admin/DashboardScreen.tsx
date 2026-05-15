import React, { useCallback, useEffect, useState, useRef } from "react";
import {
  ActivityIndicator,
  FlatList,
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
import { formatCurrency, orderStatusColor, TEAL, titleCase, useOperation } from "../../utils";

export function AdminDashboardScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await run("Loading dashboard", () => api.adminDashboard(token));
      if (result) setDashboard(result);
      else setError("Could not load dashboard data.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load dashboard.");
    }
  }, [token, run]);

  useEffect(() => { void load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  if (!dashboard && loading) {
    return <View style={styles.centered}><ActivityIndicator color="#E23744" size="large" /></View>;
  }

  if (!dashboard && error) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={styles.retryBtn} onPress={load}>
          <Text style={styles.retryBtnText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#E23744" />}
    >
      <Text style={styles.heading}>Dashboard</Text>

      {dashboard && (
        <>
          {/* Stats strip */}
          <View style={styles.statsStrip}>
            <StatCard label="Users" value={String(dashboard.users)} />
            <StatCard label="Revenue" value={formatCurrency(dashboard.revenuePaise)} />
            <StatCard label="Statuses" value={String(dashboard.ordersByStatus.length)} />
          </View>

          {/* Orders by status */}
          <Text style={styles.sectionLabel}>Orders by Status</Text>
          <View style={styles.card}>
            {dashboard.ordersByStatus.map(row => (
              <View key={row.status} style={styles.tableRow}>
                <View style={[styles.dot, { backgroundColor: orderStatusColor(row.status) }]} />
                <Text style={styles.tableLabel}>{titleCase(row.status)}</Text>
                <Text style={styles.tableValue}>{row.count}</Text>
              </View>
            ))}
          </View>

          {/* Payment providers */}
          <Text style={styles.sectionLabel}>Payments</Text>
          <View style={styles.card}>
            {dashboard.payments.map((p, i) => (
              <View key={i} style={styles.tableRow}>
                <Text style={styles.tableLabel}>{p.provider} · {titleCase(p.status)}</Text>
                <Text style={styles.tableValue}>{p.count}</Text>
              </View>
            ))}
          </View>

          {/* Recent orders */}
          <Text style={styles.sectionLabel}>Recent Orders</Text>
          {dashboard.recentOrders.map(order => (
            <Pressable key={order.id} style={styles.orderCard}>
              <View style={styles.orderRow}>
                <Text style={styles.orderId}>#{order.id.slice(-8).toUpperCase()}</Text>
                <View style={[styles.badge, { backgroundColor: orderStatusColor(order.status) }]}>
                  <Text style={styles.badgeText}>{titleCase(order.status)}</Text>
                </View>
              </View>
              <View style={styles.orderRow}>
                <Text style={styles.orderRestaurant}>{order.restaurant_name}</Text>
                <Text style={styles.orderAmount}>{formatCurrency(order.total_paise)}</Text>
              </View>
            </Pressable>
          ))}
        </>
      )}
    </ScrollView>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f" },
  content: { padding: 16, paddingBottom: 40 },
  centered: { flex: 1, backgroundColor: "#0f0f0f", justifyContent: "center", alignItems: "center", padding: 24 },
  errorText: { color: "#888", fontSize: 14, textAlign: "center", marginBottom: 16 },
  retryBtn: { backgroundColor: "#E23744", borderRadius: 8, paddingHorizontal: 24, paddingVertical: 10 },
  retryBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  heading: { color: "#fff", fontSize: 22, fontWeight: "800", marginBottom: 16 },
  statsStrip: { flexDirection: "row", gap: 10, marginBottom: 20 },
  statCard: {
    flex: 1,
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  statValue: { color: "#fff", fontSize: 18, fontWeight: "800", marginBottom: 2 },
  statLabel: { color: "#888", fontSize: 11 },
  sectionLabel: { color: "#888", fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1, marginBottom: 8, marginTop: 4 },
  card: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#2a2a2a",
  },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  tableLabel: { flex: 1, color: "#ccc", fontSize: 14 },
  tableValue: { color: "#fff", fontSize: 14, fontWeight: "700" },
  orderCard: {
    backgroundColor: "#1a1a1a",
    borderRadius: 10,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  orderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  orderId: { color: "#fff", fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  orderRestaurant: { color: "#888", fontSize: 13, flex: 1 },
  orderAmount: { color: "#E23744", fontSize: 13, fontWeight: "700" },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "600" },
});

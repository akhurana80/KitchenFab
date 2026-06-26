import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { Toast } from "../../components/Toast";
import { colors, radius } from "../../theme";
import { Badge, Button, Card, EmptyState, PressableScale, SectionLabel } from "../../components/ui";
import { formatCurrency, orderStatusColor, titleCase } from "../../utils";

type FleetOrder = {
  id: string;
  status: string;
  restaurant_name?: string | null;
  driver_id?: string | null;
  driver_name?: string | null;
  driver_phone?: string | null;
  total_paise?: number;
  customer_name?: string | null;
};
type Driver = { id: string; name: string | null; phone: string | null };

const notify = (text1: string, type: "success" | "error" | "info") => Toast.show({ text1, type });

export function FleetScreen() {
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const [orders, setOrders] = useState<FleetOrder[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [o, d] = await Promise.all([api.deliveryAdminOrders(token), api.deliveryDrivers(token)]);
      setOrders((o ?? []) as FleetOrder[]);
      setDrivers((d ?? []) as Driver[]);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Failed to load fleet", "error");
    }
  }, [token]);

  useEffect(() => { load().finally(() => setLoading(false)); }, [load]);
  const onRefresh = useCallback(() => { setRefreshing(true); load().finally(() => setRefreshing(false)); }, [load]);

  async function assign(orderId: string, driverId: string) {
    setBusy(orderId);
    try {
      await api.assignDriver(token!, orderId, driverId);
      notify("Driver assigned", "success");
      setExpanded(null);
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Assign failed", "error");
    } finally { setBusy(null); }
  }

  async function autoAssign(orderId: string) {
    setBusy(orderId);
    try {
      await api.assignBestDriver(token!, orderId);
      notify("Best driver auto-assigned", "success");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Auto-assign failed", "error");
    } finally { setBusy(null); }
  }

  // Delivery orders that still need a driver (active, unassigned).
  const needsDriver = orders.filter(o => !o.driver_id && !["delivered", "cancelled", "picked_up"].includes(o.status));
  const assigned = orders.filter(o => o.driver_id && !["delivered", "cancelled"].includes(o.status));

  if (loading) {
    return <View style={[s.center, { paddingTop: insets.top }]}><ActivityIndicator color={colors.teal} /></View>;
  }

  return (
    <View style={[s.root, { paddingTop: insets.top + 8 }]}>
      <Text style={s.title}>Fleet</Text>
      <Text style={s.subtitle}>{needsDriver.length} awaiting driver · {drivers.length} drivers</Text>

      <FlatList
        data={needsDriver}
        keyExtractor={o => o.id}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.teal} />}
        ListHeaderComponent={<SectionLabel line>Needs a driver</SectionLabel>}
        ListEmptyComponent={<EmptyState emoji="🛵" title="All assigned" subtitle="No delivery orders are waiting for a driver." />}
        renderItem={({ item }) => (
          <Card style={s.card}>
            <View style={s.rowBetween}>
              <Text style={s.rest}>{item.restaurant_name ?? "Restaurant"}</Text>
              <Badge label={titleCase(item.status)} color={orderStatusColor(item.status)} size="sm" />
            </View>
            <Text style={s.meta}>#{item.id.slice(-6).toUpperCase()}{item.total_paise != null ? ` · ${formatCurrency(item.total_paise)}` : ""}</Text>

            <View style={s.actions}>
              <Button title="⚡ Auto-assign" size="sm" loading={busy === item.id} onPress={() => autoAssign(item.id)} containerStyle={s.flex1} />
              <Button title={expanded === item.id ? "Hide drivers" : "Assign manually"} size="sm" variant="ghost"
                onPress={() => setExpanded(expanded === item.id ? null : item.id)} containerStyle={s.flex1} />
            </View>

            {expanded === item.id && (
              <View style={s.driverList}>
                {drivers.length === 0 ? (
                  <Text style={s.meta}>No drivers available</Text>
                ) : drivers.map(d => (
                  <PressableScale key={d.id} style={s.driverRow} disabled={busy === item.id} onPress={() => assign(item.id, d.id)}>
                    <Text style={s.driverName}>{d.name ?? "Driver"}</Text>
                    <Text style={s.driverPhone}>{d.phone ?? "—"}</Text>
                  </PressableScale>
                ))}
              </View>
            )}
          </Card>
        )}
        ListFooterComponent={
          assigned.length > 0 ? (
            <View style={{ marginTop: 20 }}>
              <SectionLabel line>In progress ({assigned.length})</SectionLabel>
              {assigned.map(o => (
                <Card key={o.id} style={s.card}>
                  <View style={s.rowBetween}>
                    <Text style={s.rest}>{o.restaurant_name ?? "Restaurant"}</Text>
                    <Badge label={titleCase(o.status)} color={orderStatusColor(o.status)} size="sm" />
                  </View>
                  <Text style={s.meta}>#{o.id.slice(-6).toUpperCase()} · {o.driver_name ?? o.driver_phone ?? "Assigned"}</Text>
                </Card>
              ))}
            </View>
          ) : null
        }
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  title: { fontSize: 26, fontWeight: "800", color: colors.text, paddingHorizontal: 16 },
  subtitle: { fontSize: 13, color: colors.sub, paddingHorizontal: 16, marginTop: 2, marginBottom: 4 },
  card: { marginTop: 10, gap: 6 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rest: { flex: 1, fontSize: 15, fontWeight: "700", color: colors.text },
  meta: { fontSize: 12.5, color: colors.sub },
  actions: { flexDirection: "row", gap: 8, marginTop: 6 },
  flex1: { flex: 1 },
  driverList: { marginTop: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8, gap: 6 },
  driverRow: { flexDirection: "row", justifyContent: "space-between", backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.borderLight, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 10 },
  driverName: { fontSize: 14, fontWeight: "600", color: colors.text },
  driverPhone: { fontSize: 13, color: colors.sub },
});

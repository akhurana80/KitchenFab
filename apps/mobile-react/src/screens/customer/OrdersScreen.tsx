import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { fmtDate, formatCurrency, orderStatusColor, useOperation } from "../../utils";
import { CustomerOrderSkeleton } from "../../components/Skeleton";
import { OrderDetailSheet } from "../../components/OrderDetailSheet";
import { Toast } from "../../components/Toast";
import { colors, roleAccent, type as t } from "../../theme";
import { Badge, Button, Card, EmptyState, FadeSlideIn, PressableScale } from "../../components/ui";
import { haptics } from "../../utils/haptics";

const ACCENT = roleAccent.customer;
const TEXT2 = colors.sub;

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
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);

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
            if (order) {
              haptics.success();
              Toast.show({
                type: "success",
                text1: "Order placed!",
                text2: `New order #${order.id.slice(-8).toUpperCase()}`,
                position: "bottom",
              });
            }
            await load();
          });
        },
      },
    ]);
  }

  function renderOrder({ item, index }: { item: Order; index: number }) {
    const statusColor = orderStatusColor(item.status);
    return (
      <FadeSlideIn index={index}>
        <PressableScale haptic="light" scaleTo={0.98} onPress={() => setDetailOrderId(item.id)}>
          <Card accent={statusColor} style={styles.card}>
            <View style={styles.cardRow}>
              <Text style={styles.orderId}>#{item.id.slice(-8).toUpperCase()}</Text>
              <View style={styles.cardRowRight}>
                <Badge status={item.status} />
                <Text style={styles.chevron}>›</Text>
              </View>
            </View>
            <Text style={styles.restaurant}>{item.restaurant_name}</Text>
            <View style={styles.cardRow}>
              <Text style={styles.date}>{fmtDate(item.created_at)}</Text>
              <Text style={styles.amount}>{formatCurrency(item.total_paise)}</Text>
            </View>
            {["delivered", "cancelled"].includes(item.status) && (
              <Button
                title="Reorder"
                variant="ghost"
                accent={colors.info}
                size="sm"
                haptic="light"
                onPress={() => handleReorder(item.id)}
                style={styles.reorderBtn}
                containerStyle={{ marginTop: 10 }}
              />
            )}
          </Card>
        </PressableScale>
      </FadeSlideIn>
    );
  }

  return (
    <>
    <OrderDetailSheet
      orderId={detailOrderId}
      hint={detailOrderId ? (() => { const o = orders.find(x => x.id === detailOrderId); return o ? { restaurant_name: o.restaurant_name, total_paise: o.total_paise, status: o.status } : undefined; })() : undefined}
      onClose={() => setDetailOrderId(null)}
    />
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={ACCENT} />}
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
          <EmptyState
            icon="receipt-outline"
            title="No orders yet"
            subtitle="Your orders will show up here once you place one."
            tint={ACCENT}
          />
        )
      }
      ListFooterComponent={
        orders.length > limit ? (
          <Button
            title="Load more"
            variant="ghost"
            accent={ACCENT}
            size="sm"
            haptic="light"
            onPress={() => setLimit(l => l + 20)}
            containerStyle={styles.moreBtn}
          />
        ) : null
      }
    />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingBottom: 40 },
  heading: { ...t.title, marginBottom: 16 },
  card: { padding: 14, marginBottom: 10 },
  cardRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  cardRowRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  orderId: { color: colors.text, fontSize: 14, fontWeight: "700" },
  restaurant: { color: TEXT2, fontSize: 13, marginBottom: 6 },
  date: { color: colors.muted, fontSize: 12 },
  amount: { color: ACCENT, fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] },
  chevron: { color: colors.faint, fontSize: 18 },
  reorderBtn: { width: "100%" },
  moreBtn: { alignItems: "center", paddingVertical: 12 },
});

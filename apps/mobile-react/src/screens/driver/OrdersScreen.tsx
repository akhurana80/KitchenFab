import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Location from "expo-location";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { DriverOrder, WalletSummary } from "../../types";
import { formatCurrency, useOperation } from "../../utils";
import { DriverOrderSkeleton, DriverIncentiveSkeleton } from "../../components/Skeleton";
import { Toast } from "../../components/Toast";

const BG = "#0A0A0A";
const CARD = "#141414";
const BORDER = "#1E1E1E";
const RED = "#FF3B30";
const GREEN = "#34C759";
const AMBER = "#FF9F0A";
const TEAL = "#32D74B";
const BLUE = "#0A84FF";
const TEXT = "#FFFFFF";
const TEXT2 = "#8E8E93";
const TEXT3 = "#48484A";

type Incentive = { id: string; title: string; target_deliveries: number; reward_paise: number; status: string };

const DELIVERY_STEPS = ["Accepted", "Picked Up", "En Route", "Delivered"];

function stepIndex(status: string): number {
  if (status === "accepted")         return 0;
  if (status === "picked_up")        return 1;
  if (status === "out_for_delivery") return 2;
  if (status === "delivered")        return 3;
  return 0;
}

function PulsingDot({ color }: { color: string }) {
  const anim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 0.2, duration: 600, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 1, duration: 600, useNativeDriver: true }),
      ])
    ).start();
  }, [anim]);
  return <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: color, opacity: anim }]} />;
}

function DeliveryProgress({ status }: { status: string }) {
  const current = stepIndex(status);
  return (
    <View style={styles.progressRow}>
      {DELIVERY_STEPS.map((step, i) => (
        <React.Fragment key={step}>
          <View style={styles.progressStep}>
            <View style={[styles.progressCircle, i <= current && styles.progressCircleActive]}>
              {i < current
                ? <Text style={styles.progressTick}>✓</Text>
                : i === current
                  ? <PulsingDot color={BG} />
                  : null}
            </View>
            <Text style={[styles.progressLabel, i <= current && styles.progressLabelActive]}>{step}</Text>
          </View>
          {i < DELIVERY_STEPS.length - 1 && (
            <View style={[styles.progressLine, i < current && styles.progressLineActive]} />
          )}
        </React.Fragment>
      ))}
    </View>
  );
}

export function DriverOrdersScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [orders, setOrders] = useState<DriverOrder[]>([]);
  const [incentives, setIncentives] = useState<Incentive[]>([]);
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [incentivesLimit, setIncentivesLimit] = useState(5);

  const activeOrder = orders.find(o => ["accepted", "picked_up", "out_for_delivery"].includes(o.status));
  const available = orders.filter(o => o.status === "pending");

  const load = useCallback(async () => {
    const [ordersRes, incentivesRes, walletRes] = await Promise.allSettled([
      api.availableDeliveryOrders(token),
      api.driverIncentives(token),
      api.walletSummary(token),
    ]);
    if (ordersRes.status === "fulfilled" && ordersRes.value) setOrders(ordersRes.value);
    if (incentivesRes.status === "fulfilled" && incentivesRes.value) setIncentives(incentivesRes.value);
    if (walletRes.status === "fulfilled" && walletRes.value) setWallet(walletRes.value);
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  async function shareLocation(orderId: string) {
    await run("Sharing location", async () => {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") throw new Error("Location permission denied.");
      const pos = await Location.getCurrentPositionAsync({});
      await api.sendDriverLocation(token, orderId, pos.coords.latitude, pos.coords.longitude);
      Toast.show({ type: "success", text1: "Location shared", position: "bottom" });
    });
  }

  async function markPickedUp(orderId: string) {
    await run("Marking picked up", async () => {
      await api.updateOrderStatus(token, orderId, "picked_up");
      Toast.show({ type: "success", text1: "Marked as picked up", position: "bottom" });
      await load();
    });
  }

  async function markDelivered(orderId: string) {
    Alert.alert("Confirm delivery", "Confirm you've handed over the order?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delivered ✓", onPress: async () => {
        await run("Marking delivered", async () => {
          await api.updateOrderStatus(token, orderId, "delivered");
          Toast.show({ type: "success", text1: "Delivery complete! 🎉", position: "bottom" });
          await load();
        });
      }},
    ]);
  }

  async function acceptOrder(orderId: string) {
    await run("Accepting", async () => {
      await api.acceptDeliveryOrder(token, orderId);
      Toast.show({ type: "success", text1: "Order accepted", position: "bottom" });
      await load();
    });
  }

  const todayDeliveries = wallet ? parseInt(wallet.earnings.deliveries, 10) || 0 : 0;
  const todayEarnings = wallet ? parseInt(wallet.earnings.earned_paise, 10) || 0 : 0;

  function renderActiveOrder() {
    if (!activeOrder) return null;
    return (
      <View style={[styles.card, { borderColor: GREEN + "60", borderWidth: 1.5 }]}>
        <View style={styles.activeHeader}>
          <View style={styles.activeHeaderLeft}>
            <PulsingDot color={GREEN} />
            <Text style={styles.activeTitle}>Active Delivery</Text>
          </View>
          <Text style={styles.activeAmount}>{formatCurrency(activeOrder.total_paise)}</Text>
        </View>

        <DeliveryProgress status={activeOrder.status} />

        <View style={styles.addressBlock}>
          <View style={styles.addressRow}>
            <View style={[styles.addressDot, { backgroundColor: AMBER }]} />
            <View style={styles.addressText}>
              <Text style={styles.addressLabel}>PICK UP</Text>
              <Text style={styles.addressValue}>{activeOrder.restaurant_name}</Text>
              <Text style={styles.addressSub}>{activeOrder.restaurant_address}</Text>
            </View>
          </View>
          <View style={[styles.addressLine, { backgroundColor: BORDER }]} />
          <View style={styles.addressRow}>
            <View style={[styles.addressDot, { backgroundColor: GREEN }]} />
            <View style={styles.addressText}>
              <Text style={styles.addressLabel}>DROP OFF</Text>
              <Text style={styles.addressValue}>{activeOrder.delivery_address}</Text>
            </View>
          </View>
        </View>

        <View style={styles.actionRow}>
          <Pressable style={[styles.btn, { backgroundColor: CARD, borderWidth: 1, borderColor: BORDER, flex: 0.9 }]}
            onPress={() => shareLocation(activeOrder.id)}>
            <Text style={[styles.btnText, { color: TEXT2 }]}>📍  Share Location</Text>
          </Pressable>
          {activeOrder.status === "accepted" && (
            <Pressable style={[styles.btn, { backgroundColor: AMBER + "20", borderWidth: 1, borderColor: AMBER + "60" }]}
              onPress={() => markPickedUp(activeOrder.id)}>
              <Text style={[styles.btnText, { color: AMBER }]}>Picked Up ✓</Text>
            </Pressable>
          )}
          {activeOrder.status === "picked_up" && (
            <Pressable style={[styles.btn, { backgroundColor: BLUE + "20", borderWidth: 1, borderColor: BLUE + "60" }]}
              onPress={async () => {
                await run("Marking en route", async () => {
                  await api.updateOrderStatus(token, activeOrder.id, "out_for_delivery");
                  await load();
                });
              }}>
              <Text style={[styles.btnText, { color: BLUE }]}>En Route ✓</Text>
            </Pressable>
          )}
          {activeOrder.status === "out_for_delivery" && (
            <Pressable style={[styles.btn, { backgroundColor: GREEN + "20", borderWidth: 1, borderColor: GREEN + "60" }]}
              onPress={() => markDelivered(activeOrder.id)}>
              <Text style={[styles.btnText, { color: GREEN }]}>Delivered ✓</Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  }

  function renderOrder({ item }: { item: DriverOrder }) {
    const estimatedEarning = Math.round(item.total_paise * 0.1);
    return (
      <View style={styles.availableCard}>
        <View style={styles.availableHeader}>
          <View style={styles.availableHeaderLeft}>
            <View style={styles.newBadge}>
              <Text style={styles.newBadgeText}>NEW</Text>
            </View>
            <Text style={styles.availableRestaurant} numberOfLines={1}>{item.restaurant_name}</Text>
          </View>
          <Text style={styles.availableEarning}>+{formatCurrency(estimatedEarning)}</Text>
        </View>
        <Text style={styles.availableAddress} numberOfLines={1}>→ {item.delivery_address}</Text>
        <Pressable style={styles.acceptBtn} onPress={() => acceptOrder(item.id)}>
          <Text style={styles.acceptBtnText}>Accept Delivery</Text>
        </Pressable>
      </View>
    );
  }

  function renderIncentive({ item }: { item: Incentive }) {
    const isActive = item.status === "active";
    return (
      <View style={[styles.incentiveCard, isActive && { borderColor: TEAL + "50" }]}>
        <View style={styles.incentiveHeader}>
          <Text style={styles.incentiveTitle}>{item.title}</Text>
          <Text style={styles.incentiveReward}>{formatCurrency(item.reward_paise)}</Text>
        </View>
        <Text style={styles.incentiveSub}>
          Complete {item.target_deliveries} deliveries to earn this reward
        </Text>
        <View style={[styles.incentiveChip, { backgroundColor: isActive ? TEAL + "20" : TEXT3 + "30" }]}>
          <Text style={[styles.incentiveChipText, { color: isActive ? TEAL : TEXT2 }]}>
            {isActive ? "● Active" : "Completed"}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
      ListHeaderComponent={
        <>
          {/* Today's stats */}
          <View style={styles.statsRow}>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{todayDeliveries}</Text>
              <Text style={styles.statLabel}>Today's Deliveries</Text>
            </View>
            <View style={[styles.statCard, { borderColor: GREEN + "40" }]}>
              <Text style={[styles.statValue, { color: GREEN }]}>{formatCurrency(todayEarnings)}</Text>
              <Text style={styles.statLabel}>Today's Earnings</Text>
            </View>
          </View>

          {renderActiveOrder()}

          {/* Available orders header */}
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionLabel}>Available Orders</Text>
            {available.length > 0 && (
              <View style={styles.countBadge}>
                <PulsingDot color={RED} />
                <Text style={styles.countBadgeText}>{available.length}</Text>
              </View>
            )}
          </View>

          {loading && !refreshing && available.length === 0 && (
            <View>{Array.from({ length: 3 }).map((_, i) => <DriverOrderSkeleton key={i} />)}</View>
          )}
          {available.length === 0 && !loading && (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyIcon}>🛵</Text>
              <Text style={styles.emptyTitle}>No orders nearby</Text>
              <Text style={styles.emptySub}>Stay online — orders will appear here.</Text>
            </View>
          )}
        </>
      }
      data={available}
      keyExtractor={item => item.id}
      renderItem={renderOrder}
      ListFooterComponent={
        <>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionLabel}>Incentives</Text>
          </View>
          {loading && !refreshing && incentives.length === 0 && (
            <View>{Array.from({ length: 2 }).map((_, i) => <DriverIncentiveSkeleton key={i} />)}</View>
          )}
          {incentives.length === 0 && !loading && (
            <View style={styles.emptyBox}>
              <Text style={styles.emptySub}>No active incentives right now.</Text>
            </View>
          )}
          {incentives.slice(0, incentivesLimit).map(item => (
            <React.Fragment key={item.id}>
              {renderIncentive({ item })}
            </React.Fragment>
          ))}
          {incentives.length > incentivesLimit && (
            <Pressable style={styles.moreBtn} onPress={() => setIncentivesLimit(l => l + 5)}>
              <Text style={styles.moreBtnText}>Load more</Text>
            </Pressable>
          )}
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  content: { padding: 16, paddingBottom: 40 },

  statsRow: { flexDirection: "row", gap: 10, marginBottom: 16 },
  statCard: { flex: 1, backgroundColor: CARD, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: BORDER },
  statValue: { color: TEXT, fontSize: 22, fontWeight: "800", letterSpacing: -0.5 },
  statLabel: { color: TEXT2, fontSize: 11, marginTop: 2 },

  card: { backgroundColor: CARD, borderRadius: 14, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: BORDER },
  activeHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 },
  activeHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  activeTitle: { color: GREEN, fontSize: 13, fontWeight: "700", letterSpacing: 0.5 },
  activeAmount: { color: TEXT, fontSize: 17, fontWeight: "800" },

  progressRow: { flexDirection: "row", alignItems: "center", marginBottom: 16 },
  progressStep: { alignItems: "center", gap: 4 },
  progressCircle: { width: 26, height: 26, borderRadius: 13, backgroundColor: BORDER, borderWidth: 2, borderColor: TEXT3, justifyContent: "center", alignItems: "center" },
  progressCircleActive: { backgroundColor: GREEN, borderColor: GREEN },
  progressTick: { color: BG, fontSize: 12, fontWeight: "800" },
  progressLine: { flex: 1, height: 2, backgroundColor: BORDER, marginBottom: 16 },
  progressLineActive: { backgroundColor: GREEN },
  progressLabel: { color: TEXT3, fontSize: 10, fontWeight: "600" },
  progressLabelActive: { color: GREEN },

  addressBlock: { backgroundColor: BG, borderRadius: 10, padding: 12, marginBottom: 12 },
  addressRow: { flexDirection: "row", gap: 10, paddingVertical: 6 },
  addressDot: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  addressLine: { width: 2, height: 20, marginLeft: 4, marginVertical: 2 },
  addressText: { flex: 1 },
  addressLabel: { color: TEXT3, fontSize: 9, fontWeight: "700", letterSpacing: 1 },
  addressValue: { color: TEXT, fontSize: 13, fontWeight: "600" },
  addressSub: { color: TEXT2, fontSize: 11 },

  actionRow: { flexDirection: "row", gap: 8 },
  btn: { flex: 1, borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  btnText: { color: TEXT, fontWeight: "700", fontSize: 13 },

  availableCard: { backgroundColor: CARD, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: BORDER },
  availableHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  availableHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  availableRestaurant: { color: TEXT, fontSize: 15, fontWeight: "600", flex: 1 },
  availableEarning: { color: GREEN, fontSize: 15, fontWeight: "800" },
  availableAddress: { color: TEXT2, fontSize: 12, marginBottom: 12 },
  newBadge: { backgroundColor: RED + "25", borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1, borderColor: RED + "50" },
  newBadgeText: { color: RED, fontSize: 9, fontWeight: "800", letterSpacing: 0.8 },
  acceptBtn: { backgroundColor: RED, borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  acceptBtnText: { color: TEXT, fontWeight: "700", fontSize: 14 },

  incentiveCard: { backgroundColor: CARD, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: BORDER },
  incentiveHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4 },
  incentiveTitle: { color: TEXT, fontSize: 14, fontWeight: "600", flex: 1, marginRight: 8 },
  incentiveReward: { color: GREEN, fontSize: 15, fontWeight: "800" },
  incentiveSub: { color: TEXT2, fontSize: 12, marginBottom: 8 },
  incentiveChip: { alignSelf: "flex-start", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  incentiveChipText: { fontSize: 11, fontWeight: "700" },

  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10, marginTop: 4 },
  sectionLabel: { color: TEXT3, fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1.2 },
  countBadge: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: RED + "20", borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: RED + "40" },
  countBadgeText: { color: RED, fontSize: 11, fontWeight: "700" },

  emptyBox: { alignItems: "center", paddingVertical: 24 },
  emptyIcon: { fontSize: 36, marginBottom: 8 },
  emptyTitle: { color: TEXT, fontSize: 15, fontWeight: "600", marginBottom: 4 },
  emptySub: { color: TEXT2, fontSize: 13, textAlign: "center" },

  moreBtn: { alignItems: "center", paddingVertical: 14 },
  moreBtnText: { color: RED, fontSize: 14, fontWeight: "600" },
});

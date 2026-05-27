import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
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

  const [approvalStatus, setApprovalStatus] = useState<string | null>(null);
  const [availableOrders, setAvailableOrders] = useState<DriverOrder[]>([]);
  const [myOrders, setMyOrders] = useState<DriverOrder[]>([]);
  const [incentives, setIncentives] = useState<Incentive[]>([]);
  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [incentivesLimit, setIncentivesLimit] = useState(5);
  const [selectedIncentive, setSelectedIncentive] = useState<Incentive | null>(null);

  const activeOrder = myOrders.find(o => ["accepted", "ready", "picked_up", "out_for_delivery"].includes(o.status));
  const available = availableOrders
    .filter(o => ["accepted", "ready"].includes(o.status))
    .sort((a, b) => (b.total_paise * 0.1 + 2500) - (a.total_paise * 0.1 + 2500));

  const load = useCallback(async () => {
    const [availableRes, myRes, incentivesRes, walletRes, onboardingRes] = await Promise.allSettled([
      api.availableDeliveryOrders(token),
      api.myOrders(token),
      api.driverIncentives(token),
      api.walletSummary(token),
      api.myDriverOnboarding(token),
    ]);
    if (availableRes.status === "fulfilled" && availableRes.value) setAvailableOrders(availableRes.value);
    if (myRes.status === "fulfilled" && myRes.value) setMyOrders(myRes.value);
    if (incentivesRes.status === "fulfilled" && incentivesRes.value) setIncentives(incentivesRes.value);
    if (walletRes.status === "fulfilled" && walletRes.value) setWallet(walletRes.value);
    if (onboardingRes.status === "fulfilled") setApprovalStatus(onboardingRes.value?.approval_status ?? "none");
  }, [token]);

  useEffect(() => {
    void load();
    const interval = setInterval(() => { void load(); }, 30000);
    return () => clearInterval(interval);
  }, [load]);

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
            <View>
              <Text style={styles.activeTitle}>Active Delivery</Text>
              <Text style={styles.activeOrderId}>#{activeOrder.id.slice(-6).toUpperCase()}</Text>
            </View>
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
          {(activeOrder.status === "accepted" || activeOrder.status === "ready") && (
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
    const BASE_PAISE = 2500;
    const commission = Math.round(item.total_paise * 0.1);
    const estimatedEarning = BASE_PAISE + commission;
    const shortId = item.id.slice(-6).toUpperCase();
    return (
      <View style={styles.availableCard}>
        <View style={styles.availableHeader}>
          <View style={styles.availableHeaderLeft}>
            <View style={styles.newBadge}>
              <Text style={styles.newBadgeText}>NEW</Text>
            </View>
            <View>
              <Text style={styles.availableRestaurant} numberOfLines={1}>{item.restaurant_name}</Text>
              <Text style={styles.availableOrderId}>#{shortId}</Text>
            </View>
          </View>
          <Text style={styles.availableEarning}>+{formatCurrency(estimatedEarning)}</Text>
        </View>
        <Text style={styles.availableBreakdown}>₹25 base + 10% of order</Text>
        <Text style={styles.availableAddress} numberOfLines={2}>📍 {item.delivery_address}</Text>
        <Pressable style={styles.acceptBtn} onPress={() => acceptOrder(item.id)}>
          <Text style={styles.acceptBtnText}>Accept Delivery</Text>
        </Pressable>
      </View>
    );
  }

  function renderIncentive({ item }: { item: Incentive }) {
    const isActive = item.status === "active";
    const progress = Math.min(todayDeliveries / Math.max(item.target_deliveries, 1), 1);
    const remaining = Math.max(item.target_deliveries - todayDeliveries, 0);
    return (
      <Pressable
        style={({ pressed }) => [styles.incentiveCard, isActive && { borderColor: TEAL + "50" }, pressed && { opacity: 0.85 }]}
        onPress={() => setSelectedIncentive(item)}
      >
        <View style={styles.incentiveHeader}>
          <Text style={styles.incentiveTitle}>{item.title}</Text>
          <Text style={styles.incentiveReward}>{formatCurrency(item.reward_paise)}</Text>
        </View>
        <Text style={styles.incentiveSub}>
          Complete {item.target_deliveries} deliveries to earn this reward
        </Text>
        {isActive && (
          <View style={styles.progressBarWrap}>
            <View style={styles.progressBarBg}>
              <View style={[styles.progressBarFill, { width: `${Math.round(progress * 100)}%` as any }]} />
            </View>
            <Text style={styles.progressBarText}>{todayDeliveries}/{item.target_deliveries}</Text>
          </View>
        )}
        <View style={styles.incentiveBottom}>
          <View style={[styles.incentiveChip, { backgroundColor: isActive ? TEAL + "20" : TEXT3 + "30" }]}>
            <Text style={[styles.incentiveChipText, { color: isActive ? TEAL : TEXT2 }]}>
              {isActive ? "● Active" : "✓ Completed"}
            </Text>
          </View>
          <Text style={styles.incentiveTap}>Tap for details ›</Text>
        </View>
      </Pressable>
    );
  }

  function renderIncentiveModal() {
    if (!selectedIncentive) return null;
    const item = selectedIncentive;
    const isActive = item.status === "active";
    const progress = Math.min(todayDeliveries / Math.max(item.target_deliveries, 1), 1);
    const remaining = Math.max(item.target_deliveries - todayDeliveries, 0);
    const progressPct = Math.round(progress * 100);
    return (
      <Modal visible transparent animationType="slide" onRequestClose={() => setSelectedIncentive(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setSelectedIncentive(null)}>
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{item.title}</Text>
              <Pressable onPress={() => setSelectedIncentive(null)} hitSlop={16}>
                <Text style={styles.modalClose}>✕</Text>
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 440 }} showsVerticalScrollIndicator={false}>
              {/* Reward hero */}
              <View style={styles.rewardHero}>
                <Text style={styles.rewardLabel}>REWARD</Text>
                <Text style={styles.rewardAmount}>{formatCurrency(item.reward_paise)}</Text>
              </View>

              {/* Status */}
              <View style={[styles.incentiveDetailChip, { backgroundColor: isActive ? TEAL + "20" : GREEN + "20", borderColor: isActive ? TEAL + "50" : GREEN + "50" }]}>
                <Text style={[styles.incentiveDetailChipText, { color: isActive ? TEAL : GREEN }]}>
                  {isActive ? "● Active — Earn this reward today!" : "✓ Completed"}
                </Text>
              </View>

              {/* Target */}
              <View style={styles.detailCard}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Target Deliveries</Text>
                  <Text style={styles.detailValue}>{item.target_deliveries}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Today's Deliveries</Text>
                  <Text style={[styles.detailValue, { color: TEAL }]}>{todayDeliveries}</Text>
                </View>
                {isActive && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Remaining</Text>
                    <Text style={[styles.detailValue, { color: remaining === 0 ? GREEN : AMBER }]}>
                      {remaining === 0 ? "Done! 🎉" : `${remaining} more`}
                    </Text>
                  </View>
                )}
              </View>

              {/* Progress bar */}
              {isActive && (
                <View style={styles.bigProgressWrap}>
                  <View style={styles.bigProgressBg}>
                    <View style={[styles.bigProgressFill, { width: `${progressPct}%` as any, backgroundColor: remaining === 0 ? GREEN : TEAL }]} />
                  </View>
                  <Text style={[styles.bigProgressLabel, { color: remaining === 0 ? GREEN : TEAL }]}>
                    {progressPct}% complete
                  </Text>
                </View>
              )}

              <View style={{ height: 24 }} />
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    );
  }

  if (approvalStatus !== null && approvalStatus !== "approved") {
    return (
      <View style={[styles.container, { justifyContent: "center", alignItems: "center", padding: 32 }]}>
        <Text style={{ fontSize: 48, marginBottom: 16 }}>⏳</Text>
        <Text style={{ color: TEXT, fontSize: 20, fontWeight: "800", marginBottom: 8, textAlign: "center" }}>
          {approvalStatus === "none" ? "Complete Onboarding" : "Approval Pending"}
        </Text>
        <Text style={{ color: TEXT2, fontSize: 14, textAlign: "center", lineHeight: 22 }}>
          {approvalStatus === "none"
            ? "Go to the Onboarding tab to submit your details before accepting deliveries."
            : "Your application is under review. You'll be notified once approved — usually within 24 hours."}
        </Text>
      </View>
    );
  }

  return (
    <>
    {renderIncentiveModal()}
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

          {loading && !refreshing && available.length === 0 && !activeOrder && (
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
    </>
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
  activeHeaderLeft: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  activeTitle: { color: GREEN, fontSize: 13, fontWeight: "700", letterSpacing: 0.5 },
  activeOrderId: { color: TEXT2, fontSize: 11, marginTop: 2 },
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
  availableRestaurant: { color: TEXT, fontSize: 15, fontWeight: "600" },
  availableOrderId: { color: TEXT2, fontSize: 11, marginTop: 2 },
  availableEarning: { color: GREEN, fontSize: 15, fontWeight: "800" },
  availableBreakdown: { color: TEXT3, fontSize: 11, marginBottom: 6 },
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
  incentiveBottom: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  incentiveChip: { alignSelf: "flex-start", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  incentiveChipText: { fontSize: 11, fontWeight: "700" },
  incentiveTap: { color: TEXT3, fontSize: 11 },
  progressBarWrap: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  progressBarBg: { flex: 1, height: 4, backgroundColor: BORDER, borderRadius: 2, overflow: "hidden" },
  progressBarFill: { height: 4, backgroundColor: TEAL, borderRadius: 2 },
  progressBarText: { color: TEXT2, fontSize: 11, width: 40, textAlign: "right" },

  // Incentive modal
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  modalSheet: { backgroundColor: CARD, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 12, paddingHorizontal: 20, paddingBottom: 32 },
  modalHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: "#333", alignSelf: "center", marginBottom: 20 },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 },
  modalTitle: { color: TEXT, fontSize: 18, fontWeight: "700", flex: 1, marginRight: 16 },
  modalClose: { color: TEXT2, fontSize: 16 },
  rewardHero: { alignItems: "center", backgroundColor: BG, borderRadius: 16, padding: 24, marginBottom: 16 },
  rewardLabel: { color: TEXT3, fontSize: 11, fontWeight: "700", letterSpacing: 1.5, marginBottom: 8 },
  rewardAmount: { color: GREEN, fontSize: 36, fontWeight: "800" },
  incentiveDetailChip: { alignSelf: "center", borderRadius: 20, paddingHorizontal: 16, paddingVertical: 8, borderWidth: 1, marginBottom: 16 },
  incentiveDetailChipText: { fontSize: 13, fontWeight: "600" },
  detailCard: { backgroundColor: BG, borderRadius: 14, borderWidth: 1, borderColor: BORDER, marginBottom: 16 },
  detailRow: { flexDirection: "row", justifyContent: "space-between", padding: 14, borderBottomWidth: 1, borderBottomColor: BORDER },
  detailLabel: { color: TEXT2, fontSize: 14 },
  detailValue: { color: TEXT, fontSize: 14, fontWeight: "700" },
  bigProgressWrap: { alignItems: "center", gap: 10 },
  bigProgressBg: { width: "100%", height: 8, backgroundColor: BORDER, borderRadius: 4, overflow: "hidden" },
  bigProgressFill: { height: 8, borderRadius: 4 },
  bigProgressLabel: { fontSize: 13, fontWeight: "600" },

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

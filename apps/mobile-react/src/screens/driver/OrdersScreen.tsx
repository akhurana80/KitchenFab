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
import { colors, radius, alpha, type as t } from "../../theme";
import { Badge, Button, Card, Celebration, EmptyState, FadeSlideIn, PressableScale, SectionLabel, StatCard, StatRow } from "../../components/ui";
import { haptics } from "../../utils/haptics";

const BG = colors.bg;
const BORDER = colors.border;
const RED = colors.danger;
const GREEN = colors.success;
const AMBER = colors.warning;
const TEAL = colors.teal;
const BLUE = colors.info;
const TEXT = colors.text;
const TEXT2 = colors.sub;
const TEXT3 = colors.faint;

type Incentive = { id: string; title: string; target_deliveries: number; reward_paise: number; status: string };

const DELIVERY_STEPS = ["Accepted", "Picked Up", "En Route", "Delivered"];

// Returns the index of the step CURRENTLY IN PROGRESS — i.e. the task the
// driver is working on and the one the visible action button will confirm.
// Earlier steps render as completed ticks. This keeps the highlighted node in
// sync with the button: at `accepted` the driver is on their way to pick up,
// so "Picked Up" pulses (not "Accepted", which is already done); at
// `out_for_delivery` "Delivered" pulses (not "En Route"). At `delivered`
// everything is done (returns past the last index), so nothing pulses.
function stepIndex(status: string): number {
  if (status === "accepted" || status === "ready") return 1; // heading to pick up
  if (status === "picked_up")                      return 2; // picked up → en route
  if (status === "out_for_delivery")               return 3; // en route → delivering
  if (status === "delivered")                      return 4; // all steps complete
  return 1;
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

/** "NEW" chip with a gentle scale + opacity pulse to draw the eye. */
function PulsingNewBadge() {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 750, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0, duration: 750, useNativeDriver: true }),
      ])
    ).start();
  }, [anim]);
  const opacity = anim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.55] });
  const scale = anim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] });
  return (
    <Animated.View style={[styles.newBadge, { opacity, transform: [{ scale }] }]}>
      <Text style={styles.newBadgeText}>NEW</Text>
    </Animated.View>
  );
}

/** Delivery tracker: step circles joined by a connecting progress line (done = green fill). */
function DeliveryProgress({ status }: { status: string }) {
  const current = stepIndex(status);
  return (
    <View style={styles.progressRow}>
      {DELIVERY_STEPS.map((step, i) => (
        <React.Fragment key={step}>
          <View style={styles.progressStep}>
            <View style={[
              styles.progressCircle,
              i < current && styles.progressCircleDone,
              i === current && styles.progressCircleCurrent,
            ]}>
              {i < current
                ? <Text style={styles.progressTick}>✓</Text>
                : i === current
                  ? <PulsingDot color={BG} />
                  : null}
            </View>
            <Text style={[styles.progressLabel, i <= current && styles.progressLabelActive]}>{step}</Text>
          </View>
          {i < DELIVERY_STEPS.length - 1 && (
            <View style={styles.progressLine}>
              <View style={[styles.progressLineFill, { width: i < current ? "100%" : "0%" }]} />
            </View>
          )}
        </React.Fragment>
      ))}
    </View>
  );
}

/** Rounded, layered progress bar with a soft track and a glowing fill. */
function LayeredProgressBar({ progress, color, height = 8 }: { progress: number; color: string; height?: number }) {
  const pct = Math.round(Math.min(Math.max(progress, 0), 1) * 100);
  return (
    <View style={[styles.layeredTrack, { height, borderRadius: height / 2 }]}>
      <View
        style={[
          styles.layeredFill,
          { width: `${pct}%`, backgroundColor: color, borderRadius: height / 2 },
        ]}
      >
        <View style={[styles.layeredHighlight, { borderRadius: height / 2 }]} />
      </View>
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
  const [celebrate, setCelebrate] = useState(false);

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
      haptics.success();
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
          haptics.success();
          setCelebrate(true);
          Toast.show({ type: "success", text1: "Delivery complete! 🎉", position: "bottom" });
          await load();
        });
      }},
    ]);
  }

  async function acceptOrder(orderId: string) {
    await run("Accepting", async () => {
      await api.acceptDeliveryOrder(token, orderId);
      haptics.success();
      Toast.show({ type: "success", text1: "Order accepted", position: "bottom" });
      await load();
    });
  }

  const todayDeliveries = wallet ? parseInt(wallet.earnings.deliveries, 10) || 0 : 0;
  const todayEarnings = wallet ? parseInt(wallet.earnings.earned_paise, 10) || 0 : 0;

  function renderActiveOrder() {
    if (!activeOrder) return null;
    return (
      <FadeSlideIn index={1}>
        <Card glow={GREEN} style={styles.activeCard}>
          <View style={styles.activeHeader}>
            <View style={styles.activeHeaderLeft}>
              <PulsingDot color={GREEN} />
              <View>
                <Text style={styles.activeTitle}>ACTIVE DELIVERY</Text>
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
            <View style={styles.addressLine} />
            <View style={styles.addressRow}>
              <View style={[styles.addressDot, { backgroundColor: GREEN }]} />
              <View style={styles.addressText}>
                <Text style={styles.addressLabel}>DROP OFF</Text>
                <Text style={styles.addressValue}>{activeOrder.delivery_address}</Text>
              </View>
            </View>
          </View>

          <View style={styles.actionRow}>
            <Button
              title="📍 Location"
              variant="secondary"
              size="sm"
              haptic="light"
              containerStyle={{ flex: 0.9 }}
              onPress={() => shareLocation(activeOrder.id)}
            />
            {(activeOrder.status === "accepted" || activeOrder.status === "ready") && (
              <Button
                title="Picked Up ✓"
                variant="ghost"
                accent={AMBER}
                size="sm"
                haptic="medium"
                containerStyle={{ flex: 1 }}
                onPress={() => markPickedUp(activeOrder.id)}
              />
            )}
            {activeOrder.status === "picked_up" && (
              <Button
                title="En Route ✓"
                variant="ghost"
                accent={BLUE}
                size="sm"
                haptic="medium"
                containerStyle={{ flex: 1 }}
                onPress={async () => {
                  await run("Marking en route", async () => {
                    await api.updateOrderStatus(token, activeOrder.id, "out_for_delivery");
                    await load();
                  });
                }}
              />
            )}
            {activeOrder.status === "out_for_delivery" && (
              <Button
                title="Delivered ✓"
                variant="ghost"
                accent={GREEN}
                size="sm"
                haptic="success"
                containerStyle={{ flex: 1 }}
                onPress={() => markDelivered(activeOrder.id)}
              />
            )}
          </View>
        </Card>
      </FadeSlideIn>
    );
  }

  function renderOrder({ item, index }: { item: DriverOrder; index: number }) {
    const BASE_PAISE = 2500;
    const commission = Math.round(item.total_paise * 0.1);
    const estimatedEarning = BASE_PAISE + commission;
    const shortId = item.id.slice(-6).toUpperCase();
    return (
      <FadeSlideIn index={index}>
        <Card style={styles.availableCard}>
          <View style={styles.availableHeader}>
            <View style={styles.availableHeaderLeft}>
              <PulsingNewBadge />
              <View style={{ flex: 1 }}>
                <Text style={styles.availableRestaurant} numberOfLines={1}>{item.restaurant_name}</Text>
                <Text style={styles.availableOrderId}>#{shortId}</Text>
              </View>
            </View>
            <Text style={styles.availableEarning}>+{formatCurrency(estimatedEarning)}</Text>
          </View>
          <Text style={styles.availableBreakdown}>₹25 base + 10% of order</Text>
          <Text style={styles.availableAddress} numberOfLines={2}>📍 {item.delivery_address}</Text>
          <Button
            title="Accept Delivery"
            haptic="success"
            onPress={() => acceptOrder(item.id)}
          />
        </Card>
      </FadeSlideIn>
    );
  }

  function renderIncentive({ item, index }: { item: Incentive; index: number }) {
    const isActive = item.status === "active";
    const progress = Math.min(todayDeliveries / Math.max(item.target_deliveries, 1), 1);
    return (
      <FadeSlideIn index={index}>
        <PressableScale haptic="light" scaleTo={0.98} onPress={() => setSelectedIncentive(item)}>
          <Card style={[styles.incentiveCard, isActive && { borderColor: alpha(TEAL, "50") }]}>
            <View style={styles.incentiveHeader}>
              <Text style={styles.incentiveTitle}>{item.title}</Text>
              <Text style={styles.incentiveReward}>{formatCurrency(item.reward_paise)}</Text>
            </View>
            <Text style={styles.incentiveSub}>
              Complete {item.target_deliveries} deliveries to earn this reward
            </Text>
            {isActive && (
              <View style={styles.progressBarWrap}>
                <View style={{ flex: 1 }}>
                  <LayeredProgressBar progress={progress} color={TEAL} height={8} />
                </View>
                <Text style={styles.progressBarText}>{todayDeliveries}/{item.target_deliveries}</Text>
              </View>
            )}
            <View style={styles.incentiveBottom}>
              <Badge
                label={isActive ? "Active" : "Completed"}
                color={isActive ? TEAL : TEXT2}
                dot={isActive}
              />
              <Text style={styles.incentiveTap}>Tap for details ›</Text>
            </View>
          </Card>
        </PressableScale>
      </FadeSlideIn>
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
              <Pressable onPress={() => { haptics.light(); setSelectedIncentive(null); }} hitSlop={16}>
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
              <Badge
                label={isActive ? "● Active — Earn this reward today!" : "✓ Completed"}
                color={isActive ? TEAL : GREEN}
                size="md"
                style={styles.incentiveDetailChip}
              />

              {/* Target */}
              <Card unpadded elevated={false} style={styles.detailCard}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Target Deliveries</Text>
                  <Text style={styles.detailValue}>{item.target_deliveries}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Today's Deliveries</Text>
                  <Text style={[styles.detailValue, { color: TEAL }]}>{todayDeliveries}</Text>
                </View>
                {isActive && (
                  <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
                    <Text style={styles.detailLabel}>Remaining</Text>
                    <Text style={[styles.detailValue, { color: remaining === 0 ? GREEN : AMBER }]}>
                      {remaining === 0 ? "Done! 🎉" : `${remaining} more`}
                    </Text>
                  </View>
                )}
              </Card>

              {/* Progress bar */}
              {isActive && (
                <View style={styles.bigProgressWrap}>
                  <View style={{ width: "100%" }}>
                    <LayeredProgressBar progress={progress} color={remaining === 0 ? GREEN : TEAL} height={10} />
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
      <View style={[styles.container, { justifyContent: "center" }]}>
        <EmptyState
          icon="hourglass-outline"
          tint={AMBER}
          title={approvalStatus === "none" ? "Complete Onboarding" : "Approval Pending"}
          subtitle={approvalStatus === "none"
            ? "Go to the Onboarding tab to submit your details before accepting deliveries."
            : "Your application is under review. You'll be notified once approved — usually within 24 hours."}
        />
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
          <FadeSlideIn index={0}>
            <StatRow style={styles.statsRow}>
              <StatCard
                value={String(todayDeliveries)}
                label="Today's Deliveries"
                tint={BLUE}
                icon="bicycle-outline"
              />
              <StatCard
                value={formatCurrency(todayEarnings)}
                label="Today's Earnings"
                tint={GREEN}
                icon="cash-outline"
                glow={todayEarnings > 0}
              />
            </StatRow>
          </FadeSlideIn>

          {renderActiveOrder()}

          {/* Available orders header */}
          <View style={styles.sectionHeader}>
            <SectionLabel style={{ marginBottom: 0 }}>Available Orders</SectionLabel>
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
            <EmptyState
              icon="bicycle-outline"
              tint={BLUE}
              title="No orders nearby"
              subtitle="Stay online — orders will appear here."
              style={styles.emptyBox}
            />
          )}
        </>
      }
      data={available}
      keyExtractor={item => item.id}
      renderItem={renderOrder}
      ListFooterComponent={
        <>
          <View style={styles.sectionHeader}>
            <SectionLabel line style={{ marginBottom: 0, flex: 1 }}>Incentives</SectionLabel>
          </View>
          {loading && !refreshing && incentives.length === 0 && (
            <View>{Array.from({ length: 2 }).map((_, i) => <DriverIncentiveSkeleton key={i} />)}</View>
          )}
          {incentives.length === 0 && !loading && (
            <View style={styles.emptyBox}>
              <Text style={styles.emptySub}>No active incentives right now.</Text>
            </View>
          )}
          {incentives.slice(0, incentivesLimit).map((item, i) => (
            <React.Fragment key={item.id}>
              {renderIncentive({ item, index: i })}
            </React.Fragment>
          ))}
          {incentives.length > incentivesLimit && (
            <PressableScale haptic="light" style={styles.moreBtn} onPress={() => setIncentivesLimit(l => l + 5)}>
              <Text style={styles.moreBtnText}>Load more</Text>
            </PressableScale>
          )}
        </>
      }
    />
    <Celebration visible={celebrate} onDone={() => setCelebrate(false)} message="Delivery complete!" accent={GREEN} />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  content: { padding: 16, paddingBottom: 40 },

  statsRow: { marginBottom: 16 },

  activeCard: { marginBottom: 14 },
  activeHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 14 },
  activeHeaderLeft: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  activeTitle: { color: GREEN, fontSize: 12, fontWeight: "800", letterSpacing: 1.2 },
  activeOrderId: { color: TEXT2, fontSize: 11, marginTop: 2 },
  activeAmount: { color: TEXT, fontSize: 18, fontWeight: "800", letterSpacing: -0.5, fontVariant: ["tabular-nums"] },

  progressRow: { flexDirection: "row", alignItems: "center", marginBottom: 16 },
  progressStep: { alignItems: "center", gap: 4 },
  progressCircle: { width: 26, height: 26, borderRadius: 13, backgroundColor: BORDER, borderWidth: 2, borderColor: TEXT3, justifyContent: "center", alignItems: "center" },
  progressCircleDone: { backgroundColor: GREEN, borderColor: GREEN },
  progressCircleCurrent: { backgroundColor: GREEN, borderColor: alpha(GREEN, "70") },
  progressTick: { color: BG, fontSize: 12, fontWeight: "800" },
  progressLine: { flex: 1, height: 3, borderRadius: 2, backgroundColor: BORDER, marginBottom: 16, overflow: "hidden" },
  progressLineFill: { height: 3, borderRadius: 2, backgroundColor: GREEN },
  progressLabel: { color: TEXT3, fontSize: 10, fontWeight: "600" },
  progressLabelActive: { color: GREEN },

  addressBlock: { backgroundColor: colors.inset, borderRadius: radius.md, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: BORDER },
  addressRow: { flexDirection: "row", gap: 10, paddingVertical: 6 },
  addressDot: { width: 10, height: 10, borderRadius: 5, marginTop: 4 },
  addressLine: { width: 2, height: 20, marginLeft: 4, marginVertical: 2, backgroundColor: colors.borderLight, borderRadius: 1 },
  addressText: { flex: 1 },
  addressLabel: { color: TEXT3, fontSize: 9, fontWeight: "700", letterSpacing: 1 },
  addressValue: { color: TEXT, fontSize: 13, fontWeight: "600" },
  addressSub: { color: TEXT2, fontSize: 11 },

  actionRow: { flexDirection: "row", gap: 8 },

  availableCard: { marginBottom: 10 },
  availableHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  availableHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  availableRestaurant: { color: TEXT, fontSize: 15, fontWeight: "700", letterSpacing: -0.2 },
  availableOrderId: { color: TEXT2, fontSize: 11, marginTop: 2 },
  availableEarning: { color: GREEN, fontSize: 16, fontWeight: "800", letterSpacing: -0.3, fontVariant: ["tabular-nums"] },
  availableBreakdown: { color: TEXT3, fontSize: 11, marginBottom: 6 },
  availableAddress: { color: TEXT2, fontSize: 12, marginBottom: 12 },
  newBadge: { backgroundColor: alpha(RED, "25"), borderRadius: radius.xs, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1, borderColor: alpha(RED, "50") },
  newBadgeText: { color: RED, fontSize: 9, fontWeight: "800", letterSpacing: 0.8 },

  incentiveCard: { marginBottom: 10, padding: 14 },
  incentiveHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 4 },
  incentiveTitle: { color: TEXT, fontSize: 14, fontWeight: "700", flex: 1, marginRight: 8, letterSpacing: -0.2 },
  incentiveReward: { color: GREEN, fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] },
  incentiveSub: { color: TEXT2, fontSize: 12, marginBottom: 10 },
  incentiveBottom: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  incentiveTap: { color: TEXT3, fontSize: 11 },
  progressBarWrap: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  progressBarText: { color: TEXT2, fontSize: 11, width: 40, textAlign: "right", fontVariant: ["tabular-nums"] },

  layeredTrack: { backgroundColor: colors.inset, borderWidth: 1, borderColor: colors.borderLight, overflow: "hidden", width: "100%" },
  layeredFill: { height: "100%", overflow: "hidden" },
  layeredHighlight: { position: "absolute", top: 1, left: 2, right: 2, height: 2, backgroundColor: "rgba(255,255,255,0.35)" },

  // Incentive modal
  modalBackdrop: { flex: 1, backgroundColor: colors.backdrop, justifyContent: "flex-end" },
  modalSheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: 12, paddingHorizontal: 20, paddingBottom: 32, borderWidth: 1, borderColor: BORDER },
  modalHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, alignSelf: "center", marginBottom: 20 },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 },
  modalTitle: { ...t.heading, fontSize: 18, flex: 1, marginRight: 16 },
  modalClose: { color: TEXT2, fontSize: 16 },
  rewardHero: { alignItems: "center", backgroundColor: colors.inset, borderRadius: radius.xl, padding: 24, marginBottom: 16, borderWidth: 1, borderColor: alpha(GREEN, "30") },
  rewardLabel: { ...t.label, marginBottom: 8 },
  rewardAmount: { color: GREEN, fontSize: 36, fontWeight: "800", letterSpacing: -1, fontVariant: ["tabular-nums"] },
  incentiveDetailChip: { alignSelf: "center", marginBottom: 16, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 8 },
  detailCard: { marginBottom: 16 },
  detailRow: { flexDirection: "row", justifyContent: "space-between", padding: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: BORDER },
  detailLabel: { color: TEXT2, fontSize: 14 },
  detailValue: { color: TEXT, fontSize: 14, fontWeight: "700" },
  bigProgressWrap: { alignItems: "center", gap: 10 },
  bigProgressLabel: { fontSize: 13, fontWeight: "600" },

  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10, marginTop: 4 },
  countBadge: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: alpha(RED, "20"), borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: alpha(RED, "40") },
  countBadgeText: { color: RED, fontSize: 11, fontWeight: "700" },

  emptyBox: { paddingVertical: 24 },
  emptySub: { color: TEXT2, fontSize: 13, textAlign: "center", paddingVertical: 24 },

  moreBtn: { alignItems: "center", paddingVertical: 14 },
  moreBtnText: { color: RED, fontSize: 14, fontWeight: "600" },
});

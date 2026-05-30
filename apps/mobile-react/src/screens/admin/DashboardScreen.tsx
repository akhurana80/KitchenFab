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
import { useNavigation } from "@react-navigation/native";
import { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { AdminDashboard } from "../../types";
import { OrderDetailSheet } from "../../components/OrderDetailSheet";
import { formatCurrency, useOperation } from "../../utils";
import { AdminTabParamList } from "../../navigation/types";

type AdminNav = BottomTabNavigationProp<AdminTabParamList>;

const BG     = "#0A0A0A";
const CARD   = "#141414";
const CARD2  = "#1A1A1A";
const BORDER = "#1E1E1E";
const RED    = "#FF3B30";
const GREEN  = "#34C759";
const AMBER  = "#FF9F0A";
const BLUE   = "#0A84FF";
const PURPLE = "#BF5AF2";
const TEXT   = "#FFFFFF";
const TEXT2  = "#8E8E93";
const TEXT3  = "#3A3A3C";

// Order flow pipeline — defines the delivery journey in order
const PIPELINE: Array<{ key: string; label: string; short: string; color: string }> = [
  { key: "created",          label: "New",       short: "NEW",   color: AMBER  },
  { key: "accepted",         label: "Accepted",  short: "ACCPT", color: BLUE   },
  { key: "preparing",        label: "Preparing", short: "PREP",  color: PURPLE },
  { key: "ready",            label: "Ready",     short: "READY", color: "#32D74B" },
  { key: "picked_up",        label: "Picked Up", short: "RIDE",  color: BLUE   },
  { key: "out_for_delivery", label: "En Route",  short: "OUT",   color: GREEN  },
  { key: "delivered",        label: "Delivered", short: "DONE",  color: GREEN  },
  { key: "cancelled",        label: "Cancelled", short: "CXLD",  color: RED    },
];

function usePulse(speed = 1000) {
  const anim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 0.3, duration: speed, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 1,   duration: speed, useNativeDriver: true }),
      ])
    ).start();
  }, [anim, speed]);
  return anim;
}

function LiveBadge({ label }: { label: string }) {
  const pulse = usePulse(900);
  return (
    <View style={styles.liveBadge}>
      <Animated.View style={[styles.liveDot, { opacity: pulse }]} />
      <Text style={styles.liveTxt}>{label}</Text>
    </View>
  );
}

function GmvCard({ value, loading }: { value: number; loading: boolean }) {
  return (
    <View style={styles.gmvCard}>
      <Text style={styles.gmvLabel}>GMV TODAY</Text>
      <Text style={styles.gmvValue}>
        {loading ? "—" : formatCurrency(value)}
      </Text>
      <View style={styles.gmvGlow} />
    </View>
  );
}

function StatCard({ label, value, sub, color, pulse: doPulse, onPress }: {
  label: string; value: string; sub?: string; color: string; pulse?: boolean; onPress?: () => void;
}) {
  const anim = usePulse(700);
  return (
    <Pressable
      style={({ pressed }) => [
        styles.statCard,
        { borderTopColor: color, borderTopWidth: 2 },
        pressed && styles.statCardPressed,
      ]}
      onPress={onPress}
    >
      {onPress && <Text style={styles.statChevron}>›</Text>}
      {doPulse && value !== "0" && value !== "—"
        ? <Animated.Text style={[styles.statValue, { color, opacity: anim }]}>{value}</Animated.Text>
        : <Text style={[styles.statValue, { color }]}>{value}</Text>
      }
      <Text style={styles.statLabel}>{label}</Text>
      {sub ? <Text style={[styles.statSub, { color }]}>{sub}</Text> : null}
    </Pressable>
  );
}

function SectionHeader({ title }: { title: string }) {
  return <Text style={styles.sectionHeader}>{title}</Text>;
}

function PipelineStrip({ counts, onPressStage }: {
  counts: Record<string, number>;
  onPressStage?: (status: string) => void;
}) {
  const active = PIPELINE.filter(s => !["delivered", "cancelled"].includes(s.key));
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pipelineScroll}>
      <View style={styles.pipelineRow}>
        {active.map((stage, i) => {
          const count = counts[stage.key] ?? 0;
          const hot = count > 0;
          return (
            <React.Fragment key={stage.key}>
              <Pressable
                style={({ pressed }) => [
                  styles.pipelineCell,
                  hot && { borderColor: stage.color + "60", backgroundColor: stage.color + "10" },
                  pressed && { opacity: 0.6 },
                ]}
                onPress={() => onPressStage?.(stage.key)}
              >
                <Text style={[styles.pipCount, { color: hot ? stage.color : TEXT3 }]}>
                  {count}
                </Text>
                <Text style={[styles.pipLabel, { color: hot ? TEXT2 : TEXT3 }]}>{stage.short}</Text>
                {hot && <Text style={[styles.pipArrow, { color: stage.color + "80" }]}>↗</Text>}
              </Pressable>
              {i < active.length - 1 && (
                <Text style={[styles.pipelineArrow, { color: hot ? stage.color + "80" : TEXT3 }]}>›</Text>
              )}
            </React.Fragment>
          );
        })}
      </View>
    </ScrollView>
  );
}

function DeliveryRow({ counts, onPressStatus }: {
  counts: Record<string, number>;
  onPressStatus?: (status: string) => void;
}) {
  const delivered = counts["delivered"] ?? 0;
  const cancelled = counts["cancelled"] ?? 0;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const successRate = total > 0 ? Math.round((delivered / total) * 100) : 0;
  return (
    <View style={styles.deliveryRow}>
      <Pressable
        style={({ pressed }) => [styles.deliveryCell, pressed && { opacity: 0.6 }]}
        onPress={() => onPressStatus?.("delivered")}
      >
        <Text style={[styles.deliveryNum, { color: GREEN }]}>{delivered}</Text>
        <Text style={styles.deliveryLbl}>Delivered ↗</Text>
      </Pressable>
      <View style={styles.deliveryDivider} />
      <Pressable
        style={({ pressed }) => [styles.deliveryCell, pressed && { opacity: 0.6 }]}
        onPress={() => onPressStatus?.("cancelled")}
      >
        <Text style={[styles.deliveryNum, { color: RED }]}>{cancelled}</Text>
        <Text style={styles.deliveryLbl}>Cancelled ↗</Text>
      </Pressable>
      <View style={styles.deliveryDivider} />
      <View style={styles.deliveryCell}>
        <Text style={[styles.deliveryNum, { color: successRate >= 70 ? GREEN : AMBER }]}>{successRate}%</Text>
        <Text style={styles.deliveryLbl}>Success Rate</Text>
      </View>
    </View>
  );
}

function PaymentRow({ p, last }: { p: { provider: string; status: string; count: number }; last: boolean }) {
  return (
    <View style={[styles.payRow, !last && styles.payRowBorder]}>
      <View style={[styles.payDot, { backgroundColor:
        p.status === "captured" ? GREEN :
        p.status === "failed"   ? RED   : AMBER }]} />
      <Text style={styles.payProvider}>{p.provider.toUpperCase()}</Text>
      <Text style={styles.payStatus}>{p.status}</Text>
      <Text style={styles.payCount}>{p.count}</Text>
    </View>
  );
}

function OrderFeed({ orders, counts, onPressOrder }: {
  orders: AdminDashboard["recentOrders"];
  counts: Record<string, number>;
  onPressOrder?: (id: string) => void;
}) {
  const colorOf = (status: string) =>
    PIPELINE.find(p => p.key === status)?.color ?? TEXT3;

  void counts;

  if (orders.length === 0) {
    return <Text style={styles.emptyFeed}>No orders yet.</Text>;
  }

  return (
    <>
      {orders.map(order => {
        const color = colorOf(order.status);
        const mins = order.created_at
          ? Math.floor((Date.now() - new Date(order.created_at).getTime()) / 60000)
          : null;
        const timeStr = mins === null ? "" : mins < 1 ? "just now" : mins < 60 ? `${mins}m ago` : `${Math.floor(mins / 60)}h ago`;
        const urgent = mins !== null && mins > 10 && ["created", "accepted"].includes(order.status);
        return (
          <Pressable
            key={order.id}
            style={({ pressed }) => [styles.feedCard, urgent && styles.feedCardUrgent, pressed && { opacity: 0.85 }]}
            onPress={() => onPressOrder?.(order.id)}
          >
            <View style={[styles.feedAccent, { backgroundColor: color }]} />
            <View style={styles.feedBody}>
              <View style={styles.feedTop}>
                <View style={styles.feedLeft}>
                  <Text style={styles.feedId}>#{order.id.slice(-8).toUpperCase()}</Text>
                  {urgent && <Text style={styles.feedUrgentBadge}>SLOW</Text>}
                </View>
                <View style={styles.feedTopRight}>
                  <Text style={styles.feedAmount}>{formatCurrency(order.total_paise)}</Text>
                  <Text style={styles.feedChevron}>›</Text>
                </View>
              </View>
              <View style={styles.feedBottom}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.feedRestaurant} numberOfLines={1}>{order.restaurant_name}</Text>
                  {order.customer_name && (
                    <Text style={styles.feedCustomer} numberOfLines={1}>{order.customer_name}</Text>
                  )}
                </View>
                <View style={styles.feedRight}>
                  <Text style={styles.feedTime}>{timeStr}</Text>
                  <View style={[styles.feedChip, { backgroundColor: color + "22" }]}>
                    <Text style={[styles.feedChipText, { color }]}>
                      {order.status.replace(/_/g, " ").toUpperCase()}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          </Pressable>
        );
      })}
    </>
  );
}

export function AdminDashboardScreen() {
  const { token } = useAuth();
  const { run } = useOperation();
  const navigation = useNavigation<AdminNav>();
  const [feedDetailId, setFeedDetailId] = useState<string | null>(null);

  function goToOrders(filter?: string) {
    navigation.navigate("AdminOrders", { initialFilter: filter ?? "all" });
  }

  function goToUsers() {
    navigation.navigate("AdminUsers", undefined);
  }

  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [refreshing, setRefreshing]   = useState(false);
  const [loading, setLoading]         = useState(true);
  const [lastRefresh, setLastRefresh] = useState(new Date());
  const [error, setError]             = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) { setLoading(true); setError(null); }
    try {
      const result = await run("Loading dashboard", () => api.adminDashboard(token));
      if (result) { setDashboard(result); setLastRefresh(new Date()); }
      else if (!silent) setError("Could not load dashboard.");
    } catch (e) {
      if (!silent) setError(e instanceof Error ? e.message : "Failed to load.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token, run]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const id = setInterval(() => { void load(true); }, 20000);
    return () => clearInterval(id);
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  if (error && !dashboard) {
    return (
      <View style={styles.centered}>
        <Text style={styles.errorIcon}>⚠</Text>
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={styles.retryBtn} onPress={() => load()}>
          <Text style={styles.retryBtnText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  // Derived counts
  const counts: Record<string, number> = {};
  dashboard?.ordersByStatus.forEach(r => { counts[r.status] = r.count; });

  const activeKeys = ["created", "accepted", "preparing", "ready", "picked_up", "out_for_delivery"];
  const activeOrders = activeKeys.reduce((s, k) => s + (counts[k] ?? 0), 0);
  const createdCount = counts["created"] ?? 0;

  const refreshLabel = (() => {
    const s = Math.floor((Date.now() - lastRefresh.getTime()) / 1000);
    if (s < 10) return "just now";
    if (s < 60) return `${s}s ago`;
    return `${Math.floor(s / 60)}m ago`;
  })();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
    >
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.heading}>Command Centre</Text>
        <LiveBadge label={`Updated ${refreshLabel}`} />
      </View>

      {/* GMV — hero number */}
      <GmvCard value={dashboard?.revenuePaise ?? 0} loading={!dashboard} />

      {/* Key stats row */}
      <View style={styles.statsRow}>
        <StatCard
          label="Active Orders"
          value={dashboard ? String(activeOrders) : "—"}
          sub={createdCount > 0 ? `${createdCount} new` : undefined}
          color={activeOrders > 0 ? AMBER : TEXT2}
          pulse
          onPress={() => goToOrders("created")}
        />
        <StatCard
          label="Platform Users"
          value={dashboard ? String(dashboard.users) : "—"}
          color={BLUE}
          onPress={goToUsers}
        />
        <StatCard
          label="Total Orders"
          value={dashboard ? String(Object.values(counts).reduce((a, b) => a + b, 0)) : "—"}
          color={TEXT2}
          onPress={() => goToOrders("all")}
        />
      </View>

      {/* Urgent alert */}
      {createdCount > 0 && (
        <Pressable style={styles.urgentBanner} onPress={() => goToOrders("created")}>
          <Text style={styles.urgentIcon}>⚡</Text>
          <Text style={styles.urgentText}>
            {createdCount} new order{createdCount > 1 ? "s" : ""} waiting for restaurant to accept
          </Text>
          <Text style={styles.urgentArrow}>→</Text>
        </Pressable>
      )}

      {/* Pipeline */}
      <SectionHeader title="Order Pipeline" />
      <View style={styles.pipelineCard}>
        <PipelineStrip counts={counts} onPressStage={goToOrders} />
      </View>

      {/* Delivery outcomes */}
      <SectionHeader title="Today's Outcomes" />
      <View style={styles.pipelineCard}>
        <DeliveryRow counts={counts} onPressStatus={goToOrders} />
      </View>

      {/* Payments */}
      {dashboard && dashboard.payments.length > 0 && (
        <>
          <SectionHeader title="Payments" />
          <View style={styles.payCard}>
            {dashboard.payments.map((p, i) => (
              <PaymentRow key={i} p={p} last={i === dashboard.payments.length - 1} />
            ))}
          </View>
        </>
      )}

      {/* Recent orders feed */}
      <SectionHeader title="Recent Orders" />
      {loading && !dashboard
        ? <View style={styles.skeletonWrap}>
            {[80, 80, 68, 80, 68].map((h, i) => (
              <View key={i} style={[styles.skeletonRow, { height: h }]} />
            ))}
          </View>
        : <OrderFeed orders={dashboard?.recentOrders ?? []} counts={counts} onPressOrder={id => setFeedDetailId(id)} />
      }
      <OrderDetailSheet
        orderId={feedDetailId}
        hint={feedDetailId ? (() => { const o = dashboard?.recentOrders.find(x => x.id === feedDetailId); return o ? { restaurant_name: o.restaurant_name, total_paise: o.total_paise, status: o.status } : undefined; })() : undefined}
        onClose={() => setFeedDetailId(null)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  content:   { padding: 16, paddingBottom: 56 },
  centered:  { flex: 1, backgroundColor: BG, justifyContent: "center", alignItems: "center", padding: 32 },

  // Header
  header:   { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 18 },
  heading:  { color: TEXT, fontSize: 22, fontWeight: "800", letterSpacing: -0.5 },
  liveBadge:{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: GREEN + "15", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1, borderColor: GREEN + "30" },
  liveDot:  { width: 6, height: 6, borderRadius: 3, backgroundColor: GREEN },
  liveTxt:  { color: GREEN, fontSize: 11, fontWeight: "600" },

  // GMV hero
  gmvCard:  { backgroundColor: CARD, borderRadius: 18, padding: 22, marginBottom: 12, borderWidth: 1, borderColor: GREEN + "25", overflow: "hidden" },
  gmvLabel: { color: TEXT2, fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1.5, marginBottom: 6 },
  gmvValue: { color: GREEN, fontSize: 40, fontWeight: "900", letterSpacing: -1.5 },
  gmvGlow:  { position: "absolute", bottom: -30, left: -20, width: 180, height: 80, backgroundColor: GREEN + "12", borderRadius: 90, transform: [{ scaleX: 2 }] },

  // Stats row
  statsRow:        { flexDirection: "row", gap: 8, marginBottom: 12 },
  statCard:        { flex: 1, backgroundColor: CARD, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: BORDER, overflow: "hidden" },
  statCardPressed: { opacity: 0.7 },
  statChevron:     { position: "absolute", top: 8, right: 10, color: TEXT3, fontSize: 16, fontWeight: "300" },
  statValue:       { color: TEXT, fontSize: 20, fontWeight: "800", letterSpacing: -0.5 },
  statLabel:       { color: TEXT2, fontSize: 10, fontWeight: "600", marginTop: 3, textTransform: "uppercase", letterSpacing: 0.5 },
  statSub:         { fontSize: 10, fontWeight: "700", marginTop: 2 },

  // Urgent banner
  urgentBanner: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: AMBER + "12", borderRadius: 10, padding: 13, marginBottom: 18, borderWidth: 1, borderColor: AMBER + "35" },
  urgentIcon:   { fontSize: 14 },
  urgentText:   { color: AMBER, fontSize: 13, fontWeight: "700", flex: 1 },
  urgentArrow:  { color: AMBER, fontSize: 16, fontWeight: "700" },

  // Section headers
  sectionHeader: { color: TEXT3, fontSize: 10, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1.5, marginBottom: 8, marginTop: 6 },

  // Pipeline
  pipelineCard:   { backgroundColor: CARD, borderRadius: 14, marginBottom: 16, borderWidth: 1, borderColor: BORDER, overflow: "hidden" },
  pipelineScroll: { paddingVertical: 4 },
  pipelineRow:    { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, gap: 4 },
  pipelineCell:   { alignItems: "center", borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: BORDER, minWidth: 52 },
  pipCount:       { fontSize: 20, fontWeight: "800", letterSpacing: -0.5 },
  pipLabel:       { fontSize: 9, fontWeight: "700", marginTop: 2, letterSpacing: 0.5 },
  pipArrow:       { fontSize: 9, marginTop: 3 },
  pipelineArrow:  { fontSize: 18, fontWeight: "300", paddingHorizontal: 1, marginTop: -2 },

  // Delivery outcomes
  deliveryRow:     { flexDirection: "row", paddingVertical: 16 },
  deliveryCell:    { flex: 1, alignItems: "center" },
  deliveryDivider: { width: 1, backgroundColor: BORDER, marginVertical: 4 },
  deliveryNum:     { fontSize: 28, fontWeight: "800", letterSpacing: -0.5 },
  deliveryLbl:     { color: TEXT2, fontSize: 11, fontWeight: "600", marginTop: 2 },

  // Payments
  payCard:       { backgroundColor: CARD, borderRadius: 14, marginBottom: 16, borderWidth: 1, borderColor: BORDER, overflow: "hidden" },
  payRow:        { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 13, gap: 10 },
  payRowBorder:  { borderBottomWidth: 1, borderBottomColor: BORDER },
  payDot:        { width: 8, height: 8, borderRadius: 4 },
  payProvider:   { color: TEXT, fontSize: 13, fontWeight: "700", flex: 1 },
  payStatus:     { color: TEXT2, fontSize: 12 },
  payCount:      { color: TEXT, fontSize: 16, fontWeight: "800", minWidth: 28, textAlign: "right" },

  // Feed
  feedCard:        { flexDirection: "row", backgroundColor: CARD, borderRadius: 12, marginBottom: 7, borderWidth: 1, borderColor: BORDER, overflow: "hidden" },
  feedCardUrgent:  { borderColor: AMBER + "50" },
  feedAccent:      { width: 3 },
  feedBody:        { flex: 1, padding: 12 },
  feedTop:         { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 5 },
  feedTopRight:    { flexDirection: "row", alignItems: "center", gap: 6 },
  feedChevron:     { color: TEXT3, fontSize: 16 },
  feedLeft:        { flexDirection: "row", alignItems: "center", gap: 7 },
  feedId:          { color: TEXT, fontSize: 13, fontWeight: "800" },
  feedUrgentBadge: { backgroundColor: AMBER + "22", borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2 },
  feedAmount:      { color: TEXT, fontSize: 13, fontWeight: "700" },
  feedBottom:      { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  feedRestaurant:  { color: TEXT2, fontSize: 12 },
  feedCustomer:    { color: TEXT3, fontSize: 11, marginTop: 2 },
  feedRight:       { flexDirection: "row", alignItems: "center", gap: 6 },
  feedTime:        { color: TEXT3, fontSize: 10 },
  feedChip:        { borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 },
  feedChipText:    { fontSize: 9, fontWeight: "800", letterSpacing: 0.3 },
  feedUrgentBadgeText: { color: AMBER, fontSize: 9, fontWeight: "800" },
  emptyFeed:       { color: TEXT2, textAlign: "center", paddingVertical: 24, fontSize: 14 },

  // Error
  errorIcon:    { fontSize: 32, marginBottom: 12, color: AMBER },
  errorText:    { color: TEXT2, fontSize: 14, textAlign: "center", marginBottom: 20 },
  retryBtn:     { backgroundColor: RED, borderRadius: 10, paddingHorizontal: 28, paddingVertical: 11 },
  retryBtnText: { color: TEXT, fontWeight: "700", fontSize: 14 },

  // Skeleton
  skeletonWrap: { gap: 7 },
  skeletonRow:  { backgroundColor: CARD2, borderRadius: 12, borderWidth: 1, borderColor: BORDER },
});

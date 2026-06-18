import React, { useCallback, useEffect, useRef, useState } from "react";

import {
  Animated,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { AdminDashboard } from "../../types";
import { OrderDetailSheet } from "../../components/OrderDetailSheet";
import { formatCurrency, useOperation } from "../../utils";
import { AdminTabParamList } from "../../navigation/types";
import { colors, radius, alpha, shadows, type as t, modeFor } from "../../theme";
import { Badge, Button, Card, EmptyState, FadeSlideIn, PressableScale, SectionLabel, StatCard, StatRow } from "../../components/ui";

type AdminNav = BottomTabNavigationProp<AdminTabParamList>;

const RED    = colors.danger;
const GREEN  = colors.success;
const AMBER  = colors.warning;
const BLUE   = colors.info;
const PURPLE = colors.purple;
const TEXT2  = colors.sub;
const TEXT3  = colors.borderStrong;

// Order flow pipeline — defines the delivery journey in order
const PIPELINE: Array<{ key: string; label: string; short: string; color: string }> = [
  { key: "created",          label: "New",       short: "NEW",   color: AMBER  },
  { key: "accepted",         label: "Accepted",  short: "ACCPT", color: BLUE   },
  { key: "preparing",        label: "Preparing", short: "PREP",  color: PURPLE },
  { key: "ready",            label: "Ready",     short: "READY", color: colors.teal },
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
    <Card style={styles.gmvCard} glow={GREEN}>
      <Text style={styles.gmvLabel}>GMV Today</Text>
      <Text style={styles.gmvValue} numberOfLines={1} adjustsFontSizeToFit>
        {loading ? "—" : formatCurrency(value)}
      </Text>
      <View style={styles.gmvGlow} pointerEvents="none" />
    </Card>
  );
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
              <PressableScale
                haptic="selection"
                scaleTo={0.94}
                style={[
                  styles.pipelineCell,
                  hot && { borderColor: alpha(stage.color, "60"), backgroundColor: alpha(stage.color, "10") },
                ]}
                onPress={() => onPressStage?.(stage.key)}
              >
                <Text style={[styles.pipCount, { color: hot ? stage.color : TEXT3 }]}>
                  {count}
                </Text>
                <Text style={[styles.pipLabel, { color: hot ? TEXT2 : TEXT3 }]}>{stage.short}</Text>
                {hot && <Text style={[styles.pipArrow, { color: alpha(stage.color, "80") }]}>↗</Text>}
              </PressableScale>
              {i < active.length - 1 && (
                <Text style={[styles.pipelineArrow, { color: hot ? alpha(stage.color, "80") : TEXT3 }]}>›</Text>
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
      <PressableScale
        haptic="light"
        containerStyle={{ flex: 1 }}
        style={styles.deliveryCell}
        onPress={() => onPressStatus?.("delivered")}
      >
        <Text style={[styles.deliveryNum, { color: GREEN }]}>{delivered}</Text>
        <Text style={styles.deliveryLbl}>Delivered ↗</Text>
      </PressableScale>
      <View style={styles.deliveryDivider} />
      <PressableScale
        haptic="light"
        containerStyle={{ flex: 1 }}
        style={styles.deliveryCell}
        onPress={() => onPressStatus?.("cancelled")}
      >
        <Text style={[styles.deliveryNum, { color: RED }]}>{cancelled}</Text>
        <Text style={styles.deliveryLbl}>Cancelled ↗</Text>
      </PressableScale>
      <View style={styles.deliveryDivider} />
      <View style={[styles.deliveryCell, { flex: 1 }]}>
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
    return (
      <EmptyState
        icon="pulse-outline"
        title="No orders yet"
        subtitle="New orders will appear here in real time."
        tint={PURPLE}
      />
    );
  }

  return (
    <Card unpadded style={styles.feedCard}>
      {orders.map((order, idx) => {
        const color = colorOf(order.status);
        const mins = order.created_at
          ? Math.floor((Date.now() - new Date(order.created_at).getTime()) / 60000)
          : null;
        const timeStr = mins === null ? "" : mins < 1 ? "just now" : mins < 60 ? `${mins}m ago` : `${Math.floor(mins / 60)}h ago`;
        const urgent = mins !== null && mins > 10 && ["created", "accepted"].includes(order.status);
        return (
          <FadeSlideIn key={order.id} index={idx} stagger={40}>
            <PressableScale
              haptic="light"
              scaleTo={0.985}
              style={[styles.feedRow, idx < orders.length - 1 && styles.feedRowBorder]}
              onPress={() => onPressOrder?.(order.id)}
            >
              <View style={[styles.feedAccent, { backgroundColor: color }]} />
              <View style={styles.feedBody}>
                <View style={styles.feedTop}>
                  <View style={styles.feedLeft}>
                    <Text style={styles.feedId}>#{order.id.slice(-8).toUpperCase()}</Text>
                    {order.order_type ? (() => {
                      const m = modeFor(order.order_type);
                      return (
                        <View style={[styles.feedModeChip, { backgroundColor: m.faded }]}>
                          <Ionicons name={m.icon} size={10} color={m.color} />
                          <Text style={[styles.feedModeText, { color: m.color }]}>{m.label}</Text>
                        </View>
                      );
                    })() : null}
                    {urgent && <Badge label="SLOW" color={AMBER} />}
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
                    <Badge status={order.status} color={color} />
                  </View>
                </View>
              </View>
            </PressableScale>
          </FadeSlideIn>
        );
      })}
    </Card>
  );
}

export function AdminDashboardScreen() {
  const insets = useSafeAreaInsets();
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
        <EmptyState
          icon="warning-outline"
          title="Could not load dashboard"
          subtitle={error}
          tint={AMBER}
          ctaLabel="Retry"
          onCtaPress={() => load()}
        />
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
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
    >
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.heading}>Command Centre</Text>
        <LiveBadge label={`LIVE · ${refreshLabel}`} />
      </View>

      {/* GMV — hero number */}
      <FadeSlideIn index={0}>
        <GmvCard value={dashboard?.revenuePaise ?? 0} loading={!dashboard} />
      </FadeSlideIn>

      {/* Key stats row */}
      <FadeSlideIn index={1}>
        <StatRow style={styles.statsRow}>
          <PressableScale haptic="light" onPress={() => goToOrders("created")}>
            <StatCard
              label="Active"
              value={dashboard ? String(activeOrders) : "—"}
              tint={activeOrders > 0 ? AMBER : TEXT2}
              icon="flash-outline"
              trend={createdCount > 0 ? `${createdCount} new` : undefined}
              glow={createdCount > 0}
            />
          </PressableScale>
          <PressableScale haptic="light" onPress={goToUsers}>
            <StatCard
              label="Users"
              value={dashboard ? String(dashboard.users) : "—"}
              tint={BLUE}
              icon="people-outline"
            />
          </PressableScale>
          <PressableScale haptic="light" onPress={() => goToOrders("all")}>
            <StatCard
              label="Orders"
              value={dashboard ? String(Object.values(counts).reduce((a, b) => a + b, 0)) : "—"}
              tint={PURPLE}
              icon="receipt-outline"
            />
          </PressableScale>
        </StatRow>
      </FadeSlideIn>

      {/* Urgent alert */}
      {createdCount > 0 && (
        <PressableScale haptic="light" style={styles.urgentBanner} onPress={() => goToOrders("created")}>
          <Text style={styles.urgentIcon}>⚡</Text>
          <Text style={styles.urgentText}>
            {createdCount} new order{createdCount > 1 ? "s" : ""} waiting for restaurant to accept
          </Text>
          <Text style={styles.urgentArrow}>→</Text>
        </PressableScale>
      )}

      {/* Pipeline */}
      <FadeSlideIn index={2}>
        <SectionLabel line style={styles.sectionGap}>Order Pipeline</SectionLabel>
        <Card unpadded style={styles.pipelineCard}>
          <PipelineStrip counts={counts} onPressStage={goToOrders} />
        </Card>
      </FadeSlideIn>

      {/* Delivery outcomes */}
      <FadeSlideIn index={3}>
        <SectionLabel line style={styles.sectionGap}>Today's Outcomes</SectionLabel>
        <Card unpadded style={styles.pipelineCard}>
          <DeliveryRow counts={counts} onPressStatus={goToOrders} />
        </Card>
      </FadeSlideIn>

      {/* Payments */}
      {dashboard && dashboard.payments.length > 0 && (
        <FadeSlideIn index={4}>
          <SectionLabel line style={styles.sectionGap}>Payments</SectionLabel>
          <Card unpadded style={styles.pipelineCard}>
            {dashboard.payments.map((p, i) => (
              <PaymentRow key={i} p={p} last={i === dashboard.payments.length - 1} />
            ))}
          </Card>
        </FadeSlideIn>
      )}

      {/* Recent orders feed */}
      <SectionLabel line style={styles.sectionGap}>Recent Orders</SectionLabel>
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
  container: { flex: 1, backgroundColor: colors.bg },
  content:   { padding: 16, paddingBottom: 56 },
  centered:  { flex: 1, backgroundColor: colors.bg, justifyContent: "center", alignItems: "center", padding: 32 },

  // Header
  header:   { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 18 },
  heading:  { ...t.title },
  liveBadge:{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: alpha(GREEN, "15"), borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1, borderColor: alpha(GREEN, "30") },
  liveDot:  { width: 6, height: 6, borderRadius: 3, backgroundColor: GREEN, ...shadows.glow(GREEN) },
  liveTxt:  { color: GREEN, fontSize: 10, fontWeight: "700", letterSpacing: 0.6 },

  // GMV hero
  gmvCard:  { padding: 22, marginBottom: 12, overflow: "hidden" },
  gmvLabel: { ...t.label, color: TEXT2, marginBottom: 6 },
  gmvValue: { color: GREEN, fontSize: 40, fontWeight: "900", letterSpacing: -1.5, fontVariant: ["tabular-nums"] },
  gmvGlow:  { position: "absolute", bottom: -30, left: -20, width: 180, height: 80, backgroundColor: alpha(GREEN, "12"), borderRadius: 90, transform: [{ scaleX: 2 }] },

  // Stats row
  statsRow: { marginBottom: 12 },

  // Urgent banner
  urgentBanner: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: alpha(AMBER, "12"), borderRadius: radius.md, padding: 13, marginBottom: 18, borderWidth: 1, borderColor: alpha(AMBER, "35") },
  urgentIcon:   { fontSize: 14 },
  urgentText:   { color: AMBER, fontSize: 13, fontWeight: "700", flex: 1 },
  urgentArrow:  { color: AMBER, fontSize: 16, fontWeight: "700" },

  // Sections
  sectionGap: { marginTop: 6 },

  // Pipeline
  pipelineCard:   { marginBottom: 16, overflow: "hidden" },
  pipelineScroll: { paddingVertical: 4 },
  pipelineRow:    { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, gap: 4 },
  pipelineCell:   { alignItems: "center", borderRadius: radius.md, paddingVertical: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.border, minWidth: 52 },
  pipCount:       { fontSize: 20, fontWeight: "800", letterSpacing: -0.5, fontVariant: ["tabular-nums"] },
  pipLabel:       { fontSize: 9, fontWeight: "700", marginTop: 2, letterSpacing: 0.5 },
  pipArrow:       { fontSize: 9, marginTop: 3 },
  pipelineArrow:  { fontSize: 18, fontWeight: "300", paddingHorizontal: 1, marginTop: -2 },

  // Delivery outcomes
  deliveryRow:     { flexDirection: "row", paddingVertical: 16 },
  deliveryCell:    { flex: 1, alignItems: "center" },
  deliveryDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.borderLight, marginVertical: 4 },
  deliveryNum:     { fontSize: 28, fontWeight: "800", letterSpacing: -0.5, fontVariant: ["tabular-nums"] },
  deliveryLbl:     { color: TEXT2, fontSize: 11, fontWeight: "600", marginTop: 2 },

  // Payments
  payRow:        { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 13, gap: 10 },
  payRowBorder:  { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  payDot:        { width: 8, height: 8, borderRadius: 4 },
  payProvider:   { color: colors.text, fontSize: 13, fontWeight: "700", flex: 1 },
  payStatus:     { color: TEXT2, fontSize: 12 },
  payCount:      { color: colors.text, fontSize: 16, fontWeight: "800", minWidth: 28, textAlign: "right", fontVariant: ["tabular-nums"] },

  // Feed
  feedCard:        { overflow: "hidden" },
  feedRow:         { flexDirection: "row", overflow: "hidden" },
  feedRowBorder:   { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  feedAccent:      { width: 3 },
  feedBody:        { flex: 1, padding: 12 },
  feedTop:         { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 5 },
  feedTopRight:    { flexDirection: "row", alignItems: "center", gap: 6 },
  feedChevron:     { color: TEXT3, fontSize: 16 },
  feedLeft:        { flexDirection: "row", alignItems: "center", gap: 7 },
  feedModeChip:    { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.xs },
  feedModeText:    { fontSize: 10, fontWeight: "700", letterSpacing: 0.2 },
  feedId:          { color: colors.text, fontSize: 13, fontWeight: "800" },
  feedAmount:      { color: colors.text, fontSize: 13, fontWeight: "700", fontVariant: ["tabular-nums"] },
  feedBottom:      { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  feedRestaurant:  { color: TEXT2, fontSize: 12 },
  feedCustomer:    { color: colors.muted, fontSize: 11, marginTop: 2 },
  feedRight:       { flexDirection: "row", alignItems: "center", gap: 6 },
  feedTime:        { color: colors.muted, fontSize: 10 },

  // Skeleton
  skeletonWrap: { gap: 7 },
  skeletonRow:  { backgroundColor: colors.cardAlt, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
});

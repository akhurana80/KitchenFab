import React, { useCallback, useEffect, useRef, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import {
  Alert,
  Animated,
  FlatList,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Vibration,
  View,
} from "react-native";
import * as Notifications from "expo-notifications";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { useOperation } from "../../utils";

// Show new-order alerts even while the app is foregrounded. Works with LOCAL
// notifications, which (unlike remote push tokens) function in Expo Go on iOS —
// so manual testers get a new-order banner + sound for EVERY restaurant.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

async function notifyNewOrder(restaurantName?: string) {
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: "New order received 🛎️",
        body: `${restaurantName ?? "Your restaurant"} has a new order — tap to view.`,
        sound: true,
      },
      trigger: null, // present immediately
    });
  } catch {
    /* local notifications unavailable (e.g. Android Expo Go) — vibration still fires */
  }
}
import { RestaurantOrderSkeleton } from "../../components/Skeleton";
import { Toast } from "../../components/Toast";
import { OrderDetailSheet } from "../../components/OrderDetailSheet";
import { colors, radius, alpha, type as t, modeFor } from "../../theme";
import { Badge, Button, Card, Celebration, EmptyState, FadeSlideIn, PressableScale, SectionLabel } from "../../components/ui";
import { haptics } from "../../utils/haptics";

const RED = colors.danger;
const GREEN = colors.success;
const AMBER = colors.warning;
const BLUE = colors.info;
const PURPLE = colors.purple;
const TEXT = colors.text;
const TEXT2 = colors.sub;
const TEXT3 = colors.faint;

type Restaurant = { id: string; name: string; address?: string | null; approval_status: string; onboarding_status: string };
type Order = {
  id: string;
  status: string;
  total_paise: number;
  created_at?: string;
  order_type?: "delivery" | "pickup" | "dine_in" | "quick_dine_in";
  party_size?: number;
  scheduled_at?: string;
  table_number?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  driver_name?: string | null;
  driver_phone?: string | null;
};

function elapsedLabel(created_at?: string): { label: string; urgent: boolean; critical: boolean } {
  if (!created_at) return { label: "", urgent: false, critical: false };
  const mins = Math.floor((Date.now() - new Date(created_at).getTime()) / 60000);
  if (mins < 1) return { label: "Just now", urgent: false, critical: false };
  if (mins < 5) return { label: `${mins}m ago`, urgent: false, critical: false };
  if (mins < 10) return { label: `${mins}m ago`, urgent: true, critical: false };
  return { label: `${mins}m ago`, urgent: true, critical: true };
}

/** Order-type detail suffix (table / party / time) shown next to the mode chip. */
function orderTypeDetails(order: Order): string {
  if (order.order_type === "quick_dine_in") {
    return order.table_number ? `Table ${order.table_number}` : "Table TBD";
  }
  if (order.order_type === "dine_in") {
    const party = order.party_size ? `${order.party_size}p` : "";
    const time = order.scheduled_at
      ? new Date(order.scheduled_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })
      : "ASAP";
    return [party, time].filter(Boolean).join(" · ");
  }
  return "";
}

/** Unified mode chip — same icon + color everywhere an order type appears. */
function ModeChip({ orderType }: { orderType?: string | null }) {
  const m = modeFor(orderType);
  return (
    <View style={[modeChipStyles.chip, { backgroundColor: m.faded }]}>
      <Ionicons name={m.icon} size={11} color={m.color} />
      <Text style={[modeChipStyles.text, { color: m.color }]}>{m.label}</Text>
    </View>
  );
}

const modeChipStyles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.xs,
  },
  text: { fontSize: 11, fontWeight: "700", letterSpacing: 0.2 },
});

function statusAccent(status: string): string {
  const map: Record<string, string> = {
    pending: AMBER,
    created: AMBER,
    on_the_way: AMBER,
    table_requested: BLUE,
    accepted: GREEN,
    preparing: PURPLE,
    ready: colors.teal,
    dine_in_arrived: BLUE,
  };
  return map[status] ?? colors.borderLight;
}

function toWhatsApp(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length === 12) return digits;
  if (digits.startsWith("0") && digits.length === 11) return "91" + digits.slice(1);
  if (digits.length === 10) return "91" + digits;
  return digits;
}

function PulsingDriverChip() {
  const anim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 0.25, duration: 500, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 1,    duration: 500, useNativeDriver: true }),
      ])
    ).start();
  }, [anim]);
  return (
    <Animated.View style={[styles.personChip, styles.noDriverChip, { opacity: anim }]}>
      <Text style={styles.personIcon}>🛵</Text>
      <View>
        <Text style={[styles.personName, { color: RED }]}>No Driver Yet</Text>
        <Text style={[styles.personPhone, { color: alpha(RED, "AA") }]}>Awaiting assignment</Text>
      </View>
    </Animated.View>
  );
}

function PulsingDot({ color }: { color: string }) {
  const anim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 0.3, duration: 700, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 1, duration: 700, useNativeDriver: true }),
      ])
    ).start();
  }, [anim]);
  return <Animated.View style={[styles.dot, { backgroundColor: color, opacity: anim }]} />;
}

type Tab = "dine_in" | "quick_dine_in" | "delivery" | "pickup" | "history";

type HistoryOrder = {
  id: string; status: string; total_paise: number;
  order_type?: "delivery" | "pickup" | "dine_in" | "quick_dine_in";
  party_size?: number; scheduled_at?: string; created_at?: string;
  table_number?: string | null;
  customer_name?: string | null; customer_phone?: string | null;
};

/** Icon tab bar with a spring-animated active indicator pill + count badges. */
function TabBar<T extends string>({
  tabs,
  active,
  onChange,
  counts,
  iconSize = 22,
  style,
}: {
  tabs: ReadonlyArray<readonly [T, string, string, string]>;
  active: T;
  onChange: (tab: T) => void;
  counts?: Partial<Record<T, number>>;
  iconSize?: number;
  style?: object;
}) {
  const PAD = 4;
  const GAP = 4;
  const [rowWidth, setRowWidth] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const idx = Math.max(0, tabs.findIndex(([tab]) => tab === active));
  const cell = rowWidth > 0 ? (rowWidth - PAD * 2 - GAP * (tabs.length - 1)) / tabs.length : 0;

  useEffect(() => {
    if (cell > 0) {
      Animated.spring(x, {
        toValue: PAD + idx * (cell + GAP),
        useNativeDriver: true,
        speed: 16,
        bounciness: 7,
      }).start();
    }
  }, [idx, cell, x]);

  const activeColor = tabs[idx]?.[3] ?? colors.brand;

  return (
    <View style={[styles.tabRow, style]} onLayout={e => setRowWidth(e.nativeEvent.layout.width)}>
      {cell > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.tabIndicator,
            {
              width: cell,
              backgroundColor: alpha(activeColor, "1E"),
              borderColor: alpha(activeColor, "66"),
              transform: [{ translateX: x }],
            },
          ]}
        />
      )}
      {tabs.map(([tab, iconOff, iconOn, color]) => {
        const isActive = active === tab;
        const count = counts?.[tab] ?? 0;
        return (
          <Pressable
            key={tab}
            style={styles.tabBtn}
            onPress={() => {
              haptics.selection();
              onChange(tab);
            }}
          >
            <Ionicons
              name={(isActive ? iconOn : iconOff) as any}
              size={iconSize}
              color={isActive ? color : colors.text}
            />
            {count > 0 && (
              <View style={styles.tabCount}>
                <Text style={styles.tabCountText}>{count > 9 ? "9+" : count}</Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

function statusLabelHistory(status: string): string {
  const map: Record<string, string> = {
    picked_up: "Picked Up", delivered: "Delivered",
    completed: "Completed", cancelled: "Cancelled",
  };
  return map[status] ?? status.replace(/_/g, " ");
}

function statusColorHistory(status: string): string {
  if (status === "cancelled") return RED;
  if (status === "delivered" || status === "picked_up" || status === "completed") return GREEN;
  return TEXT2;
}

const ACTION_STATUSES = ["pending", "created", "on_the_way", "table_requested", "dine_in_arrived"];

export function RestaurantOrdersScreen() {
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [restaurant, setRestaurant] = useState<Restaurant | null | undefined>(undefined);
  const [orders, setOrders] = useState<Order[]>([]);
  const [historyOrders, setHistoryOrders] = useState<HistoryOrder[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tick, setTick] = useState(0);
  const [activeTab, setActiveTab] = useState<Tab>("delivery");
  const [historyTypeFilter, setHistoryTypeFilter] = useState<"all" | "dine_in" | "quick_dine_in" | "delivery" | "pickup">("all");
  const [billExtras, setBillExtras] = useState<Record<string, string>>({});
  const [billNotes, setBillNotes] = useState<Record<string, string>>({});
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [viewMode, setViewMode] = useState<"list" | "board">("list");

  const prevActionIdsRef = useRef<Set<string>>(new Set());
  const isInitialLoadRef = useRef(true);

  const load = useCallback(async () => {
    const restaurants = await run("Loading restaurant", () => api.myRestaurants(token));
    if (!restaurants || restaurants.length === 0) { setRestaurant(null); return; }
    const r = restaurants[0];
    setRestaurant(r);
    const result = await run("Loading orders", () => api.restaurantOrders(token, r.id));
    if (result) setOrders(result);
  }, [token, run]);

  const loadHistory = useCallback(async (restaurantId: string, page: number, reset = false) => {
    setHistoryLoading(true);
    try {
      const result = await api.restaurantOrdersHistory(token, restaurantId, page);
      if (result) {
        setHistoryOrders(prev => reset ? result.items : [...prev, ...result.items]);
        setHistoryTotal(result.total);
        setHistoryPage(result.page);
      }
    } finally {
      setHistoryLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  // Ask for notification permission once (AuthContext skips this in Expo Go).
  // Local notifications need it to display the new-order banner.
  useEffect(() => {
    Notifications.requestPermissionsAsync().catch(() => {});
    if (Platform.OS === "android") {
      Notifications.setNotificationChannelAsync("orders", {
        name: "New Orders",
        importance: Notifications.AndroidImportance.MAX,
        sound: "default",
        vibrationPattern: [0, 250, 250, 250],
      }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (activeTab === "history" && restaurant?.id && historyOrders.length === 0) {
      void loadHistory(restaurant.id, 1, true);
    }
  }, [activeTab, restaurant?.id, loadHistory, historyOrders.length]);

  useEffect(() => {
    const id = setInterval(() => {
      setTick(t => t + 1);
      void load();
    }, 30000);
    return () => clearInterval(id);
  }, [load]);

  // Vibrate when new action-needed orders arrive from polling
  useEffect(() => {
    const actionIds = new Set(
      orders
        .filter(o => ACTION_STATUSES.includes(o.status))
        .map(o => o.id)
    );
    if (isInitialLoadRef.current) {
      isInitialLoadRef.current = false;
    } else {
      const hasNew = [...actionIds].some(id => !prevActionIdsRef.current.has(id));
      if (hasNew) {
        Vibration.vibrate([0, 200, 100, 200]);
        haptics.heavy();
        void notifyNewOrder(restaurant?.name);
      }
    }
    prevActionIdsRef.current = actionIds;
  }, [orders]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    if (activeTab === "history" && restaurant?.id) {
      await loadHistory(restaurant.id, 1, true);
    }
    setRefreshing(false);
  }, [load, activeTab, restaurant?.id, loadHistory]);

  async function accept(orderId: string) {
    await run("Accepting", async () => {
      await api.decideRestaurantOrder(token, orderId, "accepted");
      haptics.success();
      setCelebrate(true);
      Toast.show({ type: "success", text1: "Order accepted", position: "bottom" });
      await load();
    });
  }

  async function decline(orderId: string, shortId: string) {
    Alert.alert("Decline order?", `Turn away order #${shortId}?`, [
      { text: "Keep", style: "cancel" },
      { text: "Decline", style: "destructive", onPress: async () => {
        haptics.error();
        await run("Declining", async () => {
          await api.decideRestaurantOrder(token, orderId, "cancelled");
          await load();
        });
      }},
    ]);
  }

  async function confirmTable(orderId: string) {
    await run("Confirming table", async () => {
      await api.tableConfirm(token, orderId);
      haptics.success();
      Toast.show({ type: "success", text1: "Table confirmed", position: "bottom" });
      await load();
    });
  }

  async function declineTable(orderId: string, shortId: string) {
    Alert.alert("Decline table?", `Decline reservation #${shortId}?`, [
      { text: "Keep", style: "cancel" },
      { text: "Decline", style: "destructive", onPress: async () => {
        haptics.error();
        await run("Declining table", async () => {
          await api.tableDecline(token, orderId);
          await load();
        });
      }},
    ]);
  }

  async function sendBill(orderId: string, shortId: string) {
    const extraRupees = parseFloat(billExtras[orderId] ?? "0") || 0;
    const extraPaise = Math.round(extraRupees * 100);
    const note = billNotes[orderId]?.trim() || undefined;

    const doSend = async (paise: number, noteText?: string) => {
      await run("Sending bill", async () => {
        await api.sendBill(token, orderId, paise, noteText);
        setBillExtras(prev => { const next = { ...prev }; delete next[orderId]; return next; });
        setBillNotes(prev => { const next = { ...prev }; delete next[orderId]; return next; });
        haptics.success();
        Toast.show({ type: "success", text1: "Bill sent to customer", position: "bottom" });
        await load();
      });
    };

    if (Platform.OS === "ios") {
      Alert.prompt(
        "Send Bill",
        `Order #${shortId} — add extra charges (₹) if any, then send.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Send", onPress: async (val?: string) => {
            const paise = Math.round((parseFloat(val ?? "0") || 0) * 100);
            await doSend(paise, note);
          }},
        ],
        "plain-text",
        extraRupees > 0 ? String(extraRupees) : "",
        "decimal-pad"
      );
    } else {
      Alert.alert("Send Bill", `Order #${shortId} — extra charges: ₹${extraRupees}. Confirm?`, [
        { text: "Cancel", style: "cancel" },
        { text: "Send Bill", onPress: () => doSend(extraPaise, note) },
      ]);
    }
  }

  async function updateEta(orderId: string) {
    Alert.alert("Update Prep Time", "Set new estimated time:", [
      { text: "10 min", onPress: () => run("Updating ETA", () => api.updateOrderPrep(token, orderId, 10).then(() => load())) },
      { text: "15 min", onPress: () => run("Updating ETA", () => api.updateOrderPrep(token, orderId, 15).then(() => load())) },
      { text: "20 min", onPress: () => run("Updating ETA", () => api.updateOrderPrep(token, orderId, 20).then(() => load())) },
      { text: "30 min", onPress: () => run("Updating ETA", () => api.updateOrderPrep(token, orderId, 30).then(() => load())) },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  async function serveAndCharge(orderId: string, shortId: string, totalPaise: number) {
    Alert.alert(
      "Serve & Charge",
      `Mark order #${shortId} as served and charge ₹${Math.round(totalPaise / 100)} to the customer?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Serve & Charge",
          onPress: async () => {
            await run("Charging", async () => {
              await api.serveAndCharge(token, orderId);
              haptics.success();
              Toast.show({ type: "success", text1: "Order served & charged!", position: "bottom" });
              await load();
            });
          },
        },
      ]
    );
  }

  const tabFiltered = orders.filter(o => {
    if (activeTab === "dine_in")       return o.order_type === "dine_in";
    if (activeTab === "quick_dine_in") return o.order_type === "quick_dine_in";
    if (activeTab === "delivery")      return o.order_type === "delivery";
    if (activeTab === "pickup")        return o.order_type === "pickup";
    if (activeTab === "history")       return false;
    return true;
  });

  const historyFiltered = historyOrders.filter(o => {
    if (historyTypeFilter === "dine_in")       return o.order_type === "dine_in";
    if (historyTypeFilter === "quick_dine_in") return o.order_type === "quick_dine_in";
    if (historyTypeFilter === "delivery")      return o.order_type === "delivery";
    if (historyTypeFilter === "pickup")        return o.order_type === "pickup";
    return true;
  });

  const needsAction = tabFiltered.filter(o => ACTION_STATUSES.includes(o.status));
  const inProgress = tabFiltered.filter(o =>
    ["accepted", "preparing", "ready"].includes(o.status)
  );

  // KDS board buckets (rush-hour view) — same orders, grouped by kitchen stage.
  const kdsColumns: { key: string; label: string; color: string; items: Order[] }[] = [
    { key: "incoming",  label: "Incoming",  color: AMBER, items: needsAction },
    { key: "preparing", label: "Preparing", color: PURPLE, items: tabFiltered.filter(o => ["accepted", "preparing"].includes(o.status)) },
    { key: "ready",     label: "Ready",     color: GREEN, items: tabFiltered.filter(o => o.status === "ready") },
  ];

  // Per-type counts of action-needed orders for the tab badges.
  const actionCounts = orders.reduce<Partial<Record<Tab, number>>>((acc, o) => {
    if (!ACTION_STATUSES.includes(o.status)) return acc;
    const key = (o.order_type ?? "delivery") as Tab;
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});

  void tick;

  function renderOrder({ item, index }: { item: Order; index: number }) {
    const shortId = item.id.slice(-6).toUpperCase();
    const isQuickDineIn = item.order_type === "quick_dine_in";
    const isPending = (item.status === "pending" || item.status === "created") && !isQuickDineIn;
    const isOnTheWay = item.status === "on_the_way" && item.order_type === "pickup";
    const isQuickPending = isQuickDineIn && item.status === "created";
    const isTableRequested = item.status === "table_requested";
    const isArrived = item.status === "dine_in_arrived";
    const { label: timeLabel, urgent, critical } = elapsedLabel(item.created_at);
    const accent = statusAccent(item.status);
    const needsNow = isPending || isQuickPending || isTableRequested || isArrived || isOnTheWay;

    return (
      <FadeSlideIn index={index}>
        <PressableScale haptic="light" scaleTo={0.98} onPress={() => setDetailOrderId(item.id)}>
          <Card accent={accent} glow={needsNow ? AMBER : undefined} style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.cardHeaderLeft}>
                {needsNow && <PulsingDot color={accent} />}
                <View style={{ flex: 1 }}>
                  <Text style={styles.customerName} numberOfLines={1}>
                    👤 {item.customer_name ?? item.customer_phone ?? "Guest"}
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 }}>
                    <Text style={styles.orderId}>#{shortId}</Text>
                    <ModeChip orderType={item.order_type} />
                    {orderTypeDetails(item) ? <Text style={styles.orderType}>{orderTypeDetails(item)}</Text> : null}
                  </View>
                </View>
              </View>
              <View style={styles.cardHeaderRight}>
                {timeLabel ? (
                  <Text style={[styles.timeLabel, critical && styles.timeCritical, urgent && !critical && styles.timeUrgent]}>
                    {timeLabel}
                  </Text>
                ) : null}
                <Text style={styles.amount}>₹{Math.round(item.total_paise / 100)}</Text>
              </View>
            </View>

            {/* Customer & driver info */}
            <View style={styles.peopleRow}>
              {(item.customer_name || item.customer_phone) && (
                <PressableScale
                  haptic="light"
                  containerStyle={{ flex: 1 }}
                  style={styles.personChip}
                  onPress={() => {
                    if (!item.customer_phone) return;
                    Alert.alert(item.customer_name ?? "Customer", item.customer_phone, [
                      { text: "Call", onPress: () => Linking.openURL(`tel:${item.customer_phone}`) },
                      { text: "WhatsApp", onPress: () => Linking.openURL(`whatsapp://send?phone=${toWhatsApp(item.customer_phone!)}`) },
                      { text: "Cancel", style: "cancel" },
                    ]);
                  }}
                >
                  <Text style={styles.personIcon}>👤</Text>
                  <View>
                    <Text style={styles.personName}>{item.customer_name ?? "Customer"}</Text>
                    {item.customer_phone && <Text style={styles.personPhone}>{item.customer_phone}</Text>}
                  </View>
                </PressableScale>
              )}
              {item.order_type === "delivery" && (
                item.driver_name || item.driver_phone ? (
                  <PressableScale
                    haptic="light"
                    containerStyle={{ flex: 1 }}
                    style={[styles.personChip, styles.driverChip]}
                    onPress={() => {
                      if (!item.driver_phone) return;
                      Alert.alert(item.driver_name ?? "Driver", item.driver_phone, [
                        { text: "Call", onPress: () => Linking.openURL(`tel:${item.driver_phone}`) },
                        { text: "WhatsApp", onPress: () => Linking.openURL(`whatsapp://send?phone=${toWhatsApp(item.driver_phone!)}`) },
                        { text: "Cancel", style: "cancel" },
                      ]);
                    }}
                  >
                    <Text style={styles.personIcon}>🛵</Text>
                    <View>
                      <Text style={[styles.personName, { color: BLUE }]}>{item.driver_name ?? "Driver"}</Text>
                      {item.driver_phone && <Text style={styles.personPhone}>{item.driver_phone}</Text>}
                    </View>
                  </PressableScale>
                ) : (
                  <PulsingDriverChip />
                )
              )}
            </View>

            {/* Action zone */}
            {isQuickPending && (
              <View style={styles.actionRow}>
                <Button
                  title="⚡  Start Preparing"
                  accent={AMBER}
                  haptic="medium"
                  containerStyle={{ flex: 1 }}
                  onPress={() => accept(item.id)}
                />
              </View>
            )}

            {isPending && (
              <View style={styles.actionRow}>
                <Button
                  title="Accept"
                  variant="success"
                  haptic="success"
                  icon={<Ionicons name="checkmark" size={16} color="#FFFFFF" />}
                  containerStyle={{ flex: 1 }}
                  onPress={() => accept(item.id)}
                />
                <Button
                  title="Decline"
                  variant="danger"
                  haptic="warning"
                  icon={<Ionicons name="close" size={16} color={RED} />}
                  containerStyle={{ flex: 1 }}
                  onPress={() => decline(item.id, shortId)}
                />
              </View>
            )}

            {isOnTheWay && (
              <View style={styles.onTheWayBanner}>
                <Text style={{ fontSize: 16 }}>🚶</Text>
                <Text style={styles.onTheWayText}>
                  Customer is on the way · deposit paid
                </Text>
              </View>
            )}

            {isTableRequested && (
              <View style={styles.actionRow}>
                <Button
                  title="Confirm Table"
                  variant="success"
                  haptic="success"
                  icon={<Ionicons name="checkmark" size={16} color="#FFFFFF" />}
                  containerStyle={{ flex: 1 }}
                  onPress={() => confirmTable(item.id)}
                />
                <Button
                  title="Decline"
                  variant="danger"
                  haptic="warning"
                  icon={<Ionicons name="close" size={16} color={RED} />}
                  containerStyle={{ flex: 1 }}
                  onPress={() => declineTable(item.id, shortId)}
                />
              </View>
            )}

            {isArrived && (
              <View style={{ marginTop: 10 }}>
                {Platform.OS !== "ios" && (
                  <>
                    <View style={styles.extrasRow}>
                      <Text style={styles.extrasLabel}>Extra charges (₹)</Text>
                      <TextInput
                        style={styles.extrasInput}
                        value={billExtras[item.id] ?? ""}
                        onChangeText={v => setBillExtras(prev => ({ ...prev, [item.id]: v }))}
                        placeholder="0"
                        placeholderTextColor={colors.muted}
                        keyboardType="decimal-pad"
                      />
                    </View>
                    <TextInput
                      style={[styles.extrasInput, { width: "100%", textAlign: "left", marginBottom: 8, paddingHorizontal: 12 }]}
                      value={billNotes[item.id] ?? ""}
                      onChangeText={v => setBillNotes(prev => ({ ...prev, [item.id]: v }))}
                      placeholder="Reason for extra charges (optional)"
                      placeholderTextColor={colors.muted}
                    />
                  </>
                )}
                <Button
                  title="🧾  Send Bill"
                  variant="ghost"
                  accent={AMBER}
                  haptic="medium"
                  onPress={() => sendBill(item.id, shortId)}
                />
              </View>
            )}

            {/* Update ETA button — not needed for quick dine-in (customer is at the table) */}
            {(item.status === "accepted" || item.status === "preparing") && item.order_type !== "quick_dine_in" && item.order_type !== "pickup" && (
              <Button
                title="🕐  Update ETA"
                variant="ghost"
                accent={AMBER}
                size="sm"
                style={{ marginTop: 8 }}
                onPress={() => updateEta(item.id)}
              />
            )}

            {/* Mark Preparing — for pickup, only after customer pays 50% deposit (on_the_way) */}
            {(item.status === "accepted" || item.status === "on_the_way") && !isQuickDineIn && (
              <>
                {item.order_type === "pickup" && item.status === "accepted" ? (
                  <View style={styles.waitingBlock}>
                    <Text style={styles.waitingTitle}>🍳  Start Preparing</Text>
                    <Text style={styles.waitingSub}>Waiting for customer to head over (taps “I'm On My Way”)</Text>
                  </View>
                ) : (
                  <Button
                    title="🍳  Start Preparing"
                    variant="ghost"
                    accent={GREEN}
                    haptic="medium"
                    style={{ marginTop: 10 }}
                    onPress={async () => {
                      await run("Marking preparing", async () => {
                        await api.updateOrderStatus(token, item.id, "preparing");
                        await load();
                      });
                    }}
                  />
                )}
              </>
            )}

            {/* Mark Ready button for preparing orders (non-quick dine-in) */}
            {item.status === "preparing" && !isQuickDineIn && (
              <Button
                title="✓  Mark Ready"
                variant="ghost"
                accent={PURPLE}
                haptic="medium"
                style={{ marginTop: 10 }}
                onPress={async () => {
                  await run("Marking ready", async () => {
                    await api.updateOrderStatus(token, item.id, "ready");
                    await load();
                  });
                }}
              />
            )}

            {/* Serve & Charge for quick dine-in orders */}
            {isQuickDineIn && ["accepted", "preparing", "ready"].includes(item.status) && (
              <Button
                title="⚡  Serve & Charge"
                accent={AMBER}
                haptic="success"
                style={{ marginTop: 10 }}
                onPress={() => serveAndCharge(item.id, shortId, item.total_paise)}
              />
            )}

            {/* In-progress status chip */}
            {!needsNow && (
              <View style={styles.statusChipRow}>
                <Badge status={item.status} color={accent} dot />
                <Text style={styles.detailsHint}>View details ›</Text>
              </View>
            )}
            {needsNow && <Text style={styles.detailsHintSmall}>Tap card to view order details</Text>}
          </Card>
        </PressableScale>
      </FadeSlideIn>
    );
  }

  if (restaurant === undefined || (loading && !refreshing && orders.length === 0)) {
    return (
      <View style={[styles.container, { padding: 16, paddingTop: insets.top + 24 }]}>
        {Array.from({ length: 5 }).map((_, i) => <RestaurantOrderSkeleton key={i} />)}
      </View>
    );
  }

  if (restaurant === null) {
    return (
      <View style={styles.centered}>
        <EmptyState
          emoji="🏪"
          title="No restaurant linked"
          subtitle="Complete onboarding in Profile to receive orders."
        />
      </View>
    );
  }

  const sharedHeader = (
    <>
      <View style={styles.header}>
        <View>
          <Text style={styles.restaurantName}>{restaurant.name}</Text>
          {restaurant.address
            ? <Text style={styles.headerSub} numberOfLines={2}>📍 {restaurant.address}</Text>
            : <Text style={styles.headerSub}>Pull down to refresh</Text>}
        </View>
        {needsAction.length > 0 && activeTab !== "history" && (
          <View style={styles.pendingBadge}>
            <PulsingDot color={RED} />
            <Text style={styles.pendingBadgeText}>{needsAction.length} pending</Text>
          </View>
        )}
      </View>

      {/* Main type tabs — icon only, animated indicator + count badges */}
      <TabBar<Tab>
        tabs={[
          ["delivery",      "bicycle-outline",     "bicycle",        AMBER],
          ["pickup",        "walk-outline",        "walk",           GREEN],
          ["dine_in",       "restaurant-outline",  "restaurant",     BLUE],
          ["quick_dine_in", "flash-outline",       "flash",          BLUE],
          ["history",       "time-outline",        "time",           PURPLE],
        ]}
        active={activeTab}
        onChange={tab => setActiveTab(tab)}
        counts={actionCounts}
      />

      {/* List ⇄ Board view toggle (rush-hour kitchen view) */}
      {activeTab !== "history" && (
        <View style={styles.viewToggleRow}>
          {([["list", "list-outline", "List"], ["board", "grid-outline", "Board"]] as const).map(([mode, icon, label]) => {
            const on = viewMode === mode;
            return (
              <PressableScale
                key={mode}
                haptic="selection"
                scaleTo={0.96}
                onPress={() => setViewMode(mode)}
                style={[styles.viewToggleBtn, on && styles.viewToggleBtnOn]}
              >
                <Ionicons name={icon} size={14} color={on ? colors.bg : colors.text} />
                <Text style={[styles.viewToggleText, { color: on ? colors.bg : colors.text }]}>{label}</Text>
              </PressableScale>
            );
          })}
        </View>
      )}

      {/* History sub-filter — icon only */}
      {activeTab === "history" && (
        <>
          <TabBar<typeof historyTypeFilter>
            tabs={[
              ["all",           "apps-outline",        "apps",           AMBER],
              ["delivery",      "bicycle-outline",     "bicycle",        AMBER],
              ["pickup",        "walk-outline",        "walk",           GREEN],
              ["dine_in",       "restaurant-outline",  "restaurant",     BLUE],
              ["quick_dine_in", "flash-outline",       "flash",          BLUE],
            ]}
            active={historyTypeFilter}
            onChange={tab => setHistoryTypeFilter(tab)}
            iconSize={18}
            style={{ marginBottom: 12 }}
          />
          <SectionLabel style={{ marginBottom: 8 }}>
            {historyTotal} total · showing {historyFiltered.length}
          </SectionLabel>
        </>
      )}
    </>
  );

  return (
    <>
    <OrderDetailSheet
      orderId={detailOrderId}
      hint={detailOrderId ? (() => {
        const o = orders.find(x => x.id === detailOrderId) ?? historyOrders.find(x => x.id === detailOrderId);
        return o ? { order_type: o.order_type, total_paise: o.total_paise, status: o.status } : undefined;
      })() : undefined}
      onClose={() => setDetailOrderId(null)}
    />
    {activeTab === "history" ? (
      <FlatList
        style={styles.container}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
        ListHeaderComponent={sharedHeader}
        data={historyFiltered}
        keyExtractor={item => item.id}
        renderItem={({ item, index }) => {
          const shortId = item.id.slice(-6).toUpperCase();
          const accent = statusColorHistory(item.status);
          return (
            <FadeSlideIn index={index}>
              <PressableScale haptic="light" scaleTo={0.98} onPress={() => setDetailOrderId(item.id)}>
                <Card accent={accent} style={styles.card}>
                  <View style={styles.cardHeader}>
                    <View style={styles.cardHeaderLeft}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.customerName} numberOfLines={1}>
                          👤 {item.customer_name ?? item.customer_phone ?? "Guest"}
                        </Text>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3 }}>
                          <Text style={styles.orderId}>#{shortId}</Text>
                          <ModeChip orderType={(item as Order).order_type} />
                          {orderTypeDetails(item as Order) ? <Text style={styles.orderType}>{orderTypeDetails(item as Order)}</Text> : null}
                        </View>
                      </View>
                    </View>
                    <View style={styles.cardHeaderRight}>
                      {item.created_at && (
                        <Text style={styles.timeLabel}>
                          {new Date(item.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}
                        </Text>
                      )}
                      <Text style={styles.amount}>₹{Math.round(item.total_paise / 100)}</Text>
                    </View>
                  </View>
                  <View style={styles.statusChipRow}>
                    <Badge label={statusLabelHistory(item.status)} color={accent} />
                    <Text style={styles.detailsHint}>View details ›</Text>
                  </View>
                </Card>
              </PressableScale>
            </FadeSlideIn>
          );
        }}
        onEndReached={() => {
          if (!historyLoading && restaurant?.id && historyPage < Math.ceil(historyTotal / 50)) {
            void loadHistory(restaurant.id, historyPage + 1);
          }
        }}
        onEndReachedThreshold={0.4}
        ListFooterComponent={historyLoading ? <Text style={[t.label, { textAlign: "center", marginTop: 8 }]}>Loading…</Text> : null}
        ListEmptyComponent={
          historyLoading ? null : (
            <EmptyState
              icon="time-outline"
              tint={PURPLE}
              title="No history yet"
              subtitle="Completed and cancelled orders appear here."
            />
          )
        }
      />
    ) : viewMode === "board" ? (
      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
      >
        {sharedHeader}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.boardRow}>
          {kdsColumns.map(col => (
            <View key={col.key} style={styles.boardCol}>
              <View style={styles.boardColHeader}>
                <View style={[styles.boardColDot, { backgroundColor: col.color }]} />
                <Text style={styles.boardColLabel}>{col.label}</Text>
                <View style={[styles.boardColCount, { backgroundColor: alpha(col.color, "20") }]}>
                  <Text style={[styles.boardColCountText, { color: col.color }]}>{col.items.length}</Text>
                </View>
              </View>
              {col.items.length === 0 ? (
                <Text style={styles.boardColEmpty}>Empty</Text>
              ) : (
                col.items.map((item, index) => (
                  <View key={item.id} style={styles.boardCard}>{renderOrder({ item, index })}</View>
                ))
              )}
            </View>
          ))}
        </ScrollView>
      </ScrollView>
    ) : (
    <FlatList
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
      ListHeaderComponent={sharedHeader}
      data={[
        ...needsAction,
        ...(needsAction.length > 0 && inProgress.length > 0 ? [{ id: "__sep__", status: "__sep__", total_paise: 0 } as Order] : []),
        ...inProgress,
      ]}
      keyExtractor={item => item.id}
      renderItem={({ item, index }) => {
        if (item.id === "__sep__") {
          return <SectionLabel line style={styles.sectionSep}>In Progress</SectionLabel>;
        }
        return renderOrder({ item, index });
      }}
      ListEmptyComponent={
        <EmptyState
          icon="checkmark-circle-outline"
          tint={GREEN}
          title="All clear"
          subtitle="No pending orders right now."
        />
      }
    />
    )}
    <Celebration visible={celebrate} onDone={() => setCelebrate(false)} message="Order accepted" accent={GREEN} />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingBottom: 40 },
  centered: { flex: 1, backgroundColor: colors.bg, justifyContent: "center", alignItems: "center", padding: 32 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 20 },
  restaurantName: { ...t.title },
  headerSub: { color: TEXT3, fontSize: 12, marginTop: 2 },
  pendingBadge: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: alpha(RED, "20"), borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: alpha(RED, "50") },
  pendingBadgeText: { color: RED, fontSize: 13, fontWeight: "700" },
  sectionSep: { marginTop: 6, marginBottom: 10 },
  // List ⇄ Board toggle
  viewToggleRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  viewToggleBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderLight },
  viewToggleBtnOn: { backgroundColor: colors.text, borderColor: colors.text },
  viewToggleText: { fontSize: 12, fontWeight: "700" },
  // KDS board
  boardRow: { gap: 12, paddingRight: 16, paddingBottom: 4 },
  boardCol: { width: 270 },
  boardColHeader: { flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 10 },
  boardColDot: { width: 9, height: 9, borderRadius: 5 },
  boardColLabel: { color: TEXT, fontSize: 14, fontWeight: "800", letterSpacing: 0.2 },
  boardColCount: { minWidth: 22, alignItems: "center", borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 1 },
  boardColCountText: { fontSize: 12, fontWeight: "800" },
  boardColEmpty: { color: TEXT3, fontSize: 13, fontStyle: "italic", paddingVertical: 12, textAlign: "center" },
  boardCard: { marginBottom: -2 },
  card: { marginBottom: 10 },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  cardHeaderLeft: { flexDirection: "row", alignItems: "flex-start", gap: 8, flex: 1 },
  cardHeaderRight: { alignItems: "flex-end", gap: 2 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  orderId: { color: TEXT, fontSize: 15, fontWeight: "800" },
  orderType: { color: TEXT2, fontSize: 12, marginTop: 1 },
  customerName: { color: TEXT, fontSize: 17, fontWeight: "800", letterSpacing: -0.3 },
  amount: { color: TEXT, fontSize: 16, fontWeight: "800", letterSpacing: -0.4, fontVariant: ["tabular-nums"] },
  timeLabel: { color: TEXT2, fontSize: 11 },
  timeUrgent: { color: AMBER },
  timeCritical: { color: RED, fontWeight: "700" },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 14 },
  onTheWayBanner: {
    flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10,
    backgroundColor: alpha(AMBER, "15"), borderRadius: radius.md, padding: 10,
    borderWidth: 1, borderColor: alpha(AMBER, "40"),
  },
  onTheWayText: { color: AMBER, fontSize: 13, fontWeight: "700", flex: 1 },
  waitingBlock: {
    backgroundColor: colors.cardAlt, borderWidth: 1, borderColor: colors.borderLight,
    borderRadius: radius.md, marginTop: 10, opacity: 0.6, alignItems: "center", paddingVertical: 12,
  },
  waitingTitle: { color: TEXT3, fontWeight: "700", fontSize: 14 },
  waitingSub: { color: TEXT3, fontSize: 11, marginTop: 2 },
  statusChipRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 10 },
  detailsHint: { color: TEXT3, fontSize: 11 },
  detailsHintSmall: { color: TEXT3, fontSize: 10, marginTop: 8, textAlign: "right" },
  peopleRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  personChip: {
    flexDirection: "row", alignItems: "center", gap: 7,
    backgroundColor: colors.card, borderRadius: radius.md, paddingVertical: 7, paddingHorizontal: 10,
    borderWidth: 1, borderColor: colors.borderLight,
  },
  driverChip: { borderColor: alpha(BLUE, "50"), backgroundColor: alpha(BLUE, "10") },
  noDriverChip: { borderColor: alpha(RED, "80"), backgroundColor: alpha(RED, "18"), flex: 1 },
  personIcon: { fontSize: 18 },
  personName: { color: TEXT, fontSize: 13, fontWeight: "700" },
  personPhone: { color: TEXT2, fontSize: 11, marginTop: 1 },
  extrasRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  extrasLabel: { color: TEXT2, fontSize: 13 },
  extrasInput: { backgroundColor: colors.surface, color: TEXT, borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 6, fontSize: 14, minWidth: 80, textAlign: "right" },
  tabRow: {
    flexDirection: "row",
    gap: 4,
    marginBottom: 16,
    backgroundColor: colors.inset,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 4,
  },
  tabIndicator: {
    position: "absolute",
    top: 4,
    bottom: 4,
    left: 0,
    borderRadius: radius.md - 2,
    borderWidth: 1,
  },
  tabBtn: {
    flex: 1,
    borderRadius: radius.md - 2,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  tabCount: {
    position: "absolute",
    top: 3,
    right: 8,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: RED,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  tabCountText: { color: "#FFFFFF", fontSize: 9, fontWeight: "800" },
});

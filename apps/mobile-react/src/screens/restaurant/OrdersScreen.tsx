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
  StyleSheet,
  Text,
  TextInput,
  Vibration,
  View,
} from "react-native";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { useOperation } from "../../utils";
import { RestaurantOrderSkeleton } from "../../components/Skeleton";
import { Toast } from "../../components/Toast";
import { OrderDetailSheet } from "../../components/OrderDetailSheet";

const BG = "#0A0A0A";
const CARD = "#141414";
const BORDER = "#1E1E1E";
const RED = "#FF3B30";
const GREEN = "#34C759";
const AMBER = "#FF9F0A";
const BLUE = "#0A84FF";
const PURPLE = "#BF5AF2";
const TEXT = "#FFFFFF";
const TEXT2 = "#8E8E93";
const TEXT3 = "#48484A";

type Restaurant = { id: string; name: string; approval_status: string; onboarding_status: string };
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

function orderTypeLabel(order: Order): string {
  if (order.order_type === "quick_dine_in") {
    const table = order.table_number ? ` · Table ${order.table_number}` : " · Table TBD";
    return `⚡  Instant Table${table}`;
  }
  if (order.order_type === "dine_in") {
    const party = order.party_size ? ` · ${order.party_size}p` : "";
    const time = order.scheduled_at
      ? ` · ${new Date(order.scheduled_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}`
      : " · ASAP";
    return `🍽  Dine-In${party}${time}`;
  }
  if (order.order_type === "pickup") return "🥡  Pickup";
  return "🛵  Delivery";
}

function statusAccent(status: string): string {
  const map: Record<string, string> = {
    pending: AMBER,
    created: AMBER,
    on_the_way: AMBER,
    table_requested: BLUE,
    accepted: GREEN,
    preparing: PURPLE,
    ready: "#32D74B",
    dine_in_arrived: BLUE,
  };
  return map[status] ?? BORDER;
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
        <Text style={[styles.personPhone, { color: RED + "aa" }]}>Awaiting assignment</Text>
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

function statusLabel(status: string): string {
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

export function RestaurantOrdersScreen() {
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
        .filter(o => ["pending", "created", "on_the_way", "table_requested", "dine_in_arrived"].includes(o.status))
        .map(o => o.id)
    );
    if (isInitialLoadRef.current) {
      isInitialLoadRef.current = false;
    } else {
      const hasNew = [...actionIds].some(id => !prevActionIdsRef.current.has(id));
      if (hasNew) Vibration.vibrate([0, 200, 100, 200]);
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
      Toast.show({ type: "success", text1: "Order accepted", position: "bottom" });
      await load();
    });
  }

  async function decline(orderId: string, shortId: string) {
    Alert.alert("Decline order?", `Turn away order #${shortId}?`, [
      { text: "Keep", style: "cancel" },
      { text: "Decline", style: "destructive", onPress: async () => {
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
      Toast.show({ type: "success", text1: "Table confirmed", position: "bottom" });
      await load();
    });
  }

  async function declineTable(orderId: string, shortId: string) {
    Alert.alert("Decline table?", `Decline reservation #${shortId}?`, [
      { text: "Keep", style: "cancel" },
      { text: "Decline", style: "destructive", onPress: async () => {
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

  const needsAction = tabFiltered.filter(o =>
    ["pending", "created", "on_the_way", "table_requested", "dine_in_arrived"].includes(o.status)
  );
  const inProgress = tabFiltered.filter(o =>
    ["accepted", "preparing", "ready"].includes(o.status)
  );

  void tick;

  function renderOrder({ item }: { item: Order }) {
    const shortId = item.id.slice(-6).toUpperCase();
    const isQuickDineIn = item.order_type === "quick_dine_in";
    const isPending = (item.status === "pending" || item.status === "created") && !isQuickDineIn;
    const isOnTheWay = item.status === "on_the_way" && item.order_type === "pickup";
    const isQuickPending = isQuickDineIn && item.status === "created";
    const isTableRequested = item.status === "table_requested";
    const isArrived = item.status === "dine_in_arrived";
    const isDineIn = item.order_type === "dine_in";
    const { label: timeLabel, urgent, critical } = elapsedLabel(item.created_at);
    const accent = statusAccent(item.status);
    const needsNow = isPending || isQuickPending || isTableRequested || isArrived || isOnTheWay;

    return (
      <Pressable
        style={({ pressed }) => [styles.card, { borderLeftColor: accent, borderLeftWidth: 3 }, pressed && { opacity: 0.92 }]}
        onPress={() => setDetailOrderId(item.id)}
      >
        <View style={styles.cardHeader}>
          <View style={styles.cardHeaderLeft}>
            {needsNow && <PulsingDot color={accent} />}
            <View style={{ flex: 1 }}>
              <Text style={styles.customerName} numberOfLines={1}>
                👤 {item.customer_name ?? item.customer_phone ?? "Guest"}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
                <Text style={styles.orderId}>#{shortId}</Text>
                <Text style={styles.orderType}>{orderTypeLabel(item)}</Text>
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
            <Pressable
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
            </Pressable>
          )}
          {item.order_type === "delivery" && (
            item.driver_name || item.driver_phone ? (
              <Pressable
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
                  <Text style={styles.personName}>{item.driver_name ?? "Driver"}</Text>
                  {item.driver_phone && <Text style={styles.personPhone}>{item.driver_phone}</Text>}
                </View>
              </Pressable>
            ) : (
              <PulsingDriverChip />
            )
          )}
        </View>

        {/* Action zone */}
        {isQuickPending && (
          <View style={styles.actionRow}>
            <Pressable style={[styles.btn, { backgroundColor: "#FF9F0A", flex: 1 }]} onPress={() => accept(item.id)}>
              <Text style={styles.btnText}>⚡  Start Preparing</Text>
            </Pressable>
          </View>
        )}

        {isPending && (
          <View style={styles.actionRow}>
            <Pressable style={[styles.btn, styles.btnAccept]} onPress={() => accept(item.id)}>
              <Text style={styles.btnText}>✓  Accept</Text>
            </Pressable>
            <Pressable style={[styles.btn, styles.btnDecline]} onPress={() => decline(item.id, shortId)}>
              <Text style={styles.btnText}>✕  Decline</Text>
            </Pressable>
          </View>
        )}

        {isOnTheWay && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10,
            backgroundColor: AMBER + "15", borderRadius: 10, padding: 10,
            borderWidth: 1, borderColor: AMBER + "40" }}>
            <Text style={{ fontSize: 16 }}>🚶</Text>
            <Text style={{ color: AMBER, fontSize: 13, fontWeight: "700", flex: 1 }}>
              Customer is on the way · deposit paid
            </Text>
          </View>
        )}

        {isTableRequested && (
          <View style={styles.actionRow}>
            <Pressable style={[styles.btn, styles.btnAccept]} onPress={() => confirmTable(item.id)}>
              <Text style={styles.btnText}>✓  Confirm Table</Text>
            </Pressable>
            <Pressable style={[styles.btn, styles.btnDecline]} onPress={() => declineTable(item.id, shortId)}>
              <Text style={styles.btnText}>✕  Decline</Text>
            </Pressable>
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
                    placeholderTextColor="#555"
                    keyboardType="decimal-pad"
                  />
                </View>
                <TextInput
                  style={[styles.extrasInput, { width: "100%", textAlign: "left", marginBottom: 8, paddingHorizontal: 12 }]}
                  value={billNotes[item.id] ?? ""}
                  onChangeText={v => setBillNotes(prev => ({ ...prev, [item.id]: v }))}
                  placeholder="Reason for extra charges (optional)"
                  placeholderTextColor="#555"
                />
              </>
            )}
            <Pressable style={[styles.btn, styles.btnBill]} onPress={() => sendBill(item.id, shortId)}>
              <Text style={styles.btnText}>🧾  Send Bill</Text>
            </Pressable>
          </View>
        )}

        {/* Update ETA button — not needed for quick dine-in (customer is at the table) */}
        {(item.status === "accepted" || item.status === "preparing") && item.order_type !== "quick_dine_in" && item.order_type !== "pickup" && (
          <Pressable
            style={[styles.btn, { backgroundColor: AMBER + "18", borderWidth: 1, borderColor: AMBER + "50", marginTop: 8 }]}
            onPress={() => updateEta(item.id)}
          >
            <Text style={[styles.btnText, { color: AMBER }]}>🕐  Update ETA</Text>
          </Pressable>
        )}

        {/* Mark Preparing — for pickup, only after customer pays 50% deposit (on_the_way) */}
        {(item.status === "accepted" || item.status === "on_the_way") && !isQuickDineIn && (
          <>
            {item.order_type === "pickup" && item.status === "accepted" ? (
              <View style={[styles.btn, { backgroundColor: "#1a1a1a", borderWidth: 1, borderColor: "#333", marginTop: 10, opacity: 0.6 }]}>
                <Text style={[styles.btnText, { color: TEXT3 }]}>🍳  Start Preparing</Text>
                <Text style={{ color: TEXT3, fontSize: 11, marginTop: 2 }}>Waiting for customer 50% deposit</Text>
              </View>
            ) : (
              <Pressable
                style={[styles.btn, { backgroundColor: GREEN + "20", borderWidth: 1, borderColor: GREEN + "60", marginTop: 10 }]}
                onPress={async () => {
                  await run("Marking preparing", async () => {
                    await api.updateOrderStatus(token, item.id, "preparing");
                    await load();
                  });
                }}
              >
                <Text style={[styles.btnText, { color: GREEN }]}>🍳  Start Preparing</Text>
              </Pressable>
            )}
          </>
        )}

        {/* Mark Ready button for preparing orders (non-quick dine-in) */}
        {item.status === "preparing" && !isQuickDineIn && (
          <Pressable
            style={[styles.btn, { backgroundColor: PURPLE + "20", borderWidth: 1, borderColor: PURPLE + "60", marginTop: 10 }]}
            onPress={async () => {
              await run("Marking ready", async () => {
                await api.updateOrderStatus(token, item.id, "ready");
                await load();
              });
            }}
          >
            <Text style={[styles.btnText, { color: PURPLE }]}>✓  Mark Ready</Text>
          </Pressable>
        )}

        {/* Serve & Charge for quick dine-in orders */}
        {isQuickDineIn && ["accepted", "preparing", "ready"].includes(item.status) && (
          <Pressable
            style={[styles.btn, { backgroundColor: "#FF9F0A", marginTop: 10 }]}
            onPress={() => serveAndCharge(item.id, shortId, item.total_paise)}
          >
            <Text style={styles.btnText}>⚡  Serve & Charge</Text>
          </Pressable>
        )}

        {/* In-progress status chip */}
        {!needsNow && (
          <View style={styles.statusChipRow}>
            <View style={[styles.statusChip, { backgroundColor: accent + "22", borderColor: accent + "55" }]}>
              <Text style={[styles.statusChipText, { color: accent }]}>{item.status.replace(/_/g, " ").toUpperCase()}</Text>
            </View>
            <Text style={styles.detailsHint}>View details ›</Text>
          </View>
        )}
        {needsNow && <Text style={styles.detailsHintSmall}>Tap card to view order details</Text>}
      </Pressable>
    );
  }

  if (restaurant === undefined || (loading && !refreshing && orders.length === 0)) {
    return (
      <View style={[styles.container, { padding: 16, paddingTop: 24 }]}>
        {Array.from({ length: 5 }).map((_, i) => <RestaurantOrderSkeleton key={i} />)}
      </View>
    );
  }

  if (restaurant === null) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyIcon}>🏪</Text>
        <Text style={styles.emptyTitle}>No restaurant linked</Text>
        <Text style={styles.emptySub}>Complete onboarding in Profile to receive orders.</Text>
      </View>
    );
  }

  const sharedHeader = (
    <>
      <View style={styles.header}>
        <View>
          <Text style={styles.restaurantName}>{restaurant.name}</Text>
          <Text style={styles.headerSub}>Pull down to refresh</Text>
        </View>
        {needsAction.length > 0 && activeTab !== "history" && (
          <View style={styles.pendingBadge}>
            <PulsingDot color={RED} />
            <Text style={styles.pendingBadgeText}>{needsAction.length} pending</Text>
          </View>
        )}
      </View>

      {/* Main type tabs — icon only */}
      <View style={styles.tabRow}>
        {([
          ["delivery",      "bicycle-outline",     "bicycle",        "#F59E0B"],
          ["pickup",        "walk-outline",        "walk",           "#22c55e"],
          ["dine_in",       "restaurant-outline",  "restaurant",     "#3b82f6"],
          ["quick_dine_in", "flash-outline",       "flash",          "#3b82f6"],
          ["history",       "time-outline",        "time",           PURPLE],
        ] as const).map(([tab, iconOff, iconOn, activeColor]) => {
          const isActive = activeTab === tab;
          return (
            <Pressable
              key={tab}
              style={[styles.tabBtn, isActive ? { backgroundColor: activeColor + "20", borderColor: activeColor + "70" } : styles.tabBtnInactive]}
              onPress={() => setActiveTab(tab as Tab)}
            >
              <Ionicons
                name={(isActive ? iconOn : iconOff) as any}
                size={22}
                color={isActive ? activeColor : "#6B6B6B"}
              />
            </Pressable>
          );
        })}
      </View>

      {/* History sub-filter — icon only */}
      {activeTab === "history" && (
        <>
          <View style={[styles.tabRow, { marginBottom: 12 }]}>
            {([
              ["all",           "apps-outline",        "apps",           "#F59E0B"],
              ["delivery",      "bicycle-outline",     "bicycle",        "#F59E0B"],
              ["pickup",        "walk-outline",        "walk",           "#22c55e"],
              ["dine_in",       "restaurant-outline",  "restaurant",     "#3b82f6"],
              ["quick_dine_in", "flash-outline",       "flash",          "#3b82f6"],
            ] as const).map(([tab, iconOff, iconOn, activeColor]) => {
              const isActive = historyTypeFilter === tab;
              return (
                <Pressable
                  key={tab}
                  style={[styles.tabBtn, { paddingVertical: 7 },
                    isActive ? { backgroundColor: activeColor + "20", borderColor: activeColor + "70" } : styles.tabBtnInactive]}
                  onPress={() => setHistoryTypeFilter(tab as typeof historyTypeFilter)}
                >
                  <Ionicons
                    name={(isActive ? iconOn : iconOff) as any}
                    size={18}
                    color={isActive ? activeColor : "#6B6B6B"}
                  />
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.sectionLabel, { marginBottom: 8 }]}>
            {historyTotal} total · showing {historyFiltered.length}
          </Text>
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
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
        ListHeaderComponent={sharedHeader}
        data={historyFiltered}
        keyExtractor={item => item.id}
        renderItem={({ item }) => {
          const shortId = item.id.slice(-6).toUpperCase();
          const accent = statusColorHistory(item.status);
          return (
            <Pressable
              style={({ pressed }) => [styles.card, { borderLeftColor: accent, borderLeftWidth: 3 }, pressed && { opacity: 0.92 }]}
              onPress={() => setDetailOrderId(item.id)}
            >
              <View style={styles.cardHeader}>
                <View style={styles.cardHeaderLeft}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.customerName} numberOfLines={1}>
                      👤 {item.customer_name ?? item.customer_phone ?? "Guest"}
                    </Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 }}>
                      <Text style={styles.orderId}>#{shortId}</Text>
                      <Text style={styles.orderType}>{orderTypeLabel(item as Order)}</Text>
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
                <View style={[styles.statusChip, { backgroundColor: accent + "22", borderColor: accent + "55" }]}>
                  <Text style={[styles.statusChipText, { color: accent }]}>{statusLabel(item.status).toUpperCase()}</Text>
                </View>
                <Text style={styles.detailsHint}>View details ›</Text>
              </View>
            </Pressable>
          );
        }}
        onEndReached={() => {
          if (!historyLoading && restaurant?.id && historyPage < Math.ceil(historyTotal / 50)) {
            void loadHistory(restaurant.id, historyPage + 1);
          }
        }}
        onEndReachedThreshold={0.4}
        ListFooterComponent={historyLoading ? <Text style={[styles.sectionLabel, { textAlign: "center", marginTop: 8 }]}>Loading…</Text> : null}
        ListEmptyComponent={
          historyLoading ? null : (
            <View style={styles.centered}>
              <Text style={styles.emptyIcon}>📋</Text>
              <Text style={styles.emptyTitle}>No history yet</Text>
              <Text style={styles.emptySub}>Completed and cancelled orders appear here.</Text>
            </View>
          )
        }
      />
    ) : (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
      ListHeaderComponent={sharedHeader}
      data={[
        ...needsAction,
        ...(needsAction.length > 0 && inProgress.length > 0 ? [{ id: "__sep__", status: "__sep__", total_paise: 0 } as Order] : []),
        ...inProgress,
      ]}
      keyExtractor={item => item.id}
      renderItem={({ item }) => {
        if (item.id === "__sep__") {
          return <Text style={styles.sectionLabel}>In Progress</Text>;
        }
        return renderOrder({ item });
      }}
      ListEmptyComponent={
        <View style={styles.centered}>
          <Text style={styles.emptyIcon}>✅</Text>
          <Text style={styles.emptyTitle}>All clear</Text>
          <Text style={styles.emptySub}>No pending orders right now.</Text>
        </View>
      }
    />
    )}
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  content: { padding: 16, paddingBottom: 40 },
  centered: { flex: 1, backgroundColor: BG, justifyContent: "center", alignItems: "center", padding: 32, paddingTop: 80 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 20 },
  restaurantName: { color: TEXT, fontSize: 22, fontWeight: "800", letterSpacing: -0.5 },
  headerSub: { color: TEXT3, fontSize: 12, marginTop: 2 },
  pendingBadge: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: RED + "20", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: RED + "50" },
  pendingBadgeText: { color: RED, fontSize: 13, fontWeight: "700" },
  sectionLabel: { color: TEXT3, fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 10, marginTop: 4 },
  card: { backgroundColor: CARD, borderRadius: 14, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: BORDER, overflow: "hidden" },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  cardHeaderLeft: { flexDirection: "row", alignItems: "flex-start", gap: 8, flex: 1 },
  cardHeaderRight: { alignItems: "flex-end", gap: 2 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  orderId: { color: TEXT, fontSize: 15, fontWeight: "800" },
  orderIdSub: { color: TEXT3, fontSize: 11, marginTop: 2 },
  orderType: { color: TEXT2, fontSize: 12, marginTop: 1 },
  customerName: { color: TEXT, fontSize: 17, fontWeight: "800", letterSpacing: -0.3 },
  customerNameInline: { color: TEXT2, fontSize: 12, marginTop: 2 },
  amount: { color: TEXT, fontSize: 16, fontWeight: "800" },
  timeLabel: { color: TEXT2, fontSize: 11 },
  timeUrgent: { color: AMBER },
  timeCritical: { color: RED, fontWeight: "700" },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 14 },
  btn: { flex: 1, borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  btnAccept: { backgroundColor: GREEN },
  btnDecline: { backgroundColor: "#2C1515", borderWidth: 1, borderColor: RED + "60" },
  btnBill: { backgroundColor: "#2A2000", borderWidth: 1, borderColor: AMBER + "60" },
  btnText: { color: TEXT, fontWeight: "700", fontSize: 14 },
  statusChipRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 10 },
  statusChip: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1 },
  statusChipText: { fontSize: 10, fontWeight: "700", letterSpacing: 0.8 },
  detailsHint: { color: TEXT3, fontSize: 11 },
  detailsHintSmall: { color: TEXT3, fontSize: 10, marginTop: 8, textAlign: "right" },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyTitle: { color: TEXT, fontSize: 17, fontWeight: "700", marginBottom: 6 },
  emptySub: { color: TEXT2, fontSize: 14, textAlign: "center" },
  peopleRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  personChip: {
    flexDirection: "row", alignItems: "center", gap: 7,
    backgroundColor: "#1C1C1C", borderRadius: 10, paddingVertical: 7, paddingHorizontal: 10,
    borderWidth: 1, borderColor: "#2a2a2a", flex: 1,
  },
  driverChip: { borderColor: BLUE + "50", backgroundColor: BLUE + "10" },
  noDriverChip: { borderColor: RED + "80", backgroundColor: RED + "18" },
  personIcon: { fontSize: 18 },
  personName: { color: TEXT, fontSize: 13, fontWeight: "700" },
  personPhone: { color: TEXT2, fontSize: 11, marginTop: 1 },
  extrasRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  extrasLabel: { color: TEXT2, fontSize: 13 },
  extrasInput: { backgroundColor: CARD, color: TEXT, borderWidth: 1, borderColor: BORDER, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, fontSize: 14, minWidth: 80, textAlign: "right" },
  tabRow: { flexDirection: "row", gap: 6, marginBottom: 16 },
  tabBtn: {
    flex: 1, borderRadius: 10, paddingVertical: 11, alignItems: "center", justifyContent: "center",
    borderWidth: 1,
  },
  tabBtnInactive: { backgroundColor: "#1C1C1C", borderColor: "#3A3A3A" },
  tabBtnActive: { backgroundColor: AMBER + "20", borderColor: AMBER + "70" },
});

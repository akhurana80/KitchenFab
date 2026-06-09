import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { api } from "../api";
import { useAuth } from "../context/AuthContext";
import { OrderSummary } from "../types";
import { formatCurrency, timeAgo, titleCase } from "../utils";

const BG     = "#0A0A0A";
const CARD   = "#141414";
const BORDER = "#1E1E1E";
const TEXT   = "#FFFFFF";
const TEXT2  = "#8E8E93";
const TEXT3  = "#3A3A3C";
const GREEN  = "#34C759";
const AMBER  = "#FF9F0A";
const RED    = "#FF3B30";
const BLUE   = "#0A84FF";
const PURPLE = "#BF5AF2";

const STATUS_COLORS: Record<string, string> = {
  created:         AMBER,
  accepted:        BLUE,
  preparing:       PURPLE,
  ready:           GREEN,
  picked_up:       BLUE,
  out_for_delivery: GREEN,
  delivered:       GREEN,
  completed:       GREEN,
  table_confirmed: BLUE,
  deposit_paid:    PURPLE,
  dine_in_arrived: GREEN,
  cancelled:       RED,
};

const ORDER_TYPE_META: Record<string, { icon: string; label: string; color: string }> = {
  delivery:      { icon: "🛵", label: "Delivery",  color: AMBER },
  pickup:        { icon: "🥡", label: "Pickup",    color: GREEN },
  dine_in:       { icon: "🍽️", label: "Dine-In",   color: PURPLE },
  quick_dine_in: { icon: "⚡", label: "Instant Table",  color: AMBER },
};

type Props = {
  orderId: string | null;
  hint?: { restaurant_name?: string; order_type?: string; total_paise?: number; status?: string };
  onClose: () => void;
};

export function OrderDetailSheet({ orderId, hint, onClose }: Props) {
  const { token } = useAuth();
  const [order, setOrder] = useState<OrderSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!orderId) { setOrder(null); setError(null); return; }
    setLoading(true);
    setError(null);
    api.getOrder(token, orderId)
      .then(o => setOrder(o))
      .catch(e => setError(e instanceof Error ? e.message : "Failed to load order"))
      .finally(() => setLoading(false));
  }, [orderId, token]);

  const statusColor = (s: string) => STATUS_COLORS[s] ?? TEXT3;
  const typeMeta = order?.order_type
    ? (ORDER_TYPE_META[order.order_type] ?? { icon: "📦", label: titleCase(order.order_type ?? ""), color: TEXT3 })
    : hint?.order_type
      ? (ORDER_TYPE_META[hint.order_type] ?? { icon: "📦", label: titleCase(hint.order_type), color: TEXT3 })
      : null;

  const displayStatus = order?.status ?? hint?.status;
  const displayTotal  = order?.total_paise ?? hint?.total_paise;
  const displayId     = orderId ? `#${orderId.slice(-8).toUpperCase()}` : "";

  return (
    <Modal visible={!!orderId} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />

          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <Text style={styles.orderId}>{displayId}</Text>
                {order?.customer_name && order?.order_type !== "delivery" && (
                  <View style={styles.customerNamePill}>
                    <Text style={styles.customerNamePillText}>👤 {order.customer_name}</Text>
                  </View>
                )}
              </View>
              {typeMeta && (
                <Text style={styles.orderTypeLine}>
                  {typeMeta.icon} {typeMeta.label}
                  {order?.table_number ? ` · Table ${order.table_number}` : ""}
                  {order?.party_size ? ` · ${order.party_size} guests` : ""}
                  {order?.scheduled_at
                    ? ` · ${new Date(order.scheduled_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })}`
                    : ""}
                </Text>
              )}
            </View>
            <View style={styles.headerRight}>
              {displayStatus && (
                <View style={[styles.statusPill, { backgroundColor: statusColor(displayStatus) + "20", borderColor: statusColor(displayStatus) + "60" }]}>
                  <Text style={[styles.statusPillText, { color: statusColor(displayStatus) }]}>
                    {titleCase(displayStatus.replace(/_/g, " "))}
                  </Text>
                </View>
              )}
              <Pressable onPress={onClose} hitSlop={16} style={styles.closeBtn}>
                <Text style={styles.closeText}>✕</Text>
              </Pressable>
            </View>
          </View>

          {/* Hint restaurant name while loading */}
          {hint?.restaurant_name && (
            <Text style={styles.hintRestaurant}>{hint.restaurant_name}</Text>
          )}

          {loading && (
            <View style={styles.center}>
              <ActivityIndicator color={RED} />
              <Text style={styles.loadingText}>Loading order details…</Text>
            </View>
          )}

          {error && (
            <View style={styles.center}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {!loading && order && (
            <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
              {/* Items */}
              {order.items && order.items.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionLabel}>ITEMS</Text>
                  <View style={styles.card}>
                    {order.items.map((item, i) => (
                      <View
                        key={i}
                        style={[styles.itemRow, i < order.items.length - 1 && styles.itemRowBorder]}
                      >
                        <Text style={styles.itemQty}>{item.quantity}×</Text>
                        <Text style={styles.itemName}>{item.name}</Text>
                        <Text style={styles.itemPrice}>
                          {formatCurrency(item.price_paise * item.quantity)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {order.items && order.items.length === 0 && (
                <Text style={styles.emptyItems}>No items recorded for this order.</Text>
              )}

              {/* Total */}
              <View style={styles.totalRow}>
                {order.discount_paise && order.discount_paise > 0 ? (
                  <>
                    <View style={styles.totalSubRow}>
                      <Text style={styles.totalSubLabel}>Subtotal</Text>
                      <Text style={styles.totalSubValue}>{formatCurrency(order.total_paise)}</Text>
                    </View>
                    <View style={styles.totalSubRow}>
                      <Text style={[styles.totalSubLabel, { color: GREEN }]}>Discount</Text>
                      <Text style={[styles.totalSubValue, { color: GREEN }]}>−{formatCurrency(order.discount_paise)}</Text>
                    </View>
                    <View style={[styles.totalSubRow, { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: BORDER }]}>
                      <Text style={styles.grandTotalLabel}>Total</Text>
                      <Text style={styles.grandTotalValue}>{formatCurrency(order.final_paise ?? order.total_paise)}</Text>
                    </View>
                  </>
                ) : (
                  <View style={styles.totalSubRow}>
                    <Text style={styles.grandTotalLabel}>Total</Text>
                    <Text style={styles.grandTotalValue}>{formatCurrency(displayTotal ?? 0)}</Text>
                  </View>
                )}
              </View>

              {/* Timeline */}
              {order.history && order.history.length > 0 && (
                <View style={styles.section}>
                  <Text style={styles.sectionLabel}>STATUS TIMELINE</Text>
                  <View style={styles.card}>
                    {[...order.history].reverse().map((h, i) => {
                      const color = statusColor(h.status);
                      return (
                        <View key={i} style={[styles.timelineRow, i < order.history.length - 1 && styles.itemRowBorder]}>
                          <View style={[styles.timelineDot, { backgroundColor: color }]} />
                          <View style={styles.timelineInfo}>
                            <Text style={[styles.timelineStatus, { color }]}>
                              {titleCase(h.status.replace(/_/g, " "))}
                            </Text>
                            {h.note ? <Text style={styles.timelineNote}>{h.note}</Text> : null}
                          </View>
                          <Text style={styles.timelineTime}>{timeAgo(h.created_at)}</Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Customer info — for in-person orders */}
              {order.order_type !== "delivery" && (order.customer_name || order.customer_phone || order.table_number) && (
                <View style={styles.section}>
                  <Text style={styles.sectionLabel}>CUSTOMER</Text>
                  <View style={styles.card}>
                    {order.customer_name && (
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>Name</Text>
                        <Text style={styles.infoValue}>{order.customer_name}</Text>
                      </View>
                    )}
                    {order.customer_phone && (
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>Phone</Text>
                        <Text style={styles.infoValue}>{order.customer_phone}</Text>
                      </View>
                    )}
                    {order.table_number && (
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>Table</Text>
                        <Text style={[styles.infoValue, { color: AMBER, fontWeight: "800" }]}>{order.table_number}</Text>
                      </View>
                    )}
                  </View>
                </View>
              )}

              {/* Delivery info */}
              {order.delivery_address && order.order_type === "delivery" && (
                <View style={styles.section}>
                  <Text style={styles.sectionLabel}>DELIVERY</Text>
                  <View style={styles.card}>
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>Address</Text>
                      <Text style={styles.infoValue}>{order.delivery_address}</Text>
                    </View>
                    {order.driver_phone && (
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>Driver</Text>
                        <Text style={styles.infoValue}>{order.driver_phone}</Text>
                      </View>
                    )}
                    {order.estimated_delivery_at && (
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>ETA</Text>
                        <Text style={styles.infoValue}>
                          {new Date(order.estimated_delivery_at).toLocaleTimeString("en-IN", {
                            hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata"
                          })}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              )}

              <View style={{ height: 32 }} />
            </ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: CARD,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "85%",
    minHeight: 200,
    paddingTop: 12,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#333",
    alignSelf: "center",
    marginBottom: 16,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingHorizontal: 20,
    marginBottom: 4,
  },
  orderId: { color: TEXT, fontSize: 20, fontWeight: "800", letterSpacing: -0.5 },
  orderTypeLine: { color: TEXT2, fontSize: 13, marginTop: 3 },
  customerNamePill: {
    backgroundColor: BLUE + "20", borderRadius: 8,
    paddingHorizontal: 8, paddingVertical: 3,
    borderWidth: 1, borderColor: BLUE + "50",
  },
  customerNamePillText: { color: BLUE, fontSize: 12, fontWeight: "700" },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  statusPill: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 1,
  },
  statusPillText: { fontSize: 11, fontWeight: "700" },
  closeBtn: { padding: 4 },
  closeText: { color: TEXT2, fontSize: 16 },

  hintRestaurant: { color: TEXT3, fontSize: 13, paddingHorizontal: 20, marginBottom: 12 },

  center: { padding: 32, alignItems: "center", gap: 12 },
  loadingText: { color: TEXT3, fontSize: 13 },
  errorText: { color: RED, fontSize: 14, textAlign: "center" },

  scroll: { paddingHorizontal: 20 },

  section: { marginBottom: 16 },
  sectionLabel: {
    color: TEXT3,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.5,
    textTransform: "uppercase",
    marginBottom: 8,
    marginTop: 8,
  },
  card: {
    backgroundColor: BG,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    overflow: "hidden",
  },

  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
  },
  itemRowBorder: { borderBottomWidth: 1, borderBottomColor: BORDER },
  itemQty: { color: TEXT3, fontSize: 13, fontWeight: "700", width: 24, textAlign: "right" },
  itemName: { flex: 1, color: TEXT, fontSize: 14 },
  itemPrice: { color: TEXT2, fontSize: 13, fontWeight: "600" },

  emptyItems: { color: TEXT3, fontSize: 13, textAlign: "center", paddingVertical: 20 },

  totalRow: { marginBottom: 16 },
  totalSubRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4, paddingHorizontal: 4 },
  totalSubLabel: { color: TEXT2, fontSize: 13 },
  totalSubValue: { color: TEXT2, fontSize: 13 },
  grandTotalLabel: { color: TEXT, fontSize: 16, fontWeight: "700" },
  grandTotalValue: { color: GREEN, fontSize: 18, fontWeight: "800" },

  timelineRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  timelineDot: { width: 8, height: 8, borderRadius: 4 },
  timelineInfo: { flex: 1 },
  timelineStatus: { fontSize: 13, fontWeight: "600" },
  timelineNote: { color: TEXT3, fontSize: 11, marginTop: 2 },
  timelineTime: { color: TEXT3, fontSize: 11 },

  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    gap: 12,
  },
  infoLabel: { color: TEXT2, fontSize: 13 },
  infoValue: { color: TEXT, fontSize: 13, fontWeight: "600", flex: 1, textAlign: "right" },
});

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
import { colors, radius, alpha } from "../theme";
import { Badge, Button, Card, FadeSlideIn, SectionLabel, statusMeta } from "./ui";
import { haptics } from "../utils/haptics";

const TEXT   = colors.text;
const TEXT2  = colors.sub;
const TEXT3  = colors.borderStrong;
const GREEN  = colors.success;
const AMBER  = colors.pending;
const RED    = colors.danger;
const BLUE   = colors.info;
const PURPLE = colors.purple;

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

  const typeMeta = order?.order_type
    ? (ORDER_TYPE_META[order.order_type] ?? { icon: "📦", label: titleCase(order.order_type ?? ""), color: TEXT3 })
    : hint?.order_type
      ? (ORDER_TYPE_META[hint.order_type] ?? { icon: "📦", label: titleCase(hint.order_type), color: TEXT3 })
      : null;

  const displayStatus = order?.status ?? hint?.status;
  const displayTotal  = order?.total_paise ?? hint?.total_paise;
  const displayId     = orderId ? `#${orderId.slice(-8).toUpperCase()}` : "";

  const handleClose = () => { haptics.light(); onClose(); };

  return (
    <Modal visible={!!orderId} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={handleClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          {/* Grabber handle */}
          <View style={styles.handle} />

          {/* Header */}
          <FadeSlideIn index={0} stagger={50}>
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Text style={styles.orderId}>{displayId}</Text>
                  {order?.customer_name && order?.order_type !== "delivery" && (
                    <Badge label={`👤 ${order.customer_name}`} color={BLUE} />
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
                {displayStatus && <Badge status={displayStatus} size="md" dot />}
                <Pressable onPress={handleClose} hitSlop={16} style={styles.closeBtn}>
                  <Text style={styles.closeText}>✕</Text>
                </Pressable>
              </View>
            </View>
          </FadeSlideIn>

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
                <FadeSlideIn index={1} stagger={50}>
                  <View style={styles.section}>
                    <SectionLabel line>Items</SectionLabel>
                    <Card elevated={false} unpadded style={styles.card}>
                      {order.items.map((item, i) => {
                        const mods = Array.isArray(item.modifiers)
                          ? item.modifiers.filter(m => m && m.name)
                          : [];
                        return (
                          <View
                            key={i}
                            style={[styles.itemBlock, i < order.items.length - 1 && styles.itemRowBorder]}
                          >
                            <View style={styles.itemRow}>
                              <Text style={styles.itemQty}>{item.quantity}×</Text>
                              <Text style={styles.itemName}>{item.name}</Text>
                              <Text style={styles.itemPrice}>
                                {formatCurrency(item.price_paise * item.quantity)}
                              </Text>
                            </View>
                            {mods.length > 0 && (
                              <View style={styles.modifierList}>
                                {mods.map((m, mi) => (
                                  <View key={mi} style={styles.modifierRow}>
                                    <Text style={styles.modifierName}>• {m.name}</Text>
                                    {m.pricePaise ? (
                                      <Text style={styles.modifierPrice}>+{formatCurrency(m.pricePaise)}</Text>
                                    ) : null}
                                  </View>
                                ))}
                              </View>
                            )}
                          </View>
                        );
                      })}
                    </Card>
                  </View>
                </FadeSlideIn>
              )}

              {order.items && order.items.length === 0 && (
                <Text style={styles.emptyItems}>No items recorded for this order.</Text>
              )}

              {/* Special instructions from the customer (order-level) */}
              {order.notes && order.notes.trim().length > 0 && (
                <FadeSlideIn index={1} stagger={50}>
                  <View style={styles.section}>
                    <SectionLabel line>Special Instructions</SectionLabel>
                    <View style={styles.notesCard}>
                      <Text style={styles.notesIcon}>📝</Text>
                      <Text style={styles.notesText}>{order.notes.trim()}</Text>
                    </View>
                  </View>
                </FadeSlideIn>
              )}

              {/* Delivery instructions for the rider */}
              {order.delivery_instructions && order.delivery_instructions.trim().length > 0 && (
                <FadeSlideIn index={1} stagger={50}>
                  <View style={styles.section}>
                    <SectionLabel line>Rider Instructions</SectionLabel>
                    <View style={styles.notesCard}>
                      <Text style={styles.notesIcon}>🛵</Text>
                      <Text style={styles.notesText}>{order.delivery_instructions.trim()}</Text>
                    </View>
                  </View>
                </FadeSlideIn>
              )}

              {/* Total */}
              <FadeSlideIn index={2} stagger={50}>
                <View style={styles.totalRow}>
                  {order.tip_paise != null && order.tip_paise > 0 && (
                    <View style={styles.totalSubRow}>
                      <Text style={[styles.totalSubLabel, { color: GREEN }]}>🎉 Tip for rider</Text>
                      <Text style={[styles.totalSubValue, { color: GREEN }]}>{formatCurrency(order.tip_paise)}</Text>
                    </View>
                  )}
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
                      <View style={[styles.totalSubRow, { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }]}>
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
              </FadeSlideIn>

              {/* Timeline */}
              {order.history && order.history.length > 0 && (
                <FadeSlideIn index={3} stagger={50}>
                  <View style={styles.section}>
                    <SectionLabel line>Status Timeline</SectionLabel>
                    <Card elevated={false} unpadded style={styles.card}>
                      {[...order.history].reverse().map((h, i) => {
                        const color = statusMeta(h.status).color;
                        return (
                          <View key={i} style={[styles.timelineRow, i < order.history.length - 1 && styles.itemRowBorder]}>
                            <View style={[styles.timelineDot, { backgroundColor: color, ...{ shadowColor: color, shadowOpacity: 0.5, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } } }]} />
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
                    </Card>
                  </View>
                </FadeSlideIn>
              )}

              {/* Customer info — for in-person orders */}
              {order.order_type !== "delivery" && (order.customer_name || order.customer_phone || order.table_number) && (
                <FadeSlideIn index={4} stagger={50}>
                  <View style={styles.section}>
                    <SectionLabel line>Customer</SectionLabel>
                    <Card elevated={false} unpadded style={styles.card}>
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
                    </Card>
                  </View>
                </FadeSlideIn>
              )}

              {/* Delivery info */}
              {order.delivery_address && order.order_type === "delivery" && (
                <FadeSlideIn index={5} stagger={50}>
                  <View style={styles.section}>
                    <SectionLabel line>Delivery</SectionLabel>
                    <Card elevated={false} unpadded style={styles.card}>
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
                    </Card>
                  </View>
                </FadeSlideIn>
              )}

              <FadeSlideIn index={6} stagger={50}>
                <Button
                  title="Done"
                  variant="secondary"
                  haptic="light"
                  onPress={onClose}
                  style={{ width: "100%" }}
                  textStyle={{ color: TEXT2 }}
                />
              </FadeSlideIn>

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
    backgroundColor: colors.backdrop,
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderWidth: 1,
    borderColor: colors.borderLight,
    maxHeight: "85%",
    minHeight: 200,
    paddingTop: 10,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderStrong,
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
  headerRight: { flexDirection: "row", alignItems: "center", gap: 10 },
  closeBtn: { padding: 4 },
  closeText: { color: TEXT2, fontSize: 16 },

  hintRestaurant: { color: TEXT3, fontSize: 13, paddingHorizontal: 20, marginBottom: 12 },

  center: { padding: 32, alignItems: "center", gap: 12 },
  loadingText: { color: TEXT3, fontSize: 13 },
  errorText: { color: RED, fontSize: 14, textAlign: "center" },

  scroll: { paddingHorizontal: 20 },

  section: { marginBottom: 16 },
  card: {
    backgroundColor: colors.bg,
    overflow: "hidden",
  },

  itemBlock: { paddingHorizontal: 14, paddingVertical: 12 },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  itemRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  itemQty: { color: TEXT3, fontSize: 13, fontWeight: "700", width: 24, textAlign: "right", fontVariant: ["tabular-nums"] },
  itemName: { flex: 1, color: TEXT, fontSize: 14 },
  itemPrice: { color: TEXT2, fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
  modifierList: { marginTop: 7, marginLeft: 34, gap: 4 },
  modifierRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  modifierName: { flex: 1, color: TEXT2, fontSize: 12.5, lineHeight: 17 },
  modifierPrice: { color: TEXT2, fontSize: 12, fontWeight: "600", fontVariant: ["tabular-nums"] },
  notesCard: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: "#FFF7E6",
    borderWidth: 1,
    borderColor: AMBER,
    borderRadius: 12,
    padding: 12,
  },
  notesIcon: { fontSize: 15, marginTop: 1 },
  notesText: { flex: 1, color: TEXT, fontSize: 13.5, lineHeight: 19, fontWeight: "500" },

  emptyItems: { color: TEXT3, fontSize: 13, textAlign: "center", paddingVertical: 20 },

  totalRow: { marginBottom: 16 },
  totalSubRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4, paddingHorizontal: 4 },
  totalSubLabel: { color: TEXT2, fontSize: 13 },
  totalSubValue: { color: TEXT2, fontSize: 13, fontVariant: ["tabular-nums"] },
  grandTotalLabel: { color: TEXT, fontSize: 16, fontWeight: "700" },
  grandTotalValue: { color: GREEN, fontSize: 18, fontWeight: "800", fontVariant: ["tabular-nums"] },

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
    borderBottomColor: colors.border,
    gap: 12,
  },
  infoLabel: { color: TEXT2, fontSize: 13 },
  infoValue: { color: TEXT, fontSize: 13, fontWeight: "600", flex: 1, textAlign: "right" },
});

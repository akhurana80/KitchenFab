import React, { useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { OrderSummary, PaymentProvider } from "../../types";
import { formatCurrency, titleCase, useOperation } from "../../utils";
import { colors, radius, roleAccent, alpha, shadows, type as t } from "../../theme";
import { Badge, Button, Card, FadeSlideIn, SectionLabel } from "../../components/ui";

const ACCENT = roleAccent.customer;
const TEXT2 = colors.sub;

type Eta = Awaited<ReturnType<typeof api.orderEta>>;

const PROVIDERS: PaymentProvider[] = ["razorpay", "phonepe", "paytm"];

export function CustomerTrackingScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [orderId, setOrderId] = useState("");
  const [order, setOrder] = useState<OrderSummary | null>(null);
  const [eta, setEta] = useState<Eta | null>(null);

  async function handleLoad() {
    const trimmed = orderId.trim();
    if (!trimmed) { Alert.alert("Required", "Enter an order ID."); return; }
    await run("Loading order", async () => {
      const [orderResult, etaResult] = await Promise.allSettled([
        api.getOrder(token, trimmed),
        api.orderEta(token, trimmed),
      ]);
      if (orderResult.status === "fulfilled") setOrder(orderResult.value);
      if (etaResult.status === "fulfilled") setEta(etaResult.value);
    });
  }

  async function handlePayment(provider: PaymentProvider) {
    if (!order) return;
    await run(`${titleCase(provider)} payment`, async () => {
      const result = await api.createPayment(token, provider, order.id, order.total_paise);
      if (result) {
        const url = (result as { redirectUrl?: string; paymentUrl?: string }).redirectUrl
          ?? (result as { redirectUrl?: string; paymentUrl?: string }).paymentUrl;
        Alert.alert("Payment initiated", url ? `Redirect to: ${url}` : "Payment request sent.");
      }
    });
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.heading}>Track Order</Text>

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={orderId}
          onChangeText={setOrderId}
          placeholder="Enter order ID"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          returnKeyType="done"
          onSubmitEditing={handleLoad}
        />
        <Button
          title="Load"
          accent={ACCENT}
          haptic="light"
          loading={loading}
          onPress={handleLoad}
        />
      </View>

      {order && (
        <>
          {eta && (
            <FadeSlideIn index={0}>
              <Card glow={ACCENT} style={styles.etaCard}>
                <SectionLabel color={ACCENT}>Estimated Arrival</SectionLabel>
                <View style={styles.etaHeroRow}>
                  <Text style={styles.etaHeroValue}>{eta.predictedEtaMinutes}</Text>
                  <Text style={styles.etaHeroUnit}>min</Text>
                </View>
                <View style={styles.etaRow}>
                  <View style={styles.etaStat}>
                    <Text style={styles.etaValue}>{eta.route.distanceToPickupKm.toFixed(1)} km</Text>
                    <Text style={styles.etaUnit}>to pickup</Text>
                  </View>
                  <View style={styles.etaDivider} />
                  <View style={styles.etaStat}>
                    <Text style={styles.etaValue}>{eta.route.distanceToDropoffKm.toFixed(1)} km</Text>
                    <Text style={styles.etaUnit}>to drop</Text>
                  </View>
                </View>
              </Card>
            </FadeSlideIn>
          )}

          <FadeSlideIn index={1}>
            <Card unpadded style={styles.statusCard}>
              <View style={styles.statusRow}>
                <Text style={styles.statusLabel}>Status</Text>
                <Badge status={order.status} size="md" dot />
              </View>
              <DetailRow label="Delivery Address" value={order.delivery_address} />
              {order.estimated_delivery_at && (
                <DetailRow label="Est. Delivery" value={new Date(order.estimated_delivery_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} />
              )}
              {order.driver_name && <DetailRow label="Driver" value={order.driver_name} />}
              {order.driver_phone && <DetailRow label="Driver Phone" value={order.driver_phone} />}
              <DetailRow label="Total" value={formatCurrency(order.total_paise)} highlight last />
            </Card>
          </FadeSlideIn>

          <FadeSlideIn index={2}>
            <SectionLabel line>Payment</SectionLabel>
            <View style={styles.paymentRow}>
              {PROVIDERS.map(p => (
                <Button
                  key={p}
                  title={titleCase(p)}
                  variant="secondary"
                  size="sm"
                  haptic="light"
                  onPress={() => handlePayment(p)}
                  containerStyle={{ flex: 1 }}
                  style={styles.payBtn}
                />
              ))}
            </View>
          </FadeSlideIn>
        </>
      )}
    </ScrollView>
  );
}

function DetailRow({ label, value, highlight, last }: { label: string; value: string; highlight?: boolean; last?: boolean }) {
  return (
    <View style={[styles.detailRow, last && { borderBottomWidth: 0 }]}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={[styles.detailValue, highlight && { color: ACCENT }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingBottom: 40 },
  heading: { ...t.title, marginBottom: 16 },
  inputRow: { flexDirection: "row", gap: 8, marginBottom: 16 },
  input: {
    flex: 1,
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  statusCard: { marginBottom: 16, overflow: "hidden" },
  statusRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderLight,
  },
  statusLabel: { color: colors.text, fontSize: 14, fontWeight: "600" },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderLight,
    gap: 8,
  },
  detailLabel: { color: TEXT2, fontSize: 13, flexShrink: 0 },
  detailValue: { color: colors.text, fontSize: 13, fontWeight: "600", textAlign: "right", flex: 1 },
  etaCard: { marginBottom: 16 },
  etaHeroRow: { flexDirection: "row", alignItems: "baseline", gap: 6, marginBottom: 12 },
  etaHeroValue: { ...t.stat, fontSize: 44, color: ACCENT },
  etaHeroUnit: { color: TEXT2, fontSize: 15, fontWeight: "600" },
  etaRow: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderLight,
    paddingTop: 12,
  },
  etaStat: { flex: 1, alignItems: "center" },
  etaValue: { color: colors.text, fontSize: 16, fontWeight: "800", letterSpacing: -0.3, fontVariant: ["tabular-nums"] },
  etaUnit: { ...t.label, marginTop: 3 },
  etaDivider: { width: StyleSheet.hairlineWidth, height: 32, backgroundColor: colors.borderLight },
  paymentRow: { flexDirection: "row", gap: 8 },
  payBtn: { ...shadows.sm, backgroundColor: colors.surface, borderColor: alpha(ACCENT, "30") },
});

import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { OrderSummary, PaymentProvider } from "../../types";
import { formatCurrency, orderStatusColor, titleCase, useOperation } from "../../utils";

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
          placeholderTextColor="#555"
          autoCapitalize="none"
          returnKeyType="done"
          onSubmitEditing={handleLoad}
        />
        <Pressable style={styles.loadBtn} onPress={handleLoad}>
          {loading
            ? <ActivityIndicator color="#fff" size="small" />
            : <Text style={styles.loadBtnText}>Load</Text>
          }
        </Pressable>
      </View>

      {order && (
        <>
          <View style={styles.statusCard}>
            <View style={styles.statusRow}>
              <Text style={styles.statusLabel}>Status</Text>
              <View style={[styles.badge, { backgroundColor: orderStatusColor(order.status) }]}>
                <Text style={styles.badgeText}>{titleCase(order.status)}</Text>
              </View>
            </View>
            <DetailRow label="Delivery Address" value={order.delivery_address} />
            {order.estimated_delivery_at && (
              <DetailRow label="Est. Delivery" value={new Date(order.estimated_delivery_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} />
            )}
            {order.driver_name && <DetailRow label="Driver" value={order.driver_name} />}
            {order.driver_phone && <DetailRow label="Driver Phone" value={order.driver_phone} />}
            <DetailRow label="Total" value={formatCurrency(order.total_paise)} highlight />
          </View>

          {eta && (
            <View style={styles.etaCard}>
              <Text style={styles.sectionLabel}>ETA</Text>
              <View style={styles.etaRow}>
                <View style={styles.etaStat}>
                  <Text style={styles.etaValue}>{eta.predictedEtaMinutes}</Text>
                  <Text style={styles.etaUnit}>min</Text>
                </View>
                <View style={styles.etaDivider} />
                <View style={styles.etaStat}>
                  <Text style={styles.etaValue}>{eta.route.distanceToPickupKm.toFixed(1)}</Text>
                  <Text style={styles.etaUnit}>km to pickup</Text>
                </View>
                <View style={styles.etaDivider} />
                <View style={styles.etaStat}>
                  <Text style={styles.etaValue}>{eta.route.distanceToDropoffKm.toFixed(1)}</Text>
                  <Text style={styles.etaUnit}>km to drop</Text>
                </View>
              </View>
            </View>
          )}

          <Text style={styles.sectionLabel}>Payment</Text>
          <View style={styles.paymentRow}>
            {PROVIDERS.map(p => (
              <Pressable key={p} style={styles.payBtn} onPress={() => handlePayment(p)}>
                <Text style={styles.payBtnText}>{titleCase(p)}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </ScrollView>
  );
}

function DetailRow({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={[styles.detailValue, highlight && { color: "#E23744" }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f" },
  content: { padding: 16, paddingBottom: 40 },
  heading: { color: "#fff", fontSize: 22, fontWeight: "800", marginBottom: 16 },
  inputRow: { flexDirection: "row", gap: 8, marginBottom: 16 },
  input: {
    flex: 1,
    backgroundColor: "#1a1a1a",
    color: "#fff",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  loadBtn: {
    backgroundColor: "#E23744",
    borderRadius: 8,
    paddingHorizontal: 18,
    justifyContent: "center",
    alignItems: "center",
  },
  loadBtnText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  statusCard: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  statusRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#2a2a2a",
  },
  statusLabel: { color: "#ccc", fontSize: 14 },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "600" },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: "#2a2a2a",
    gap: 8,
  },
  detailLabel: { color: "#888", fontSize: 13, flexShrink: 0 },
  detailValue: { color: "#fff", fontSize: 13, fontWeight: "600", textAlign: "right", flex: 1 },
  etaCard: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  sectionLabel: { color: "#888", fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1, marginBottom: 10 },
  etaRow: { flexDirection: "row", justifyContent: "space-around", alignItems: "center" },
  etaStat: { alignItems: "center" },
  etaValue: { color: "#fff", fontSize: 22, fontWeight: "800" },
  etaUnit: { color: "#888", fontSize: 11, marginTop: 2 },
  etaDivider: { width: 1, height: 32, backgroundColor: "#2a2a2a" },
  paymentRow: { flexDirection: "row", gap: 8 },
  payBtn: {
    flex: 1,
    backgroundColor: "#1a1a1a",
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  payBtnText: { color: "#fff", fontWeight: "600", fontSize: 13 },
});

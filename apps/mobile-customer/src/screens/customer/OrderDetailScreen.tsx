import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, EtaResult, OrderDetail } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { showToast } from '../../components/Toast';
import { SkeletonBox } from '../../components/Skeleton';
import { colors, radius, spacing, typography } from '../../theme';
import type { OrderDetailScreenProps } from '../../navigation/types';

function formatCurrency(paise: number) {
  return `₹${Math.round(paise / 100)}`;
}

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  } catch { return ''; }
}

function titleCase(s: string) {
  return s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function isActive(status: string) {
  return !['delivered', 'cancelled'].includes(status.toLowerCase());
}

const STATUS_STEPS = [
  { key: 'pending', label: 'Order Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'picked_up', label: 'Picked Up' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'delivered', label: 'Delivered' },
];

function statusIndex(status: string) {
  const idx = STATUS_STEPS.findIndex(s => s.key === status.toLowerCase());
  return idx >= 0 ? idx : 0;
}

export default function OrderDetailScreen({ route }: OrderDetailScreenProps) {
  const { orderId } = route.params;
  const { token } = useAuth();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [eta, setEta] = useState<EtaResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    const [o, e] = await Promise.allSettled([
      api.getOrder(orderId),
      api.orderEta(orderId),
    ]);
    if (o.status === 'fulfilled') setOrder(o.value);
    else setError('Could not load order details.');
    if (e.status === 'fulfilled') setEta(e.value);
  }, [token, orderId]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  // Poll every 30s for active orders
  useEffect(() => {
    if (!order || !isActive(order.status)) return;
    pollingRef.current = setInterval(load, 30000);
    return () => { if (pollingRef.current) clearInterval(pollingRef.current); };
  }, [order?.status, load]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load().finally(() => setRefreshing(false));
  }, [load]);

  async function cancelOrder() {
    Alert.alert('Cancel Order', 'Are you sure you want to cancel?', [
      { text: 'No', style: 'cancel' },
      {
        text: 'Cancel Order',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.cancelOrder(orderId, 'Cancelled by customer');
            showToast({ message: 'Order cancelled', type: 'info' });
            load();
          } catch (e) {
            showToast({ message: e instanceof Error ? e.message : 'Could not cancel', type: 'error' });
          }
        },
      },
    ]);
  }

  if (loading) {
    return (
      <View style={styles.root}>
        <View style={styles.loadingContent}>
          <SkeletonBox height={120} borderRadius={radius.lg} />
          <SkeletonBox height={80} borderRadius={radius.lg} />
          <SkeletonBox height={160} borderRadius={radius.lg} />
        </View>
      </View>
    );
  }

  if (error || !order) {
    return (
      <View style={styles.root}>
        <View style={styles.empty}>
          <Ionicons name="alert-circle-outline" size={52} color={colors.error} />
          <Text style={styles.emptyTitle}>{error ?? 'Order not found'}</Text>
          {error && (
            <Pressable style={styles.retryBtn} onPress={() => { setLoading(true); load().finally(() => setLoading(false)); }}>
              <Text style={styles.retryText}>Try Again</Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  }

  const currentStep = statusIndex(order.status);
  const active = isActive(order.status);

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
    >
      {/* Order ID + status */}
      <View style={styles.headerCard}>
        <Text style={styles.orderId}>#{order.id.slice(-8).toUpperCase()}</Text>
        <Text style={styles.orderStatus}>{titleCase(order.status)}</Text>
        <Text style={styles.orderDate}>{order.estimated_delivery_at
          ? `Est. delivery: ${formatTime(order.estimated_delivery_at)}`
          : 'Estimated time not available'}
        </Text>
      </View>

      {/* ETA card for active orders */}
      {active && eta && (
        <View style={styles.etaCard}>
          <View style={styles.etaLeft}>
            <Text style={styles.etaMinutes}>{eta.predictedEtaMinutes}</Text>
            <Text style={styles.etaUnit}>min</Text>
          </View>
          <View style={styles.etaRight}>
            <Text style={styles.etaLabel}>Estimated delivery time</Text>
            {eta.route.distanceToDropoffKm > 0 && (
              <Text style={styles.etaSub}>{eta.route.distanceToDropoffKm.toFixed(1)} km away</Text>
            )}
          </View>
        </View>
      )}

      {/* Progress tracker */}
      {order.status !== 'cancelled' && (
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Order Progress</Text>
          {STATUS_STEPS.map((step, i) => {
            const done = i <= currentStep;
            const isCurrent = i === currentStep;
            const isPast = i < currentStep;
            return (
              <View key={step.key} style={styles.timelineRow}>
                <View style={styles.timelineLeft}>
                  <View style={[styles.timelineDot, done && styles.timelineDotDone, isCurrent && styles.timelineDotCurrent]}>
                    {isPast && <Ionicons name="checkmark" size={14} color={colors.primary} />}
                    {isCurrent && <View style={styles.timelineDotInner} />}
                  </View>
                  {i < STATUS_STEPS.length - 1 && (
                    <View style={[styles.timelineLine, isPast && styles.timelineLineDone]} />
                  )}
                </View>
                <Text style={[styles.timelineLabel, done && styles.timelineLabelDone]}>{step.label}</Text>
              </View>
            );
          })}
        </View>
      )}

      {/* Driver info */}
      {order.driver_name && (
        <View style={styles.driverCard}>
          <View style={styles.driverAvatar}>
            <Text style={{ fontSize: 22 }}>🛵</Text>
          </View>
          <View style={styles.driverInfo}>
            <Text style={styles.driverLabel}>Your delivery partner</Text>
            <Text style={styles.driverName}>{order.driver_name}</Text>
            {order.driver_phone && (
              <Text style={styles.driverPhone}>{order.driver_phone}</Text>
            )}
          </View>
        </View>
      )}

      {/* Items */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>Items Ordered</Text>
        {order.items.map((item, i) => (
          <View key={i} style={styles.itemRow}>
            <Text style={styles.itemQty}>{item.quantity}×</Text>
            <Text style={styles.itemName}>{item.name}</Text>
            <Text style={styles.itemPrice}>{formatCurrency(item.price_paise * item.quantity)}</Text>
          </View>
        ))}
      </View>

      {/* Pricing */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>Bill Summary</Text>
        {order.subtotal_paise != null && <PricingRow label="Subtotal" value={order.subtotal_paise} />}
        {order.delivery_fee_paise != null && <PricingRow label="Delivery fee" value={order.delivery_fee_paise} />}
        {(order.discount_paise ?? 0) > 0 && <PricingRow label="Discount" value={-(order.discount_paise ?? 0)} positive />}
        <View style={styles.divider} />
        <PricingRow label="Total" value={order.total_paise} bold />
      </View>

      {/* Delivery address */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>Delivery Address</Text>
        <Text style={styles.address}>{order.delivery_address}</Text>
      </View>

      {/* History timeline */}
      {order.history.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Activity</Text>
          {[...order.history].reverse().map((h, i) => (
            <View key={i} style={styles.historyRow}>
              <View style={styles.historyDot} />
              <View style={styles.historyBody}>
                <Text style={styles.historyStatus}>{titleCase(h.status)}</Text>
                {h.note ? <Text style={styles.historyNote}>{h.note}</Text> : null}
              </View>
            </View>
          ))}
        </View>
      )}

      {/* Actions */}
      {active && (
        <Pressable style={styles.cancelBtn} onPress={cancelOrder}>
          <Text style={styles.cancelBtnText}>Cancel Order</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

function PricingRow({ label, value, bold, positive }: { label: string; value: number; bold?: boolean; positive?: boolean }) {
  return (
    <View style={styles.pricingRow}>
      <Text style={[styles.pricingLabel, bold && styles.bold]}>{label}</Text>
      <Text style={[styles.pricingValue, bold && styles.pricingBold, positive && { color: colors.success }]}>
        {value < 0 ? `-₹${Math.round(Math.abs(value) / 100)}` : formatCurrency(value)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md },
  loadingContent: { padding: spacing.lg, gap: spacing.md },

  headerCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    gap: 4,
  },
  orderId: { fontSize: 13, color: colors.textSub, fontWeight: '600' },
  orderStatus: { fontSize: 24, fontWeight: '900', color: colors.text },
  orderDate: { ...typography.sm, color: colors.textSub, marginTop: 2 },

  etaCard: {
    backgroundColor: colors.primaryFaded,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.primary,
    padding: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  etaLeft: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  etaMinutes: { fontSize: 42, fontWeight: '900', color: colors.primary },
  etaUnit: { fontSize: 18, fontWeight: '700', color: colors.primaryDark },
  etaRight: { flex: 1 },
  etaLabel: { fontSize: 15, fontWeight: '700', color: colors.text },
  etaSub: { ...typography.sm, color: colors.textSub, marginTop: 2 },

  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  sectionLabel: { fontSize: 12, fontWeight: '700', color: colors.textSub, textTransform: 'uppercase', letterSpacing: 0.5 },

  timelineRow: { flexDirection: 'row', gap: spacing.md, minHeight: 40 },
  timelineLeft: { alignItems: 'center', width: 28 },
  timelineDot: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1.5, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  timelineDotDone: { backgroundColor: colors.primaryFaded, borderColor: colors.primary },
  timelineDotCurrent: { borderColor: colors.primary, borderWidth: 2 },
  timelineDotInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  timelineLine: { width: 2, flex: 1, backgroundColor: colors.border, marginTop: 4 },
  timelineLineDone: { backgroundColor: colors.primary },
  timelineLabel: { ...typography.sm, color: colors.textMuted, paddingTop: 6, flex: 1 },
  timelineLabelDone: { color: colors.text, fontWeight: '600' },

  driverCard: {
    backgroundColor: colors.infoFaded,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.info,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  driverAvatar: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: 'rgba(59,130,246,0.2)',
    alignItems: 'center', justifyContent: 'center',
  },
  driverInfo: { flex: 1, gap: 3 },
  driverLabel: { fontSize: 11, fontWeight: '700', color: colors.info, textTransform: 'uppercase', letterSpacing: 0.5 },
  driverName: { fontSize: 16, fontWeight: '800', color: colors.text },
  driverPhone: { ...typography.sm, color: colors.textSub },

  itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  itemQty: { color: colors.textSub, fontWeight: '700', fontSize: 14, width: 28 },
  itemName: { flex: 1, color: colors.text, fontSize: 14 },
  itemPrice: { color: colors.text, fontWeight: '700', fontSize: 14 },

  pricingRow: { flexDirection: 'row', justifyContent: 'space-between' },
  pricingLabel: { color: colors.textSub, fontSize: 14 },
  pricingValue: { color: colors.text, fontSize: 14 },
  pricingBold: { color: colors.primary, fontWeight: '900', fontSize: 16 },
  bold: { fontWeight: '700', color: colors.text },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 2 },

  address: { ...typography.base, color: colors.text, lineHeight: 22 },

  historyRow: { flexDirection: 'row', gap: spacing.md },
  historyDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary, marginTop: 6 },
  historyBody: { flex: 1, gap: 2 },
  historyStatus: { fontWeight: '700', color: colors.text, fontSize: 14 },
  historyNote: { ...typography.sm, color: colors.textSub },

  cancelBtn: {
    borderWidth: 1.5,
    borderColor: colors.error,
    borderRadius: radius.lg,
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  cancelBtnText: { color: colors.error, fontWeight: '700', fontSize: 15 },

  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxxl, gap: spacing.md },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  retryBtn: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, paddingHorizontal: spacing.xxl },
  retryText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});

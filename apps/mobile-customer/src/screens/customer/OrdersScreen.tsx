import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api, OrderSummary } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { OrderCardSkeleton } from '../../components/Skeleton';
import { showToast } from '../../components/Toast';
import { colors, fontWeights, letterSpacing, modeMeta, radius, spacing, typography } from '../../theme';
import { Badge, Button, Card, EmptyState, FadeSlideIn, PressableScale } from '../../components/ui';
import { errorFeedback, lightImpact, successFeedback } from '../../utils/haptics';
import type { TrackExploreScreenProps } from '../../navigation/types';

function formatCurrency(paise: number) {
  return `₹${Math.round(paise / 100)}`;
}

function formatDate(iso?: string) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch { return ''; }
}

function titleCase(s: string) {
  return s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

const STATUS_COLORS: Record<string, string> = {
  created: colors.primary,
  pending: colors.primary,
  preparing: colors.primary,
  delivered: colors.success,
  completed: colors.success,
  cancelled: colors.error,
  confirmed: colors.info,
  accepted: colors.info,
  picked_up: colors.info,
  out_for_delivery: colors.infoBright,
};

function statusColor(status: string) {
  return STATUS_COLORS[status.toLowerCase()] ?? colors.textSub;
}

function isActive(status: string) {
  return !['delivered', 'cancelled'].includes(status.toLowerCase());
}

export default function OrdersScreen({ navigation }: TrackExploreScreenProps) {
  const { token } = useAuth();
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const data = await api.getOrders();
      setOrders(data);
    } catch (e) {
      setError('Could not load orders. Check your connection.');
    }
  }, [token]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
    const interval = setInterval(() => { void load(); }, 30000);
    return () => clearInterval(interval);
  }, [load]);

  const onRefresh = useCallback(() => {
    lightImpact();
    setRefreshing(true);
    load().finally(() => setRefreshing(false));
  }, [load]);

  async function handleReorder(id: string) {
    try {
      const res = await api.reorder(id);
      successFeedback();
      showToast({ message: 'Reorder placed!', type: 'success' });
      navigation.navigate('OrderDetail', { orderId: res.id });
    } catch (e) {
      errorFeedback();
      showToast({ message: e instanceof Error ? e.message : 'Reorder failed', type: 'error' });
    }
  }

  const activeOrders = orders.filter(o => isActive(o.status));
  const pastOrders = orders.filter(o => !isActive(o.status));

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>My Orders</Text>
      </View>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {loading ? (
          [0, 1, 2, 3].map(i => <OrderCardSkeleton key={i} />)
        ) : error ? (
          <EmptyState
            icon={<Ionicons name="cloud-offline-outline" size={40} color={colors.textMuted} />}
            title="Could not load orders"
            subtitle={error}
            cta={{
              label: 'Try Again',
              onPress: () => { setLoading(true); load().finally(() => setLoading(false)); },
            }}
          />
        ) : orders.length === 0 ? (
          <EmptyState
            icon={<Ionicons name="receipt-outline" size={40} color={colors.primary} />}
            title="No orders yet"
            subtitle="Your order history will appear here"
          />
        ) : (
          <>
            {activeOrders.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Active</Text>
                {activeOrders.map((order, index) => (
                  <FadeSlideIn key={order.id} delay={Math.min(index, 8) * 60}>
                    <OrderCard
                      order={order}
                      onPress={() => navigation.navigate('OrderDetail', { orderId: order.id })}
                      onReorder={handleReorder}
                      active
                    />
                  </FadeSlideIn>
                ))}
              </View>
            )}

            {pastOrders.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Past Orders</Text>
                {pastOrders.map((order, index) => (
                  <FadeSlideIn key={order.id} delay={Math.min(activeOrders.length + index, 8) * 60}>
                    <OrderCard
                      order={order}
                      onPress={() => navigation.navigate('OrderDetail', { orderId: order.id })}
                      onReorder={handleReorder}
                    />
                  </FadeSlideIn>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function ModeChip({ type }: { type: NonNullable<OrderSummary['order_type']> }) {
  const meta = modeMeta[type];
  return (
    <View style={[styles.modeChip, { backgroundColor: meta.faded }]}>
      <Ionicons name={meta.icon} size={11} color={meta.color} />
      <Text style={[styles.modeChipText, { color: meta.color }]}>{meta.label}</Text>
    </View>
  );
}

function OrderCard({ order, onPress, onReorder, active }: {
  order: OrderSummary;
  onPress: () => void;
  onReorder: (id: string) => void;
  active?: boolean;
}) {
  return (
    <PressableScale haptic onPress={onPress}>
      <Card elevation={active ? 'md' : 'sm'} glow={active} style={styles.card}>
        <View style={styles.cardTop}>
          <View style={styles.cardLeft}>
            {order.restaurant_name ? (
              <Text style={styles.restaurantName}>{order.restaurant_name}</Text>
            ) : null}
            <Text style={styles.orderId}>#{order.id.slice(-8).toUpperCase()}</Text>
            <Text style={styles.orderDate}>{formatDate(order.created_at)}</Text>
            {order.order_type ? <ModeChip type={order.order_type} /> : null}
          </View>
          <Badge label={titleCase(order.status)} color={statusColor(order.status)} size="sm" />
        </View>

        <View style={styles.cardBottom}>
          <Text style={styles.total}>{formatCurrency(order.total_paise)}</Text>
          {order.status === 'delivered' && (
            <Button
              label="Reorder"
              variant="secondary"
              size="sm"
              leftIcon={<Ionicons name="refresh-outline" size={14} color={colors.primary} />}
              style={styles.reorderBtn}
              textStyle={styles.reorderText}
              onPress={() => onReorder(order.id)}
            />
          )}
          {active && (
            <View style={styles.trackBtn}>
              <Text style={styles.trackText}>Track →</Text>
            </View>
          )}
        </View>
      </Card>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md },
  title: { fontSize: 26, fontWeight: fontWeights.black, color: colors.text, letterSpacing: letterSpacing.tight },
  scroll: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.sm },

  section: { gap: spacing.sm },
  sectionTitle: {
    fontSize: 12,
    fontWeight: fontWeights.bold,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: letterSpacing.wider,
    marginTop: spacing.xs,
  },

  card: { gap: spacing.md },

  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardLeft: { gap: 4, flex: 1, paddingRight: spacing.sm },
  restaurantName: { fontSize: 15, fontWeight: fontWeights.heavy, color: colors.primary, letterSpacing: letterSpacing.snug },
  orderId: { fontSize: 13, fontWeight: fontWeights.semibold, color: colors.textSub },
  orderDate: { ...typography.xs, color: colors.textMuted },

  cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  total: { fontSize: 17, fontWeight: fontWeights.heavy, color: colors.primary, letterSpacing: letterSpacing.snug },

  reorderBtn: { borderColor: colors.primary },
  reorderText: { color: colors.primary },

  trackBtn: {
    backgroundColor: colors.primaryFaded,
    borderRadius: radius.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  trackText: { color: colors.primary, fontWeight: fontWeights.bold, fontSize: 13 },

  modeChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    alignSelf: 'flex-start',
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm, paddingVertical: 2,
    marginTop: 2,
  },
  modeChipText: { fontSize: 11, fontWeight: fontWeights.bold },
});

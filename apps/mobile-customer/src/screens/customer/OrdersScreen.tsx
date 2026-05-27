import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable, RefreshControl, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api, OrderSummary } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { OrderCardSkeleton } from '../../components/Skeleton';
import { showToast } from '../../components/Toast';
import { colors, radius, spacing, typography } from '../../theme';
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

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  created: { bg: 'rgba(245,158,11,0.12)', text: colors.warning },
  pending: { bg: 'rgba(245,158,11,0.12)', text: colors.warning },
  delivered: { bg: colors.successFaded, text: colors.success },
  cancelled: { bg: colors.errorFaded, text: colors.error },
  confirmed: { bg: colors.infoFaded, text: colors.info },
  accepted: { bg: colors.infoFaded, text: colors.info },
  preparing: { bg: 'rgba(168,85,247,0.12)', text: '#a855f7' },
  picked_up: { bg: colors.infoFaded, text: colors.info },
  out_for_delivery: { bg: 'rgba(59,130,246,0.15)', text: '#60a5fa' },
};

function statusStyle(status: string) {
  return STATUS_COLORS[status.toLowerCase()] ?? { bg: colors.surface, text: colors.textSub };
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
    setRefreshing(true);
    load().finally(() => setRefreshing(false));
  }, [load]);

  async function handleReorder(id: string) {
    try {
      const res = await api.reorder(id);
      showToast({ message: 'Reorder placed!', type: 'success' });
      navigation.navigate('OrderDetail', { orderId: res.id });
    } catch (e) {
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
          <View style={styles.errorView}>
            <Ionicons name="cloud-offline-outline" size={52} color={colors.textMuted} />
            <Text style={styles.errorTitle}>Could not load orders</Text>
            <Text style={styles.errorSub}>{error}</Text>
            <Pressable style={styles.retryBtn} onPress={() => { setLoading(true); load().finally(() => setLoading(false)); }}>
              <Text style={styles.retryText}>Try Again</Text>
            </Pressable>
          </View>
        ) : orders.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="receipt-outline" size={52} color={colors.textMuted} />
            <Text style={styles.emptyTitle}>No orders yet</Text>
            <Text style={styles.emptySub}>Your order history will appear here</Text>
          </View>
        ) : (
          <>
            {activeOrders.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Active</Text>
                {activeOrders.map(order => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    onPress={() => navigation.navigate('OrderDetail', { orderId: order.id })}
                    onReorder={handleReorder}
                    active
                  />
                ))}
              </View>
            )}

            {pastOrders.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Past Orders</Text>
                {pastOrders.map(order => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    onPress={() => navigation.navigate('OrderDetail', { orderId: order.id })}
                    onReorder={handleReorder}
                  />
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function OrderCard({ order, onPress, onReorder, active }: {
  order: OrderSummary;
  onPress: () => void;
  onReorder: (id: string) => void;
  active?: boolean;
}) {
  const ss = statusStyle(order.status);
  return (
    <Pressable style={({ pressed }) => [styles.card, active && styles.cardActive, pressed && { opacity: 0.85 }]} onPress={onPress}>
      <View style={styles.cardTop}>
        <View style={styles.cardLeft}>
          {order.restaurant_name ? (
            <Text style={styles.restaurantName}>{order.restaurant_name}</Text>
          ) : null}
          <Text style={styles.orderId}>#{order.id.slice(-8).toUpperCase()}</Text>
          <Text style={styles.orderDate}>{formatDate(order.created_at)}</Text>
        </View>
        <View style={[styles.badge, { backgroundColor: ss.bg }]}>
          <Text style={[styles.badgeText, { color: ss.text }]}>{titleCase(order.status)}</Text>
        </View>
      </View>

      <View style={styles.cardBottom}>
        <Text style={styles.total}>{formatCurrency(order.total_paise)}</Text>
        {order.status === 'delivered' && (
          <Pressable
            style={styles.reorderBtn}
            onPress={e => { e.stopPropagation?.(); onReorder(order.id); }}
          >
            <Text style={styles.reorderText}>↺ Reorder</Text>
          </Pressable>
        )}
        {active && (
          <View style={styles.trackBtn}>
            <Text style={styles.trackText}>Track →</Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md },
  title: { fontSize: 26, fontWeight: '900', color: colors.text },
  scroll: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.sm },

  section: { gap: spacing.sm },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.textSub, textTransform: 'uppercase', letterSpacing: 0.5 },

  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardActive: { borderColor: colors.primary },

  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardLeft: { gap: 4 },
  restaurantName: { fontSize: 15, fontWeight: '800', color: colors.primary },
  orderId: { fontSize: 13, fontWeight: '600', color: colors.textSub },
  orderDate: { ...typography.xs, color: colors.textMuted },

  badge: { borderRadius: radius.full, paddingVertical: 4, paddingHorizontal: spacing.md },
  badgeText: { fontSize: 12, fontWeight: '700' },

  cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  total: { fontSize: 17, fontWeight: '800', color: colors.primary },

  reorderBtn: {
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: radius.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  reorderText: { color: colors.primary, fontWeight: '700', fontSize: 13 },

  trackBtn: {
    backgroundColor: colors.primaryFaded,
    borderRadius: radius.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  trackText: { color: colors.primary, fontWeight: '700', fontSize: 13 },

  errorView: { alignItems: 'center', paddingVertical: spacing.xxxl * 2, gap: spacing.md },
  errorTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  errorSub: { ...typography.sm, color: colors.textSub, textAlign: 'center' },
  retryBtn: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, paddingHorizontal: spacing.xxl },
  retryText: { color: '#fff', fontWeight: '700', fontSize: 15 },

  empty: { alignItems: 'center', paddingVertical: spacing.xxxl * 2, gap: spacing.sm },
  emptyTitle: { fontSize: 20, fontWeight: '800', color: colors.text },
  emptySub: { ...typography.sm, color: colors.textSub },
});

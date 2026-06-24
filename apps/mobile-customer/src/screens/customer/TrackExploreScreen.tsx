import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated, RefreshControl,
  ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { api, Offer, OrderSummary, TrendingRestaurant } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { showToast } from '../../components/Toast';
import { OrderCardSkeleton, SkeletonBox } from '../../components/Skeleton';
import { OfferBanners, OfferModal } from '../../components/OfferBanners';
import { colors, fontWeights, letterSpacing, modeMeta, radius, shadows, spacing, typography } from '../../theme';
import { Badge, Button, EmptyState, FadeSlideIn, PressableScale } from '../../components/ui';
import { lightImpact } from '../../utils/haptics';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { TrackExploreStackParamList } from '../../navigation/types';

export type TrackExploreScreenProps = NativeStackScreenProps<TrackExploreStackParamList, 'TrackExplore'>;

// picked_up is terminal for pickup/dine-in but active for delivery (driver still en route)
function isTerminal(status: string, orderType?: string) {
  if (['delivered', 'cancelled', 'completed'].includes(status)) return true;
  if (status === 'picked_up' && orderType !== 'delivery') return true;
  return false;
}

function formatCurrency(p: number) { return `₹${Math.round(p / 100)}`; }
function formatDate(iso?: string) {
  if (!iso) return '';
  try { return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); }
  catch { return ''; }
}
function titleCase(s: string) { return s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()); }

const STATUS_BG: Record<string, string> = {
  created: colors.primaryFaded, table_requested: colors.infoFaded, table_confirmed: colors.infoFaded,
  deposit_paid: colors.infoFaded, dine_in_arrived: colors.successFaded, bill_sent: colors.primaryFaded,
  accepted: colors.infoFaded, preparing: colors.primaryFaded, on_the_way: colors.primaryFaded,
  ready: colors.successFaded, delivered: colors.successFaded, picked_up: colors.successFaded,
  completed: colors.successFaded, cancelled: colors.errorFaded,
};
const STATUS_COLOR: Record<string, string> = {
  created: colors.primary, table_requested: colors.info, table_confirmed: colors.info,
  deposit_paid: colors.info, dine_in_arrived: colors.success, bill_sent: colors.primary,
  accepted: colors.info, preparing: colors.primary, on_the_way: colors.primary,
  ready: colors.success, delivered: colors.success, picked_up: colors.success,
  completed: colors.success, cancelled: colors.error,
};

export default function TrackExploreScreen({ navigation }: TrackExploreScreenProps) {
  const { token } = useAuth();
  const { appliedCoupon, applyCouponCode } = useCart();
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [trending, setTrending] = useState<TrendingRestaurant[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [selectedOffer, setSelectedOffer] = useState<Offer | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reordering, setReordering] = useState<string | null>(null);
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const activeOrder = orders.find(o => !isTerminal(o.status.toLowerCase(), o.order_type)) ?? null;
  const hasActive = !!activeOrder;

  // Pulse animation for the live tracking dot
  useEffect(() => {
    if (!hasActive) { pulseAnim.setValue(1); return; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.6, duration: 900, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [hasActive, pulseAnim]);

  const load = useCallback(async () => {
    if (!token) return;
    let coords: { lat: number; lng: number } | null = null;
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        coords = { lat: loc.coords.latitude, lng: loc.coords.longitude };
      }
    } catch {}

    const [oRes, tRes, offRes] = await Promise.allSettled([
      api.getOrders(),
      api.trendingRestaurants(coords?.lat, coords?.lng),
      api.marketplaceOffers(),
    ]);
    if (oRes.status === 'fulfilled') setOrders(oRes.value);
    if (tRes.status === 'fulfilled') setTrending(tRes.value.slice(0, 6));
    if (offRes.status === 'fulfilled') setOffers(offRes.value.slice(0, 3));
  }, [token]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  useEffect(() => {
    const interval = setInterval(load, 30000);
    return () => clearInterval(interval);
  }, [load]);

  const onRefresh = useCallback(() => {
    lightImpact();
    setRefreshing(true);
    load().finally(() => setRefreshing(false));
  }, [load]);

  async function reorder(orderId: string) {
    setReordering(orderId);
    try {
      const result = await api.reorder(orderId);
      showToast({ message: 'Items added to cart!', type: 'success' });
      navigation.navigate('OrderDetail', { orderId: result.id });
    } catch (e) {
      showToast({ message: e instanceof Error ? e.message : 'Could not reorder', type: 'error' });
    } finally {
      setReordering(null);
    }
  }

  const goToDetail = (orderId: string) => navigation.navigate('OrderDetail', { orderId });

  if (loading) {
    return (
      <SafeAreaView style={s.root} edges={['top']}>
        <View style={s.loadingContent}>
          <SkeletonBox height={140} borderRadius={radius.lg} />
          <SkeletonBox height={80} borderRadius={radius.lg} />
          {[0,1,2].map(i => <OrderCardSkeleton key={i} />)}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={hasActive ? colors.primary : colors.info} />}
      >
        {/* ── TRACKING MODE ── */}
        {hasActive && activeOrder && (
          <>
            <FadeSlideIn>
              <View style={s.trackHeader}>
                <View style={s.trackHeaderLeft}>
                  <View style={s.liveDotWrap}>
                    <Animated.View style={[s.liveDotPulse, { transform: [{ scale: pulseAnim }] }]} />
                    <View style={s.liveDot} />
                  </View>
                  <Text style={s.trackHeaderTitle}>Live Tracking</Text>
                </View>
                <Text style={s.trackHeaderSub}>Updates every 30s</Text>
              </View>
            </FadeSlideIn>

            <FadeSlideIn delay={60}>
              <PressableScale style={s.activeCard} haptic onPress={() => goToDetail(activeOrder.id)}>
                <View style={s.activeCardTop}>
                  <View style={s.activeCardLeft}>
                    <Text style={s.activeRestaurant}>{activeOrder.restaurant_name}</Text>
                    <Text style={s.activeOrderId}>#{activeOrder.id.slice(-8).toUpperCase()}</Text>
                  </View>
                  <Badge
                    label={titleCase(activeOrder.status)}
                    size="sm"
                    color={STATUS_COLOR[activeOrder.status] ?? colors.primary}
                    fadedColor={STATUS_BG[activeOrder.status] ?? colors.primaryFaded}
                  />
                </View>
                <View style={s.activeCardBottom}>
                  <Text style={s.activeTotal}>{formatCurrency(activeOrder.total_paise)}</Text>
                  <View style={s.trackArrow}>
                    <Text style={s.trackArrowText}>View Details</Text>
                    <Ionicons name="chevron-forward" size={16} color={colors.primary} />
                  </View>
                </View>
                <ActiveOrderFooter order={activeOrder} />
              </PressableScale>
            </FadeSlideIn>
          </>
        )}

        {/* ── EXPLORE MODE header (no active order) ── */}
        {!hasActive && (
          <FadeSlideIn>
            <View style={s.exploreHeader}>
              <Text style={s.exploreTitle}>Explore</Text>
              <Text style={s.exploreSub}>Discover restaurants, deals, and more</Text>
            </View>
          </FadeSlideIn>
        )}

        {/* Offers banner */}
        {offers.length > 0 && (
          <FadeSlideIn delay={120} style={s.section}>
            <Text style={s.sectionTitle}>Today's Deals</Text>
            <OfferBanners
              offers={offers}
              loading={false}
              appliedCoupon={appliedCoupon}
              onPress={setSelectedOffer}
            />
          </FadeSlideIn>
        )}

        {/* Trending restaurants (explore mode) */}
        {!hasActive && trending.length > 0 && (
          <View style={s.section}>
            <Text style={s.sectionTitle}>Trending Near You</Text>
            {trending.map((r, i) => (
              <FadeSlideIn key={r.id} delay={Math.min(i, 8) * 60}>
                <PressableScale
                  style={s.trendCard}
                  haptic
                  onPress={() => (navigation as any).navigate('HomeTab', {
                    screen: 'RestaurantDetail',
                    params: {
                      restaurantId: r.id, restaurantName: r.name,
                      restaurantRating: r.rating, restaurantDistanceKm: r.distance_km,
                      restaurantEtaMinutes: r.predicted_eta_minutes, restaurantCuisine: r.cuisine_type,
                    },
                  })}
                >
                  <View style={s.trendLeft}>
                    <Text style={s.trendName} numberOfLines={1}>{r.name}</Text>
                    <Text style={s.trendMeta}>
                      {r.cuisine_type ?? 'Restaurant'}{r.distance_km != null ? ` · ${Number(r.distance_km).toFixed(1)} km` : ''}
                    </Text>
                  </View>
                  <View style={s.trendRight}>
                    {r.rating != null && (
                      <Badge
                        label={Number(r.rating).toFixed(1)}
                        size="sm"
                        uppercase={false}
                        color={colors.star}
                        icon={<Ionicons name="star" size={10} color={colors.star} />}
                      />
                    )}
                    <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                  </View>
                </PressableScale>
              </FadeSlideIn>
            ))}
          </View>
        )}

        {/* Recent orders */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>{hasActive ? 'Recent Orders' : 'Order History'}</Text>
          {orders.length === 0 ? (
            <EmptyState
              icon="📦"
              title="No orders yet"
              subtitle="Your orders will show up here once you place one"
            />
          ) : (
            orders.slice(0, 10).map((order, i) => (
              <FadeSlideIn key={order.id} delay={Math.min(i, 8) * 60}>
                <PressableScale style={s.orderCard} haptic onPress={() => goToDetail(order.id)}>
                  <View style={s.orderCardTop}>
                    <View style={s.orderCardLeft}>
                      <Text style={s.orderRestaurant}>{order.restaurant_name}</Text>
                      <Text style={s.orderMeta}>
                        #{order.id.slice(-8).toUpperCase()} · {formatDate(order.created_at)}
                      </Text>
                      {order.order_type ? (
                        <View style={[s.modeChip, { backgroundColor: modeMeta[order.order_type].faded }]}>
                          <Ionicons name={modeMeta[order.order_type].icon} size={10} color={modeMeta[order.order_type].color} />
                          <Text style={[s.modeChipText, { color: modeMeta[order.order_type].color }]}>
                            {modeMeta[order.order_type].label}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Badge
                      label={titleCase(order.status)}
                      size="sm"
                      color={STATUS_COLOR[order.status] ?? colors.primary}
                      fadedColor={STATUS_BG[order.status] ?? colors.primaryFaded}
                    />
                  </View>
                  <View style={s.orderCardBottom}>
                    <Text style={s.orderTotal}>{formatCurrency(order.total_paise)}</Text>
                    {isTerminal(order.status.toLowerCase(), order.order_type) && (
                      <Button
                        label="Reorder"
                        size="sm"
                        variant="secondary"
                        loading={reordering === order.id}
                        disabled={!!reordering}
                        onPress={() => reorder(order.id)}
                        style={s.reorderBtn}
                        textStyle={s.reorderText}
                      />
                    )}
                  </View>
                </PressableScale>
              </FadeSlideIn>
            ))
          )}
        </View>
      </ScrollView>

      <OfferModal
        offer={selectedOffer}
        isApplied={!!selectedOffer && appliedCoupon === selectedOffer.code}
        onApply={offer => {
          applyCouponCode(offer.code);
          setSelectedOffer(null);
          showToast({ message: `Coupon "${offer.code}" applied!`, type: 'success' });
        }}
        onClose={() => setSelectedOffer(null)}
      />
    </SafeAreaView>
  );
}

function fmt(iso: string) {
  return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function ActiveOrderFooter({ order }: { order: OrderSummary }) {
  const isDineIn = order.order_type === 'dine_in';

  if (isDineIn) {
    switch (order.status) {
      case 'table_requested': {
        const confirmBy = order.created_at
          ? fmt(new Date(new Date(order.created_at).getTime() + 15 * 60 * 1000).toISOString())
          : null;
        return (
          <View style={[s.etaBanner, s.etaBannerPending]}>
            <Ionicons name="hourglass-outline" size={14} color={modeMeta.dine_in.color} />
            <Text style={[s.etaBannerText, { color: modeMeta.dine_in.color }]}>
              Awaiting confirmation{confirmBy ? ` by ${confirmBy}` : ''}
            </Text>
          </View>
        );
      }
      case 'table_confirmed':
        return (
          <View style={[s.etaBanner, s.etaBannerSuccess]}>
            <Ionicons name="checkmark-circle-outline" size={14} color={colors.success} />
            <Text style={[s.etaBannerText, { color: colors.success }]}>Table confirmed · select your food to pay deposit</Text>
          </View>
        );
      case 'deposit_paid':
        return (
          <View style={[s.etaBanner, s.etaBannerSuccess]}>
            <Ionicons name="shield-checkmark-outline" size={14} color={colors.success} />
            <Text style={[s.etaBannerText, { color: colors.success }]}>
              Booking secured{order.scheduled_at ? ` · arrive by ${fmt(order.scheduled_at)}` : ''}
            </Text>
          </View>
        );
      case 'dine_in_arrived':
        return (
          <View style={[s.etaBanner, s.etaBannerSuccess]}>
            <Ionicons name="restaurant-outline" size={14} color={colors.success} />
            <Text style={[s.etaBannerText, { color: colors.success }]}>You've arrived · enjoy your meal!</Text>
          </View>
        );
      case 'bill_sent':
        return (
          <View style={[s.etaBanner, { backgroundColor: colors.primaryFaded }]}>
            <Ionicons name="receipt-outline" size={14} color={colors.primary} />
            <Text style={s.etaBannerText}>Your bill is ready</Text>
          </View>
        );
      default:
        return null;
    }
  }

  if (!order.estimated_delivery_at) return null;
  return (
    <View style={s.etaBanner}>
      <Ionicons name="time-outline" size={14} color={colors.primary} />
      <Text style={s.etaBannerText}>
        Est. {order.order_type === 'pickup' ? 'ready' : 'delivery'}: {fmt(order.estimated_delivery_at)}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  modeChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    alignSelf: 'flex-start',
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm, paddingVertical: 2,
    marginTop: 3,
  },
  modeChipText: { fontSize: 10, fontWeight: fontWeights.bold },
  content: { padding: spacing.lg, paddingBottom: 40, gap: spacing.lg },
  loadingContent: { padding: spacing.lg, gap: spacing.md },

  // Track mode
  trackHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: -spacing.sm,
  },
  trackHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  liveDotWrap: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  liveDotPulse: {
    position: 'absolute', width: 20, height: 20, borderRadius: 10,
    backgroundColor: 'rgba(245,158,11,0.3)',
  },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  trackHeaderTitle: {
    ...typography.xl, fontWeight: fontWeights.black, color: colors.text,
    letterSpacing: letterSpacing.tight,
  },
  trackHeaderSub: { ...typography.xs, color: colors.textMuted },

  activeCard: {
    backgroundColor: colors.card, borderRadius: radius.lg,
    borderWidth: 1.5, borderColor: colors.primary, padding: spacing.lg, gap: spacing.md,
    ...shadows.glow,
  },
  activeCardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  activeCardLeft: { flex: 1, gap: 3, marginRight: spacing.sm },
  activeRestaurant: {
    fontSize: 18, fontWeight: fontWeights.black, color: colors.text,
    letterSpacing: letterSpacing.snug,
  },
  activeOrderId: { ...typography.xs, color: colors.textMuted },
  activeCardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  activeTotal: { fontSize: 16, fontWeight: fontWeights.heavy, color: colors.primary },
  trackArrow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  trackArrowText: { fontSize: 13, fontWeight: fontWeights.semibold, color: colors.primary },
  etaBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    backgroundColor: colors.primaryFaded, borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.primary + '40',
    padding: spacing.sm,
  },
  etaBannerText: { fontSize: 13, fontWeight: fontWeights.bold, color: colors.primary },
  etaBannerPending: { backgroundColor: colors.infoFaded, borderColor: colors.info },
  etaBannerSuccess: { backgroundColor: colors.successFaded, borderColor: colors.success },

  // Explore mode
  exploreHeader: { gap: 3, marginBottom: -spacing.sm },
  exploreTitle: {
    ...typography.xxl, fontWeight: fontWeights.black, color: colors.text,
    letterSpacing: letterSpacing.tight,
  },
  exploreSub: { ...typography.sm, color: colors.textSub },

  section: { gap: spacing.sm },
  sectionTitle: {
    fontSize: 12, fontWeight: fontWeights.heavy, color: colors.textSub,
    textTransform: 'uppercase', letterSpacing: letterSpacing.wider,
  },

  trendCard: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.card, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border, padding: spacing.md,
    ...shadows.sm,
  },
  trendLeft: { flex: 1, gap: 2 },
  trendName: { fontSize: 14, fontWeight: fontWeights.bold, color: colors.text },
  trendMeta: { ...typography.xs, color: colors.textMuted },
  trendRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },

  orderCard: {
    backgroundColor: colors.card, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: spacing.sm,
    ...shadows.sm,
  },
  orderCardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  orderCardLeft: { flex: 1, gap: 2, marginRight: spacing.sm },
  orderRestaurant: { fontSize: 14, fontWeight: fontWeights.bold, color: colors.text },
  orderMeta: { ...typography.xs, color: colors.textMuted },
  orderCardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  orderTotal: { fontSize: 14, fontWeight: fontWeights.heavy, color: colors.primary },
  reorderBtn: {
    backgroundColor: colors.primaryFaded, borderColor: colors.primary, borderWidth: 1,
    paddingVertical: 4, paddingHorizontal: spacing.md, minHeight: 28,
  },
  reorderText: { fontSize: 12, fontWeight: fontWeights.heavy, color: colors.primary },
});

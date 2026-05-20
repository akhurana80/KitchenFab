import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal, Pressable, RefreshControl, ScrollView, StyleSheet,
  Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { api, Offer, TrendingRestaurant, OrderSummary } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { OfferChipSkeleton, RestaurantCardSkeleton } from '../../components/Skeleton';
import { CartBar } from '../../components/CartBar';
import { showToast } from '../../components/Toast';
import { colors, radius, spacing, typography } from '../../theme';
import type { HomeScreenProps } from '../../navigation/types';

function formatCurrency(paise: number) {
  return `₹${Math.round(paise / 100)}`;
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function statusColor(s: string) {
  switch (s) {
    case 'delivered': return colors.success;
    case 'cancelled': return colors.error;
    case 'confirmed': case 'accepted': return colors.info;
    default: return colors.primary;
  }
}

function titleCase(s: string) {
  return s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

export default function HomeScreen({ navigation }: HomeScreenProps) {
  const { token } = useAuth();
  const { appliedCoupon, applyCouponCode } = useCart();
  const [selectedOffer, setSelectedOffer] = useState<Offer | null>(null);
  const [trending, setTrending] = useState<TrendingRestaurant[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [activeOrder, setActiveOrder] = useState<OrderSummary | null>(null);
  const [recentOrders, setRecentOrders] = useState<OrderSummary[]>([]);
  const [reordering, setReordering] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filtered, setFiltered] = useState<TrendingRestaurant[]>([]);
  const [lat, setLat] = useState(28.6139);
  const [lng, setLng] = useState(77.209);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void Location.requestForegroundPermissionsAsync().then(p => {
      if (p.status === 'granted') {
        Location.getCurrentPositionAsync({}).then(pos => {
          setLat(pos.coords.latitude);
          setLng(pos.coords.longitude);
        }).catch(() => {});
      }
    });
  }, []);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const [t, o, orders] = await Promise.allSettled([
        api.trendingRestaurants(lat, lng),
        api.marketplaceOffers(),
        api.getOrders(),
      ]);
      if (t.status === 'fulfilled') { setTrending(t.value); setFiltered(t.value); }
      else setError('Could not load restaurants. Check your connection.');
      if (o.status === 'fulfilled') setOffers(o.value);
      if (orders.status === 'fulfilled') {
        const all = orders.value;
        const active = all.find(ord => !['delivered', 'cancelled'].includes(ord.status));
        setActiveOrder(active ?? null);

        // Last delivered order per unique restaurant, up to 3
        const seen = new Set<string>();
        const recent: OrderSummary[] = [];
        for (const ord of all) {
          if (ord.status === 'delivered' && ord.restaurant_id && !seen.has(ord.restaurant_id)) {
            seen.add(ord.restaurant_id);
            recent.push(ord);
            if (recent.length === 3) break;
          }
        }
        setRecentOrders(recent);
      }
    } catch {
      setError('Something went wrong. Please try again.');
    }
  }, [token, lat, lng]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load().finally(() => setRefreshing(false));
  }, [load]);

  function onSearch(q: string) {
    setQuery(q);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      const lower = q.toLowerCase();
      setFiltered(q.trim()
        ? trending.filter(r =>
            r.name.toLowerCase().includes(lower) ||
            (r.cuisine_type?.toLowerCase().includes(lower) ?? false))
        : trending);
    }, 300);
  }

  async function handleReorder(orderId: string) {
    setReordering(orderId);
    try {
      const res = await api.reorder(orderId);
      showToast({ message: 'Order placed!', type: 'success' });
      navigation.getParent()?.navigate('OrdersTab', {
        screen: 'OrderDetail',
        params: { orderId: res.id },
      });
    } catch (e) {
      showToast({ message: e instanceof Error ? e.message : 'Could not reorder', type: 'error' });
    } finally {
      setReordering(null);
    }
  }

  if (error && !loading && trending.length === 0) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.errorView}>
          <Ionicons name="wifi-outline" size={52} color={colors.textMuted} />
          <Text style={styles.errorTitle}>Could not load</Text>
          <Text style={styles.errorSub}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={() => { setLoading(true); load().finally(() => setLoading(false)); }}>
            <Text style={styles.retryText}>Try Again</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.flex}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>{greeting()}! 👋</Text>
            <Text style={styles.subheading}>What are you craving today?</Text>
          </View>
        </View>

        {/* Search */}
        <View style={styles.searchRow}>
          <Ionicons name="search-outline" size={16} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={onSearch}
            placeholder="Search restaurants or dishes…"
            placeholderTextColor={colors.textMuted}
          />
          {query.length > 0 && (
            <Pressable onPress={() => onSearch('')} hitSlop={8}>
              <Text style={{ color: colors.textMuted, fontSize: 18 }}>✕</Text>
            </Pressable>
          )}
        </View>

        {/* Active order banner */}
        {activeOrder && (
          <Pressable
            style={styles.activeBanner}
            onPress={() => navigation.getParent()?.navigate('OrdersTab', {
              screen: 'OrderDetail',
              params: { orderId: activeOrder.id },
            })}
          >
            <View style={styles.activeBannerLeft}>
              <View style={[styles.activeDot, { backgroundColor: statusColor(activeOrder.status) }]} />
              <View>
                <Text style={styles.activeBannerTitle}>Active Order</Text>
                {activeOrder.restaurant_name ? (
                  <Text style={styles.activeBannerRestaurant}>{activeOrder.restaurant_name}</Text>
                ) : null}
                <Text style={styles.activeBannerStatus}>{titleCase(activeOrder.status)}</Text>
              </View>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.activeBannerTotal}>{formatCurrency(activeOrder.total_paise)}</Text>
              <Text style={styles.activeBannerCta}>Track →</Text>
            </View>
          </Pressable>
        )}

        {/* Order Again */}
        {!loading && recentOrders.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Order Again</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.reorderRow}>
              {recentOrders.map(order => (
                <View key={order.id} style={styles.reorderCard}>
                  <View style={styles.reorderCardIcon}>
                    <Text style={{ fontSize: 26 }}>🍽️</Text>
                  </View>
                  <Text style={styles.reorderName} numberOfLines={1}>
                    {order.restaurant_name ?? 'Restaurant'}
                  </Text>
                  <Text style={styles.reorderTotal}>{formatCurrency(order.total_paise)}</Text>
                  <Pressable
                    style={[styles.reorderBtn, reordering === order.id && { opacity: 0.6 }]}
                    onPress={() => handleReorder(order.id)}
                    disabled={reordering !== null}
                  >
                    <Text style={styles.reorderBtnText}>
                      {reordering === order.id ? 'Ordering…' : '↺ Reorder'}
                    </Text>
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Offers */}
        {(loading || offers.length > 0) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Today's Offers</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.offersRow}>
              {loading
                ? [0, 1, 2].map(i => <OfferChipSkeleton key={i} />)
                : offers.map(o => {
                    const isApplied = appliedCoupon === o.code;
                    return (
                      <Pressable
                        key={o.id}
                        style={[styles.offerChip, isApplied && styles.offerChipApplied]}
                        onPress={() => setSelectedOffer(o)}
                      >
                        <Text style={styles.offerCode}>{o.code}</Text>
                        <Text style={styles.offerTitle} numberOfLines={2}>{o.title}</Text>
                        {isApplied && <Text style={styles.offerAppliedTag}>Applied ✓</Text>}
                      </Pressable>
                    );
                  })}
            </ScrollView>
          </View>
        )}

        {/* Restaurant list */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            {query ? `Results for "${query}"` : 'Trending Near You'}
          </Text>
          {loading
            ? [0, 1, 2, 4].map(i => <RestaurantCardSkeleton key={i} />)
            : filtered.length === 0
              ? (
                <View style={styles.empty}>
                  <Ionicons name="restaurant-outline" size={48} color={colors.textMuted} />
                  <Text style={styles.emptyTitle}>No restaurants found</Text>
                  <Text style={styles.emptySub}>Try a different search or check back later</Text>
                </View>
              )
              : filtered.map(r => <RestaurantCard key={r.id} restaurant={r} onPress={() =>
                  navigation.navigate('RestaurantDetail', { restaurantId: r.id, restaurantName: r.name })
                } />)
          }
        </View>
      </ScrollView>
      <CartBar onPress={() => navigation.navigate('Checkout')} />
      </View>

      {/* Offer detail modal */}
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

function formatDiscount(offer: Offer): string {
  if (offer.discount_type === 'percentage') return `${offer.discount_value}% off`;
  return `₹${Math.round(offer.discount_value / 100)} off`;
}

function OfferModal({ offer, isApplied, onApply, onClose }: {
  offer: Offer | null;
  isApplied: boolean;
  onApply: (offer: Offer) => void;
  onClose: () => void;
}) {
  if (!offer) return null;
  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        <Pressable style={styles.modalSheet} onPress={e => e.stopPropagation()}>
          {/* Handle */}
          <View style={styles.modalHandle} />

          {/* Discount badge */}
          <View style={styles.discountBadge}>
            <Text style={styles.discountBadgeText}>{formatDiscount(offer)}</Text>
          </View>

          {/* Code */}
          <Text style={styles.modalCode}>{offer.code}</Text>

          {/* Title */}
          <Text style={styles.modalTitle}>{offer.title}</Text>

          {/* Min order */}
          {offer.min_order_paise > 0 && (
            <View style={styles.modalMeta}>
              <Ionicons name="information-circle-outline" size={14} color={colors.textMuted} />
              <Text style={styles.modalMetaText}>
                Min. order {formatCurrency(offer.min_order_paise)}
              </Text>
            </View>
          )}

          {/* CTA */}
          {isApplied ? (
            <View style={styles.appliedRow}>
              <Ionicons name="checkmark-circle" size={20} color={colors.success} />
              <Text style={styles.appliedText}>Coupon applied to your cart</Text>
            </View>
          ) : (
            <Pressable style={styles.applyOfferBtn} onPress={() => onApply(offer)}>
              <Text style={styles.applyOfferBtnText}>Apply to Cart</Text>
            </Pressable>
          )}

          <Pressable onPress={onClose} style={styles.modalDismiss}>
            <Text style={styles.modalDismissText}>Maybe later</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function RestaurantCard({ restaurant, onPress }: {
  restaurant: TrendingRestaurant;
  onPress: () => void;
}) {
  const meta = [
    restaurant.cuisine_type,
    restaurant.rating != null ? `⭐ ${Number(restaurant.rating).toFixed(1)}` : null,
    restaurant.distance_km != null ? `${Number(restaurant.distance_km).toFixed(1)} km` : null,
    restaurant.predicted_eta_minutes > 0 ? `${restaurant.predicted_eta_minutes} min` : null,
  ].filter(Boolean).join(' · ');

  return (
    <Pressable style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]} onPress={onPress}>
      <View style={styles.cardImagePlaceholder}>
        <Text style={{ fontSize: 28 }}>🍽️</Text>
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardName} numberOfLines={1}>{restaurant.name}</Text>
        <Text style={styles.cardMeta} numberOfLines={1}>{meta}</Text>
        {restaurant.starting_price_paise != null && (
          <Text style={styles.cardPrice}>from {formatCurrency(restaurant.starting_price_paise)}</Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  scroll: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.lg },

  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  greeting: { fontSize: 24, fontWeight: '900', color: colors.text },
  subheading: { ...typography.sm, color: colors.textSub, marginTop: 2 },

  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  errorView: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxxl, gap: spacing.md },
  errorTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  errorSub: { ...typography.sm, color: colors.textSub, textAlign: 'center' },
  retryBtn: { marginTop: spacing.sm, backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, paddingHorizontal: spacing.xxl },
  retryText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  searchInput: {
    flex: 1,
    paddingVertical: spacing.md,
    fontSize: 15,
    color: colors.text,
  },

  activeBanner: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.primary,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  activeBannerLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  activeDot: { width: 10, height: 10, borderRadius: 5 },
  activeBannerTitle: { ...typography.xs, color: colors.textSub, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  activeBannerRestaurant: { ...typography.sm, color: colors.primary, fontWeight: '700', marginTop: 1 },
  activeBannerStatus: { ...typography.base, color: colors.text, fontWeight: '700', marginTop: 2 },
  activeBannerTotal: { ...typography.base, color: colors.primary, fontWeight: '800' },
  activeBannerCta: { ...typography.sm, color: colors.primary, fontWeight: '700', marginTop: 2 },

  section: { gap: spacing.md },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: colors.text },

  offersRow: { flexDirection: 'row', gap: spacing.md, paddingRight: spacing.lg },
  offerChip: {
    backgroundColor: colors.primaryFaded,
    borderRadius: radius.md,
    padding: spacing.md,
    minWidth: 110,
    borderWidth: 1,
    borderColor: colors.primary,
    gap: 4,
  },
  offerChipApplied: { backgroundColor: colors.successFaded, borderColor: colors.success },
  offerCode: { fontSize: 14, fontWeight: '900', color: colors.primary },
  offerTitle: { fontSize: 11, color: colors.textSub, lineHeight: 15 },
  offerAppliedTag: { fontSize: 10, fontWeight: '700', color: colors.success },

  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.xxl,
    paddingBottom: 36,
    gap: spacing.md,
    alignItems: 'center',
  },
  modalHandle: {
    width: 36, height: 4, borderRadius: 2,
    backgroundColor: colors.border, marginBottom: spacing.sm,
  },
  discountBadge: {
    backgroundColor: colors.primaryFaded,
    borderRadius: radius.full,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  discountBadgeText: { fontSize: 22, fontWeight: '900', color: colors.primary },
  modalCode: { fontSize: 28, fontWeight: '900', color: colors.text, letterSpacing: 1 },
  modalTitle: { fontSize: 15, color: colors.textSub, textAlign: 'center', lineHeight: 22 },
  modalMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  modalMetaText: { ...typography.xs, color: colors.textMuted },
  appliedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  appliedText: { color: colors.success, fontWeight: '700', fontSize: 15 },
  applyOfferBtn: {
    backgroundColor: colors.primary, borderRadius: radius.lg,
    paddingVertical: spacing.lg, paddingHorizontal: spacing.xxxl,
    marginTop: spacing.sm, width: '100%', alignItems: 'center',
  },
  applyOfferBtnText: { color: '#fff', fontWeight: '900', fontSize: 16 },
  modalDismiss: { paddingVertical: spacing.sm },
  modalDismissText: { color: colors.textMuted, fontSize: 14 },

  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  cardImagePlaceholder: {
    width: 72,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { flex: 1, padding: spacing.md, gap: 4 },
  cardName: { fontSize: 16, fontWeight: '800', color: colors.text },
  cardMeta: { ...typography.sm, color: colors.textSub },
  cardPrice: { ...typography.sm, color: colors.primary, fontWeight: '700' },

  empty: { alignItems: 'center', paddingVertical: spacing.xxxl, gap: spacing.sm },
  emptyIcon: { fontSize: 48 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  emptySub: { ...typography.sm, color: colors.textSub, textAlign: 'center' },

  reorderRow: { flexDirection: 'row', gap: spacing.md, paddingRight: spacing.lg },
  reorderCard: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    width: 130,
    alignItems: 'center',
    gap: spacing.sm,
  },
  reorderCardIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reorderName: { fontSize: 13, fontWeight: '700', color: colors.text, textAlign: 'center' },
  reorderTotal: { fontSize: 12, color: colors.textSub, fontWeight: '600' },
  reorderBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    width: '100%',
    alignItems: 'center',
  },
  reorderBtnText: { color: '#fff', fontWeight: '700', fontSize: 12 },
});

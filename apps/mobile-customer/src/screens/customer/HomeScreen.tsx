import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  Animated, FlatList, Modal, Pressable, RefreshControl, ScrollView, StyleSheet,
  Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { api, Offer, TrendingRestaurant, OrderSummary } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { isVegModeActive, vegOnlyRestaurantsActive } from '../../utils/vegMode';
import { useCart } from '../../context/CartContext';
import { useFavorites } from '../../context/FavoritesContext';
import { OfferBannerSkeleton, RestaurantCardSkeleton } from '../../components/Skeleton';
import { OfferBanners as SharedOfferBanners, OfferModal as SharedOfferModal } from '../../components/OfferBanners';
import { CartPreviewSheet } from '../../components/CartPreviewSheet';
import { FilterSheet, DishFilters, EMPTY_FILTERS, activeFilterCount, priceBucketToRange } from '../../components/FilterSheet';
import { showToast } from '../../components/Toast';
import { colors, fontWeights, letterSpacing, modeMeta, radius, shadows, spacing, typography } from '../../theme';
import { FadeSlideIn, FoodImage, PressableScale } from '../../components/ui';
import { lightImpact, selectionTap } from '../../utils/haptics';
import { walkMinutes } from '../../utils/geo';
import type { HomeScreenProps } from '../../navigation/types';
import PickupInfoModal from '../../components/PickupInfoModal';
import DineInInfoModal from '../../components/DineInInfoModal';
import QuickDineInInfoModal from '../../components/QuickDineInInfoModal';

const CUISINE_CATEGORIES = [
  { label: 'All',          emoji: '🍽️' },
  { label: 'Biryani',      emoji: '🍚' },
  { label: 'Pizza',        emoji: '🍕' },
  { label: 'Burger',       emoji: '🍔' },
  { label: 'Chinese',      emoji: '🥡' },
  { label: 'South Indian', emoji: '🥘' },
  { label: 'North Indian', emoji: '🍛' },
  { label: 'Rolls',        emoji: '🌯' },
  { label: 'Desserts',     emoji: '🍮' },
  { label: 'Healthy',      emoji: '🥗' },
] as const;

const BANNER_PALETTES = [
  { bg: colors.accentRose, circle: 'rgba(255,255,255,0.14)', emoji: '🍕' },
  { bg: colors.accentEmerald, circle: 'rgba(255,255,255,0.14)', emoji: '🍜' },
  { bg: colors.accentViolet, circle: 'rgba(255,255,255,0.14)', emoji: '🍛' },
  { bg: colors.primaryDark, circle: 'rgba(255,255,255,0.14)', emoji: '🍔' },
  { bg: colors.accentPink, circle: 'rgba(255,255,255,0.14)', emoji: '🎉' },
  { bg: colors.accentBlue, circle: 'rgba(255,255,255,0.14)', emoji: '🍱' },
] as const;

/** Presentation-only: maps a cuisine string to an accent tint for the card emoji tile. */
function cuisineAccent(cuisine?: string | null): string {
  const c = (cuisine ?? '').toLowerCase();
  if (c.includes('pizza') || c.includes('italian')) return colors.accentRose;
  if (c.includes('biryani') || c.includes('north')) return colors.accentViolet;
  if (c.includes('burger') || c.includes('fast')) return colors.primary;
  if (c.includes('chinese') || c.includes('asian')) return colors.accentRed;
  if (c.includes('south')) return colors.accentEmerald;
  if (c.includes('roll') || c.includes('wrap')) return colors.accentPink;
  if (c.includes('dessert') || c.includes('bakery') || c.includes('sweet')) return colors.accentMagenta;
  if (c.includes('healthy') || c.includes('salad')) return colors.accentGreen;
  return colors.primary;
}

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
  const { token, profile } = useAuth();
  const { appliedCoupon, applyCouponCode, totalItems, totalPaise, orderMode, setOrderMode } = useCart();
  const [cartSheetVisible, setCartSheetVisible] = useState(false);
  const [pickupModalVisible, setPickupModalVisible] = useState(false);
  const [dineInModalVisible, setDineInModalVisible] = useState(false);
  const [quickDineInModalVisible, setQuickDineInModalVisible] = useState(false);
  const quickDineInPulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (orderMode === 'quick_dine_in') { quickDineInPulse.setValue(0); return; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(quickDineInPulse, { toValue: 1, duration: 900, useNativeDriver: false }),
        Animated.timing(quickDineInPulse, { toValue: 0, duration: 900, useNativeDriver: false }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [orderMode, quickDineInPulse]);
  const cartScaleAnim = useRef(new Animated.Value(0)).current;
  const prevItemCount = useRef(0);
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
  const [selectedCuisine, setSelectedCuisine] = useState<string | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const { favorites, favoriteIds } = useFavorites();
  const [searchResults, setSearchResults] = useState<TrendingRestaurant[]>([]);
  const [searching, setSearching] = useState(false);
  const [filters, setFilters] = useState<DishFilters>(EMPTY_FILTERS);
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const filterCount = activeFilterCount(filters);
  const [lat, setLat] = useState(28.6139);
  const [lng, setLng] = useState(77.209);
  const [hasLocation, setHasLocation] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Bounce cart button when item count changes
  useEffect(() => {
    if (totalItems === 0) { cartScaleAnim.setValue(0); prevItemCount.current = 0; return; }
    if (totalItems !== prevItemCount.current) {
      prevItemCount.current = totalItems;
      cartScaleAnim.setValue(1);
      Animated.sequence([
        Animated.spring(cartScaleAnim, { toValue: 1.22, tension: 200, friction: 5, useNativeDriver: true }),
        Animated.spring(cartScaleAnim, { toValue: 1, tension: 200, friction: 8, useNativeDriver: true }),
      ]).start();
    }
  }, [totalItems, cartScaleAnim]);

  // When query is non-empty hit the search API (searches dish names + restaurant names)
  // When query is cleared fall back to the trending list
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!query.trim() && filterCount === 0) { setSearchResults([]); return; }
    searchTimer.current = setTimeout(async () => {
      setSearching(true);
      try {
        const items = await api.searchRestaurants({
          q: query || undefined, lat, lng, sort: 'distance',
          ...priceBucketToRange(filters.priceBucket),
          dietary: filters.dietary || undefined,
          size: filters.size || undefined,
          crust: filters.crust || undefined,
          style: filters.style || undefined,
          toppings: filters.toppings.length ? filters.toppings.join(',') : undefined,
        });
        const vegMode = isVegModeActive(profile);
        const pureVeg = vegOnlyRestaurantsActive(profile);
        const seen = new Set<string>();
        const restaurants: TrendingRestaurant[] = [];
        for (const item of items) {
          if (vegMode && item.is_veg === false) continue;      // hide non-veg dishes
          if (pureVeg && !item.is_pure_veg) continue;           // pure-veg restaurants only
          if (!seen.has(item.restaurant_id)) {
            seen.add(item.restaurant_id);
            restaurants.push({
              id: item.restaurant_id,
              name: item.restaurant_name,
              address: item.restaurant_address,
              cuisine_type: item.cuisine_type,
              rating: item.rating,
              distance_km: item.distance_km,
              starting_price_paise: item.price_paise,
              predicted_eta_minutes: 0,
              is_pure_veg: item.is_pure_veg,
            });
          }
        }
        setSearchResults(restaurants);
      } catch { /* silently ignore */ }
      finally { setSearching(false); }
    }, 350);
  }, [query, lat, lng, filters, filterCount]);

  const filtered = useMemo(() => {
    let base = favoritesOnly
      ? favorites
      : (query.trim() || filterCount > 0) ? searchResults : trending;
    // Pure-veg-only Veg Mode hides non-pure-veg restaurants from discovery.
    if (vegOnlyRestaurantsActive(profile)) base = base.filter(r => r.is_pure_veg !== false);
    if (!selectedCuisine) return base;
    return base.filter(r =>
      r.cuisine_type?.toLowerCase().includes(selectedCuisine.toLowerCase()) ?? false
    );
  }, [favoritesOnly, favorites, trending, searchResults, query, selectedCuisine, filterCount, profile]);

  // Microzone summary — only when we have real device coords
  const zone = useMemo(() => {
    if (!hasLocation) return null;
    const distances = trending
      .map(r => (r.distance_km != null ? Number(r.distance_km) : null))
      .filter((d): d is number => d != null && Number.isFinite(d));
    const nearby = distances.filter(d => d <= 2);
    if (nearby.length === 0) return null;
    return { count: nearby.length, closestWalkMin: walkMinutes(Math.min(...nearby)) };
  }, [hasLocation, trending]);

  useEffect(() => {
    void Location.requestForegroundPermissionsAsync().then(p => {
      if (p.status === 'granted') {
        Location.getCurrentPositionAsync({}).then(pos => {
          setLat(pos.coords.latitude);
          setLng(pos.coords.longitude);
          setHasLocation(true);
        }).catch(() => {});
      }
    }).catch(() => {});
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
      if (t.status === 'fulfilled') setTrending(t.value);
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

  // Silently refresh active order whenever the tab comes into focus
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = useCallback(() => {
    lightImpact();
    setRefreshing(true);
    load().finally(() => setRefreshing(false));
  }, [load]);

  function onSearch(q: string) { setQuery(q); }
  function onCuisineSelect(c: string | null) { setSelectedCuisine(c); }

  async function handleReorder(orderId: string) {
    setReordering(orderId);
    try {
      const res = await api.reorder(orderId);
      showToast({ message: 'Order placed!', type: 'success' });
      navigation.getParent()?.navigate('TrackExploreTab', {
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
          <PressableScale style={styles.retryBtn} haptic onPress={() => { setLoading(true); load().finally(() => setLoading(false)); }}>
            <Text style={styles.retryText}>Try Again</Text>
          </PressableScale>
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
          <View style={{ flex: 1 }}>
            <Text style={styles.greeting}>
              {greeting()}{profile?.first_name ? `, ${profile.first_name}` : ''}! 👋
            </Text>
            {profile?.default_address ? (
              <View style={styles.addressRow}>
                <Text style={styles.addressIcon}>📍</Text>
                <Text style={styles.addressText} numberOfLines={1}>{profile.default_address}</Text>
              </View>
            ) : (
              <Text style={styles.subheading}>What are you craving today?</Text>
            )}
            {zone && (
              <View style={styles.zoneChip}>
                <Ionicons name="walk-outline" size={12} color={colors.success} />
                <Text style={styles.zoneChipText}>
                  {zone.count} restaurant{zone.count > 1 ? 's' : ''} near you · closest ~{zone.closestWalkMin} min walk
                </Text>
              </View>
            )}
          </View>

          {/* Premium cart button top-right */}
          {totalItems > 0 ? (
            <Animated.View style={{ transform: [{ scale: cartScaleAnim }] }}>
              <PressableScale
                style={styles.cartPill}
                haptic
                onPress={() => setCartSheetVisible(true)}
              >
                <Ionicons name="bag" size={16} color={colors.onPrimary} />
                <Text style={styles.cartPillCount}>{totalItems}</Text>
                <View style={styles.cartPillDivider} />
                <Text style={styles.cartPillTotal}>₹{Math.round(totalPaise / 100)}</Text>
              </PressableScale>
            </Animated.View>
          ) : (
            <PressableScale style={styles.cartIconEmpty} scaleTo={0.9} onPress={() => setCartSheetVisible(true)}>
              <Ionicons name="bag-outline" size={22} color={colors.textMuted} />
            </PressableScale>
          )}
        </View>

        {/* Order mode selector */}
        <View style={styles.modeRow}>
          <Pressable
            style={[styles.modeCard, orderMode === 'delivery' && styles.modeCardActiveDelivery]}
            onPress={() => setOrderMode('delivery')}
          >
            <View style={[styles.modeIconWrap, orderMode === 'delivery' && styles.modeIconWrapDelivery]}>
              <Ionicons name={modeMeta.delivery.icon} size={20} color={orderMode === 'delivery' ? colors.onPrimary : colors.textMuted} />
            </View>
            <Text style={[styles.modeLabel, orderMode === 'delivery' && styles.modeLabelActive]}>Delivery</Text>
            <Text style={[styles.modeSub, orderMode === 'delivery' && styles.modeSubActive]}>30–45 min</Text>
            {orderMode === 'delivery' && <View style={styles.modeActiveBadge}><Ionicons name="checkmark" size={10} color={colors.onPrimary} /></View>}
          </Pressable>

          <Pressable
            style={[styles.modeCard, orderMode === 'pickup' && styles.modeCardActivePickup]}
            onPress={() => { if (orderMode !== 'pickup') setPickupModalVisible(true); }}
          >
            <View style={[styles.modeIconWrap, orderMode === 'pickup' && styles.modeIconWrapPickup]}>
              <Ionicons name={orderMode === 'pickup' ? modeMeta.pickup.icon : 'bag-handle-outline'} size={20} color={orderMode === 'pickup' ? colors.onPrimary : colors.textMuted} />
            </View>
            <Text style={[styles.modeLabel, orderMode === 'pickup' && styles.modeLabelPickup]}>Pickup</Text>
            <Text style={[styles.modeSub, orderMode === 'pickup' && styles.modeSubPickup]}>No fee</Text>
            {orderMode !== 'pickup' && <View style={styles.modeNewBadge}><Text style={styles.modeNewBadgeText}>NEW</Text></View>}
            {orderMode === 'pickup' && <View style={[styles.modeActiveBadge, { backgroundColor: colors.success }]}><Ionicons name="checkmark" size={10} color={colors.onPrimary} /></View>}
          </Pressable>

          <Pressable
            style={[styles.modeCard, orderMode === 'dine_in' && styles.modeCardActiveDineIn]}
            onPress={() => { if (orderMode !== 'dine_in') setDineInModalVisible(true); }}
          >
            <View style={[styles.modeIconWrap, orderMode === 'dine_in' && styles.modeIconWrapDineIn]}>
              <Ionicons name={modeMeta.dine_in.icon} size={20} color={orderMode === 'dine_in' ? colors.onPrimary : colors.textMuted} />
            </View>
            <Text style={[styles.modeLabel, orderMode === 'dine_in' && styles.modeLabelDineIn]}>Dine-In</Text>
            <Text style={[styles.modeSub, orderMode === 'dine_in' && styles.modeSubDineIn]}>Sit & eat</Text>
            <View style={styles.dineInStarBadge}>
              <Text style={styles.dineInStarText}>★</Text>
            </View>
            {orderMode === 'dine_in' && <View style={[styles.modeActiveBadge, { backgroundColor: modeMeta.dine_in.color, top: spacing.sm + 18, right: spacing.sm }]}><Ionicons name="checkmark" size={10} color={colors.onDark} /></View>}
          </Pressable>
        </View>

        {/* Quick Dine-In strip */}
        <Animated.View style={[
          styles.quickDineInStrip,
          orderMode === 'quick_dine_in' && styles.quickDineInStripActive,
          orderMode !== 'quick_dine_in' && {
            borderColor: quickDineInPulse.interpolate({ inputRange: [0, 1], outputRange: [modeMeta.quick_dine_in.color + '60', modeMeta.quick_dine_in.color] }),
            shadowOpacity: quickDineInPulse.interpolate({ inputRange: [0, 1], outputRange: [0, 0.35] }),
          },
        ]}>
          <Pressable
            style={styles.quickDineInInner}
            onPress={() => {
              if (orderMode !== 'quick_dine_in') {
                setQuickDineInModalVisible(true);
              } else {
                setOrderMode('delivery');
              }
            }}
          >
            <View style={styles.quickDineInLeft}>
              <View style={styles.quickDineInIconWrap}>
                <Ionicons name={modeMeta.quick_dine_in.icon} size={20} color={modeMeta.quick_dine_in.color} />
              </View>
              <View>
                <Text style={styles.quickDineInLabel}>
                  Instant Table
                  {orderMode === 'quick_dine_in' && <Text style={styles.quickDineInActive}> · Active</Text>}
                </Text>
                <Text style={styles.quickDineInSub}>Walk in · order · food comes to your table</Text>
              </View>
            </View>
            {orderMode === 'quick_dine_in'
              ? <Ionicons name="checkmark-circle" size={22} color={modeMeta.quick_dine_in.color} />
              : <Ionicons name="chevron-forward" size={18} color={modeMeta.quick_dine_in.color} />
            }
          </Pressable>
        </Animated.View>

        {/* Offers hero banners — shown right below mode selector */}
        <SharedOfferBanners
          offers={offers}
          loading={loading}
          appliedCoupon={appliedCoupon}
          onPress={setSelectedOffer}
        />

        {/* Search */}
        <View style={styles.searchRow}>
          <Ionicons name="search-outline" size={16} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={onSearch}
            placeholder="Search restaurants or dishes…"
            placeholderTextColor={colors.goldEnd}
          />
          {query.length > 0 && (
            <Pressable onPress={() => onSearch('')} hitSlop={8}>
              <Text style={{ color: colors.textMuted, fontSize: 18 }}>✕</Text>
            </Pressable>
          )}
          <Pressable onPress={() => setFilterSheetVisible(true)} hitSlop={8} style={styles.filterBtn}>
            <Ionicons name="options-outline" size={18} color={filterCount > 0 ? '#fff' : colors.text} />
            {filterCount > 0 && <Text style={styles.filterBadge}>{filterCount}</Text>}
          </Pressable>
        </View>

        {/* Cuisine category pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pillsRow}
        >
          <Pressable
            style={[styles.pill, favoritesOnly && styles.pillActive]}
            onPress={() => { selectionTap(); setFavoritesOnly(v => !v); }}
          >
            <Ionicons
              name={favoritesOnly ? 'heart' : 'heart-outline'}
              size={13}
              color={favoritesOnly ? '#fff' : '#FF3B5C'}
            />
            <Text style={[styles.pillLabel, favoritesOnly && styles.pillLabelActive]}>
              Favourites{favoriteIds.size > 0 ? ` ${favoriteIds.size}` : ''}
            </Text>
          </Pressable>
          {CUISINE_CATEGORIES.map(c => {
            const isAll = c.label === 'All';
            const active = isAll ? !selectedCuisine : selectedCuisine === c.label;
            return (
              <Pressable
                key={c.label}
                style={[styles.pill, active && styles.pillActive]}
                onPress={() => onCuisineSelect(isAll ? null : c.label)}
              >
                <Text style={styles.pillEmoji}>{c.emoji}</Text>
                <Text style={[styles.pillLabel, active && styles.pillLabelActive]}>{c.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Active order banner */}
        {activeOrder && (
          <Pressable
            style={styles.activeBanner}
            onPress={() => navigation.getParent()?.navigate('TrackExploreTab', {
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

        {/* Restaurant list */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            {favoritesOnly
              ? 'Your Favourites'
              : selectedCuisine
                ? selectedCuisine
                : query
                  ? `Results for "${query}"`
                  : 'Trending Near You'}
          </Text>
          {loading || searching
            ? [0, 1, 2, 4].map(i => <RestaurantCardSkeleton key={i} />)
            : filtered.length === 0
              ? (
                <View style={styles.empty}>
                  <Ionicons name={favoritesOnly ? 'heart-outline' : 'restaurant-outline'} size={48} color={colors.textMuted} />
                  <Text style={styles.emptyTitle}>{favoritesOnly ? 'No favourites yet' : 'No restaurants found'}</Text>
                  <Text style={styles.emptySub}>
                    {favoritesOnly
                      ? 'Tap the ♥ on any restaurant to save it here'
                      : 'Try a different search or check back later'}
                  </Text>
                </View>
              )
              : filtered.map(r => <RestaurantCard key={r.id} restaurant={r} showDistance={hasLocation} onPress={() =>
                  navigation.navigate('RestaurantDetail', {
                    restaurantId: r.id, restaurantName: r.name,
                    restaurantRating: r.rating, restaurantDistanceKm: r.distance_km,
                    restaurantEtaMinutes: r.predicted_eta_minutes, restaurantCuisine: r.cuisine_type,
                  })
                } />)
          }
        </View>
      </ScrollView>
      </View>

      {/* Premium cart preview sheet */}
      <CartPreviewSheet
        visible={cartSheetVisible}
        onClose={() => setCartSheetVisible(false)}
        onCheckout={() => navigation.navigate('Checkout')}
      />

      <FilterSheet
        visible={filterSheetVisible}
        initial={filters}
        onApply={setFilters}
        onClose={() => setFilterSheetVisible(false)}
      />

      {/* Pickup info modal — shown on first pickup tap from home */}
      <PickupInfoModal
        visible={pickupModalVisible}
        onConfirm={() => { setOrderMode('pickup'); setPickupModalVisible(false); }}
        onDismiss={() => { setOrderMode('delivery'); setPickupModalVisible(false); }}
      />

      {/* Dine-in info modal — shown on first dine-in tap from home */}
      <DineInInfoModal
        visible={dineInModalVisible}
        onConfirm={() => {
          setOrderMode('dine_in');
          setDineInModalVisible(false);
          navigation.navigate('DineIn');
        }}
        onDismiss={() => { setDineInModalVisible(false); }}
      />

      {/* Quick Dine-In info modal */}
      <QuickDineInInfoModal
        visible={quickDineInModalVisible}
        onConfirm={() => {
          setOrderMode('quick_dine_in');
          setQuickDineInModalVisible(false);
        }}
        onDismiss={() => { setQuickDineInModalVisible(false); }}
      />

      {/* Offer detail modal */}
      <SharedOfferModal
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

function OfferBanners({ offers, loading, appliedCoupon, onPress }: {
  offers: Offer[];
  loading: boolean;
  appliedCoupon: string;
  onPress: (offer: Offer) => void;
}) {
  const { width } = useWindowDimensions();
  const cardWidth = width - spacing.lg * 2;
  const flatRef = useRef<FlatList<Offer>>(null);
  const [current, setCurrent] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (offers.length <= 1) return;
    timerRef.current = setInterval(() => {
      setCurrent(prev => {
        const next = (prev + 1) % offers.length;
        flatRef.current?.scrollToIndex({ index: next, animated: true });
        return next;
      });
    }, 3500);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [offers.length]);

  if (loading) {
    return (
      <View style={styles.section}>
        <OfferBannerSkeleton width={cardWidth} />
      </View>
    );
  }
  if (offers.length === 0) return null;

  return (
    <View style={styles.section}>
      <FlatList
        ref={flatRef}
        data={offers}
        horizontal
        snapToInterval={cardWidth}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        keyExtractor={o => o.id}
        renderItem={({ item, index }) => (
          <OfferBannerCard
            offer={item}
            width={cardWidth}
            palette={BANNER_PALETTES[index % BANNER_PALETTES.length]}
            isApplied={appliedCoupon === item.code}
            onPress={() => onPress(item)}
          />
        )}
        onMomentumScrollEnd={e => {
          const idx = Math.round(e.nativeEvent.contentOffset.x / cardWidth);
          setCurrent(idx);
        }}
      />
      {offers.length > 1 && (
        <View style={styles.bannerDots}>
          {offers.map((_, i) => (
            <View key={i} style={[styles.bannerDot, i === current && styles.bannerDotActive]} />
          ))}
        </View>
      )}
    </View>
  );
}

function OfferBannerCard({ offer, width, palette, isApplied, onPress }: {
  offer: Offer;
  width: number;
  palette: typeof BANNER_PALETTES[number];
  isApplied: boolean;
  onPress: () => void;
}) {
  const discountText = offer.discount_type === 'percentage'
    ? `${offer.discount_value}% OFF`
    : `₹${Math.round(offer.discount_value / 100)} OFF`;

  return (
    <Pressable
      style={({ pressed }) => [styles.bannerCard, { width, backgroundColor: palette.bg, opacity: pressed ? 0.93 : 1 }]}
      onPress={onPress}
    >
      <View style={[styles.bannerCircleLg, { backgroundColor: palette.circle }]} />
      <View style={[styles.bannerCircleSm, { backgroundColor: palette.circle }]} />

      <View style={styles.bannerBody}>
        <Text style={styles.bannerDiscount}>{discountText}</Text>
        <Text style={styles.bannerTitle} numberOfLines={1}>{offer.title}</Text>
        <View style={styles.bannerMeta}>
          <View style={styles.bannerCodePill}>
            <Text style={styles.bannerCodeText}>{offer.code}</Text>
          </View>
          {offer.min_order_paise > 0 && (
            <Text style={styles.bannerMinText}>Min ₹{Math.round(offer.min_order_paise / 100)}</Text>
          )}
        </View>
        {isApplied
          ? <Text style={styles.bannerApplied}>✓ Applied to cart</Text>
          : <Text style={styles.bannerTap}>Tap to apply →</Text>
        }
      </View>

      <Text style={styles.bannerEmoji}>{palette.emoji}</Text>
    </Pressable>
  );
}

function RestaurantCard({ restaurant, onPress, showDistance }: {
  restaurant: TrendingRestaurant;
  onPress: () => void;
  showDistance?: boolean;
}) {
  const { isFavorite, toggleFavorite } = useFavorites();
  const fav = isFavorite(restaurant.id);
  const onHeart = () => {
    lightImpact();
    toggleFavorite(restaurant).catch(() => showToast({ message: "Couldn't update favourites", type: 'error' }));
  };
  const meta = [
    restaurant.cuisine_type,
    restaurant.rating != null ? `⭐ ${Number(restaurant.rating).toFixed(1)}` : null,
    showDistance && restaurant.distance_km != null ? `${Number(restaurant.distance_km).toFixed(1)} km` : null,
    restaurant.predicted_eta_minutes > 0 ? `${restaurant.predicted_eta_minutes} min` : null,
  ].filter(Boolean).join(' · ');

  const distKm = restaurant.distance_km != null ? Number(restaurant.distance_km) : null;
  const showWalk = showDistance && distKm != null && Number.isFinite(distKm) && distKm <= 2;

  return (
    <Pressable style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]} onPress={onPress}>
      <FoodImage uri={restaurant.photo_url} style={styles.cardImagePlaceholder} emoji="🍽️" emojiSize={28} />
      <Pressable
        onPress={onHeart}
        hitSlop={10}
        style={styles.heartBtn}
        accessibilityRole="button"
        accessibilityLabel={fav ? 'Remove from favourites' : 'Add to favourites'}
      >
        <Ionicons name={fav ? 'heart' : 'heart-outline'} size={20} color={fav ? '#FF3B5C' : '#fff'} />
      </Pressable>
      <View style={styles.cardBody}>
        <Text style={styles.cardName} numberOfLines={1}>{restaurant.name}</Text>
        <Text style={styles.cardMeta} numberOfLines={1}>{meta}</Text>
        {restaurant.starting_price_paise != null && (
          <Text style={styles.cardPrice}>from {formatCurrency(restaurant.starting_price_paise)}</Text>
        )}
        {(showWalk || restaurant.supports_dine_in === true) && (
          <View style={styles.cardChipsRow}>
            {showWalk && (
              <View style={styles.walkChip}>
                <Ionicons name="walk-outline" size={10} color={colors.success} />
                <Text style={styles.walkChipText}>{walkMinutes(distKm!)} min walk</Text>
              </View>
            )}
            {restaurant.supports_dine_in === true && (
              <View style={styles.tableRow}>
                <View style={styles.tableDot} />
                <Text style={styles.tableLabel}>Table available</Text>
              </View>
            )}
          </View>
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

  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },

  cartPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    shadowColor: colors.primary, shadowOpacity: 0.5,
    shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 6,
  },
  cartPillCount: { fontSize: 13, fontWeight: '900', color: colors.onPrimary },
  cartPillDivider: { width: 1, height: 12, backgroundColor: 'rgba(0,0,0,0.2)' },
  cartPillTotal: { fontSize: 13, fontWeight: '900', color: colors.onPrimary },
  cartIconEmpty: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  greeting: { fontSize: 24, fontWeight: '900', color: colors.text },
  subheading: { ...typography.sm, color: colors.textSub, marginTop: 2 },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  addressIcon: { fontSize: 12 },
  addressText: { ...typography.sm, color: colors.textSub, flex: 1 },

  // Mode selector
  modeRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  modeCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1.5,
    borderColor: colors.border,
    position: 'relative',
    overflow: 'hidden',
  },
  modeCardActiveDelivery: {
    borderColor: colors.primary,
    backgroundColor: 'rgba(245,158,11,0.08)',
  },
  modeCardActivePickup: {
    borderColor: colors.success,
    backgroundColor: 'rgba(34,197,94,0.08)',
  },
  modeIconWrap: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 2,
  },
  modeIconWrapDelivery: {
    backgroundColor: colors.primary,
  },
  modeIconWrapPickup: {
    backgroundColor: colors.success,
  },
  modeLabel: {
    fontSize: 15, fontWeight: '800', color: colors.textSub,
  },
  modeLabelActive: {
    color: colors.primary,
  },
  modeLabelPickup: {
    color: colors.success,
  },
  modeSub: {
    fontSize: 11, fontWeight: '500', color: colors.textMuted, textAlign: 'center',
  },
  modeSubActive: {
    color: colors.primary,
  },
  modeSubPickup: {
    color: colors.success,
  },
  modeNewBadge: {
    position: 'absolute',
    top: spacing.sm, right: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingHorizontal: 6, paddingVertical: 2,
  },
  modeNewBadgeText: {
    fontSize: 9, fontWeight: '900', color: colors.onPrimary, letterSpacing: 0.8,
  },
  modeActiveBadge: {
    position: 'absolute',
    top: spacing.sm, right: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    width: 18, height: 18,
    alignItems: 'center', justifyContent: 'center',
  },
  dineInStarBadge: {
    position: 'absolute',
    top: spacing.sm, right: spacing.sm,
  },
  dineInStarText: {
    fontSize: 13, color: colors.primary, lineHeight: 16,
  },
  modeCardActiveDineIn: {
    borderColor: modeMeta.dine_in.color,
    backgroundColor: modeMeta.dine_in.faded,
  },
  modeIconWrapDineIn: { backgroundColor: modeMeta.dine_in.color },
  modeLabelDineIn: { color: modeMeta.dine_in.color },
  modeSubDineIn: { color: modeMeta.dine_in.color },

  quickDineInStrip: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1.5, borderColor: modeMeta.quick_dine_in.color + '60',
    shadowColor: modeMeta.quick_dine_in.color,
    shadowOffset: { width: 0, height: 0 },
    shadowRadius: 8, elevation: 4,
  },
  quickDineInInner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: spacing.md,
  },
  quickDineInStripActive: {
    borderColor: colors.primaryDark,
    backgroundColor: 'rgba(217,119,6,0.08)',
  },
  quickDineInLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  quickDineInIconWrap: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: modeMeta.quick_dine_in.faded,
    alignItems: 'center', justifyContent: 'center',
  },
  quickDineInIcon: { fontSize: 20 },
  quickDineInLabel: { fontSize: 14, fontWeight: '800', color: modeMeta.quick_dine_in.color },
  quickDineInActive: { color: colors.primaryDark },
  quickDineInSub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },

  filterBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.md,
  },
  filterBadge: {
    color: colors.primary, fontSize: 12, fontWeight: '700',
  },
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
  retryText: { color: colors.onDark, fontWeight: '700', fontSize: 15 },
  searchInput: {
    flex: 1,
    paddingVertical: spacing.md,
    fontSize: 13,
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

  pillsRow: { flexDirection: 'row', gap: spacing.sm, paddingRight: spacing.lg },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: colors.surface,
    borderRadius: radius.full,
    paddingVertical: 8, paddingHorizontal: spacing.md,
    borderWidth: 1, borderColor: colors.border,
  },
  pillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillEmoji: { fontSize: 15 },
  pillLabel: { fontSize: 13, fontWeight: '600', color: colors.textSub },
  pillLabelActive: { color: colors.onDark, fontWeight: '700' },

  bannerCard: {
    borderRadius: radius.xl,
    height: 172,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: spacing.xxl,
    paddingRight: spacing.xl,
    position: 'relative',
  },
  bannerCircleLg: {
    position: 'absolute', width: 200, height: 200, borderRadius: 100,
    top: -70, right: -50,
  },
  bannerCircleSm: {
    position: 'absolute', width: 120, height: 120, borderRadius: 60,
    bottom: -45, right: 30,
  },
  bannerBody: { flex: 1, gap: 5, zIndex: 1 },
  bannerDiscount: { fontSize: 36, fontWeight: '900', color: colors.onDark, letterSpacing: -1 },
  bannerTitle: { fontSize: 12, color: 'rgba(255,255,255,0.88)', fontWeight: '600', lineHeight: 16 },
  bannerMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  bannerCodePill: {
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderRadius: radius.sm,
    paddingHorizontal: 8, paddingVertical: 3,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)',
  },
  bannerCodeText: { fontSize: 11, fontWeight: '900', color: colors.onDark, letterSpacing: 0.8 },
  bannerMinText: { fontSize: 11, color: 'rgba(255,255,255,0.75)', fontWeight: '500' },
  bannerApplied: { fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.95)', marginTop: 2 },
  bannerTap: { fontSize: 11, fontWeight: '600', color: 'rgba(255,255,255,0.7)', marginTop: 2 },
  bannerEmoji: { fontSize: 58, position: 'absolute', right: spacing.xl, zIndex: 1 },
  bannerDots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5 },
  bannerDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  bannerDotActive: { width: 20, backgroundColor: colors.primary },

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
  applyOfferBtnText: { color: colors.onDark, fontWeight: '900', fontSize: 16 },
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
  heartBtn: {
    position: 'absolute', top: 6, right: 6, zIndex: 2,
    width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  cardName: { fontSize: 16, fontWeight: '800', color: colors.text },
  cardMeta: { ...typography.sm, color: colors.textSub },
  cardPrice: { ...typography.sm, color: colors.primary, fontWeight: '700' },
  cardChipsRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 2, flexWrap: 'wrap' },
  walkChip: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: colors.successFaded,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm, paddingVertical: 2,
  },
  walkChipText: { fontSize: 10, fontWeight: '700', color: colors.success },
  tableRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tableDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: modeMeta.dine_in.color },
  tableLabel: { fontSize: 10, fontWeight: '700', color: modeMeta.dine_in.color },

  zoneChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: colors.successFaded,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm, paddingVertical: 3,
    marginTop: 5,
  },
  zoneChipText: { fontSize: 11, fontWeight: '700', color: colors.success },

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
  reorderBtnText: { color: colors.onDark, fontWeight: '700', fontSize: 12 },
});

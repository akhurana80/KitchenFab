import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import {
  ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, MenuItem } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { isVegModeActive } from '../../utils/vegMode';
import { useCart, OrderMode, OrderTypeAvailability, cartLineUnitPaise } from '../../context/CartContext';
import { CartBar } from '../../components/CartBar';
import { ItemCustomizationSheet } from '../../components/ItemCustomizationSheet';
import PickupInfoModal from '../../components/PickupInfoModal';
import { RestaurantInfoModal } from '../../components/RestaurantInfoModal';
import QuickDineInInfoModal from '../../components/QuickDineInInfoModal';
import FarAwayModal from '../../components/FarAwayModal';
import { MenuItemSkeleton } from '../../components/Skeleton';
import { showToast } from '../../components/Toast';
import { colors, fontWeights, letterSpacing, radius, shadows, spacing, typography } from '../../theme';
import { Badge, Card, EmptyState, FadeSlideIn, FoodImage, PressableScale } from '../../components/ui';
import { selectionTap } from '../../utils/haptics';
import type { RestaurantDetailScreenProps } from '../../navigation/types';

function formatCurrency(paise: number) {
  return `₹${Math.round(paise / 100)}`;
}


type Section = { title: string; data: MenuItem[]; count: number; collapsed: boolean };
type SortMode = 'recommended' | 'price_asc' | 'price_desc';

// Order types that flow through the cart → checkout. Dine-In has its own dedicated
// booking flow (Dine-In tab), so it is not part of this in-restaurant selector.
const CART_ORDER_MODES: { mode: Exclude<OrderMode, 'dine_in'>; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { mode: 'delivery', label: 'Delivery', icon: 'bicycle' },
  { mode: 'pickup', label: 'Pickup', icon: 'walk' },
  { mode: 'quick_dine_in', label: 'Instant Table', icon: 'flash' },
];

export default function RestaurantDetailScreen({ route, navigation }: RestaurantDetailScreenProps) {
  const { restaurantId, restaurantName, editOrderId, initialMode,
    restaurantRating, restaurantDistanceKm, restaurantEtaMinutes, restaurantCuisine } = route.params;
  // These can arrive as strings (Postgres numeric serializes as text), so coerce
  // before any .toFixed and drop non-finite values rather than rendering "NaN".
  const toFiniteNumber = (v: unknown): number | null => {
    if (v == null) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const ratingNum = toFiniteNumber(restaurantRating);
  const distanceKmNum = toFiniteNumber(restaurantDistanceKm);
  const isDineInEdit = !!editOrderId;
  const { token, profile } = useAuth();
  const vegModeActive = isVegModeActive(profile);
  const {
    addItem, removeItem, getQty, items: cartItems, totalPaise,
    orderMode, setOrderMode, setRestaurantSupports, setPackagingPaise, setCharges,
  } = useCart();
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittingFood, setSubmittingFood] = useState(false);
  const [vegFilter, setVegFilter] = useState<'all' | 'veg' | 'non_veg'>('all');
  const [customizeItem, setCustomizeItem] = useState<MenuItem | null>(null);
  const [pickupModalVisible, setPickupModalVisible] = useState(false);
  const [quickDineInModalVisible, setQuickDineInModalVisible] = useState(false);
  const [query, setQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('recommended');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [filterSheet, setFilterSheet] = useState(false);
  const [jumpSheet, setJumpSheet] = useState(false);
  const listRef = useRef<SectionList<MenuItem, Section>>(null);

  function toggleCollapse(title: string) {
    selectionTap();
    setCollapsed(prev => {
      const next = new Set(prev);
      if (next.has(title)) next.delete(title); else next.add(title);
      return next;
    });
  }

  function jumpTo(index: number, title: string) {
    setJumpSheet(false);
    setCollapsed(prev => { const n = new Set(prev); n.delete(title); return n; });
    setTimeout(() => {
      try {
        listRef.current?.scrollToLocation({ sectionIndex: index, itemIndex: 0, animated: true, viewPosition: 0 });
      } catch { /* ignore */ }
    }, 60);
  }

  // Switching to Pickup / Instant Table shows its info popup first (same as Home);
  // the user confirms inside the popup to actually switch. Delivery switches directly.
  function selectMode(mode: OrderMode) {
    selectionTap();
    if (mode === orderMode) return;
    if (mode === 'pickup') { setPickupModalVisible(true); return; }
    if (mode === 'quick_dine_in') { setQuickDineInModalVisible(true); return; }
    setOrderMode(mode);
  }

  useEffect(() => {
    SecureStore.getItemAsync('amber_veg_filter').then(v => {
      if (v === 'veg' || v === 'non_veg') setVegFilter(v);
    }).catch(() => {});
  }, []);

  function toggleVegFilter(next: 'all' | 'veg' | 'non_veg') {
    selectionTap();
    setVegFilter(next);
    SecureStore.setItemAsync('amber_veg_filter', next).catch(() => {});
  }

  const load = useCallback(async () => {
    setError(null);
    try {
      const results = await api.getRestaurantMenu(restaurantId);
      setItems(results);
    } catch (e) {
      setError('Could not load menu. Check your connection.');
    }
  }, [restaurantId, token]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load().finally(() => setRefreshing(false));
  }, [load]);

  const filteredItems = useMemo(() => {
    let list = items;
    // Veg Mode (profile) hides non-veg items everywhere; otherwise honour the
    // per-screen veg filter chip.
    const effectiveVeg = vegModeActive ? 'veg' : vegFilter;
    if (effectiveVeg === 'veg')          list = list.filter(i => i.is_veg === true);
    else if (effectiveVeg === 'non_veg') list = list.filter(i => i.is_veg === false);
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(i =>
        (i.menu_item_name ?? '').toLowerCase().includes(q) ||
        (i.description ?? '').toLowerCase().includes(q));
    }
    return list;
  }, [items, vegFilter, query, vegModeActive]);

  const sections: Section[] = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    for (const item of filteredItems) {
      const cuisine = item.cuisine_type ?? 'Other';
      const existing = map.get(cuisine) ?? [];
      map.set(cuisine, [...existing, item]);
    }
    // Mains first; push sides/beverages/desserts to the bottom.
    const rank = (title: string) => {
      const t = title.toLowerCase();
      if (t.includes('beverage') || t.includes('drink')) return 94;
      if (t.includes('dessert') || t.includes('sweet')) return 92;
      if (t.includes('side') || t.includes('add')) return 90;
      return 10;
    };
    const cmp =
      sortMode === 'price_asc'  ? (a: MenuItem, b: MenuItem) => a.price_paise - b.price_paise :
      sortMode === 'price_desc' ? (a: MenuItem, b: MenuItem) => b.price_paise - a.price_paise : null;
    // While searching, ignore collapse so matches are always visible.
    const searching = query.trim().length > 0;
    return Array.from(map.entries())
      .map(([title, data]) => {
        const ordered = cmp ? [...data].sort(cmp) : data;
        const isCollapsed = !searching && collapsed.has(title);
        return { title, count: data.length, collapsed: isCollapsed, data: isCollapsed ? [] : ordered };
      })
      .sort((a, b) => rank(a.title) - rank(b.title));
  }, [filteredItems, sortMode, collapsed, query]);

  // Pure-veg badge is derived from the menu (no extra data needed).
  const isPureVeg = useMemo(() => items.length > 0 && items.every(i => i.is_veg === true), [items]);

  // Bestsellers rail: ranked by how often each dish has actually been ordered,
  // with rating as a tiebreaker/fallback while order history is still thin.
  const bestsellers = useMemo(() => {
    const candidates = filteredItems.filter(
      i => (i.order_count ?? 0) > 0 || (i.rating != null && Number(i.rating) >= 4.3)
    );
    return [...candidates]
      .sort((a, b) => {
        const byOrders = (b.order_count ?? 0) - (a.order_count ?? 0);
        if (byOrders !== 0) return byOrders;
        return Number(b.rating ?? 0) - Number(a.rating ?? 0);
      })
      .slice(0, 8);
  }, [filteredItems]);

  // Restaurant address rides on every menu row; show it in the header.
  const restaurantAddress = items[0]?.restaurant_address ?? null;

  // Restaurant open/closed (KREW toggle). Closed → block ordering. Only trust an
  // explicit false, so the pre-load empty state doesn't flash a closed banner.
  const isClosed = items.length > 0 && items[0]?.restaurant_is_active === false;

  // Zomato-style restaurant details sheet (tap the name/address header).
  const [infoVisible, setInfoVisible] = useState(false);

  // Distinct menu categories (in menu order) used to cycle the search placeholder
  // — e.g. Search "Tandoor Ke Sholay" … then Search "Paneer Corner" …
  const categories = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const it of items) {
      const c = it.cuisine_type?.trim();
      if (c && !seen.has(c)) { seen.add(c); out.push(c); }
    }
    return out;
  }, [items]);

  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  useEffect(() => {
    // Only animate while the field is empty (placeholder isn't visible otherwise).
    if (categories.length === 0 || query.length > 0) return;
    const id = setInterval(() => setPlaceholderIdx(i => i + 1), 1800);
    return () => clearInterval(id);
  }, [categories.length, query.length]);

  const searchPlaceholder = categories.length > 0
    ? `Search "${categories[placeholderIdx % categories.length]}"`
    : `Search in ${restaurantName ?? 'menu'}`;

  // "Your food will come from far away" — prompt once when the customer starts a
  // cart (delivery) for a restaurant that's more than 5 km away.
  const [farAwayVisible, setFarAwayVisible] = useState(false);
  const farAwayShownRef = useRef(false);
  useEffect(() => {
    if (farAwayShownRef.current) return;
    if (cartItems.length === 0 || orderMode !== 'delivery') return;
    if (distanceKmNum != null && distanceKmNum > 5) {
      farAwayShownRef.current = true;
      setFarAwayVisible(true);
    }
  }, [cartItems.length, orderMode, distanceKmNum]);

  // Which order types this restaurant offers. Flags ride on every menu row;
  // undefined is treated as supported for backward compatibility.
  const availability: OrderTypeAvailability = useMemo(() => {
    const r = items[0];
    return {
      delivery: r?.supports_delivery ?? true,
      pickup: r?.supports_pickup ?? true,
      dine_in: r?.supports_dine_in ?? true,
      quick_dine_in: r?.supports_quick_dine_in ?? true,
    };
  }, [items]);

  const availableCartModes = useMemo(
    () => CART_ORDER_MODES.filter(m => availability[m.mode]),
    [availability]
  );
  const canOrderOnline = availableCartModes.length > 0;

  // On menu load, publish this restaurant's capabilities to the cart (so checkout
  // can gate too) and snap the order mode to a type the restaurant actually offers.
  useEffect(() => {
    if (isDineInEdit || items.length === 0) return;
    setRestaurantSupports(availability);
    setPackagingPaise(items[0]?.packaging_charge_paise ?? 0);
    const it = items[0];
    setCharges(it && it.effective_delivery_fee_paise != null ? {
      gstFoodPercent: it.effective_gst_food_percent ?? 5,
      gstServicesPercent: it.effective_gst_services_percent ?? 18,
      deliveryFeePaise: it.effective_delivery_fee_paise,
      freeDeliveryAbovePaise: it.effective_free_delivery_above_paise ?? null,
      platformFeePaise: it.effective_platform_fee_paise ?? 900,
      platformMinPaise: it.effective_platform_min_paise ?? null,
    } : null);
    if (canOrderOnline && !availableCartModes.some(m => m.mode === orderMode)) {
      setOrderMode(availableCartModes[0].mode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, isDineInEdit]);

  // Table QR deep links land here with initialMode=quick_dine_in — honor it
  // once the menu confirms the restaurant offers that mode.
  useEffect(() => {
    if (!initialMode || isDineInEdit || items.length === 0) return;
    if (availability[initialMode]) setOrderMode(initialMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMode, items.length]);

  function handleAdd(item: MenuItem) {
    // Closed restaurant: block adds outright (backend also rejects the order).
    if (isClosed && !isDineInEdit) {
      showToast({ message: 'This restaurant is currently closed to receive orders', type: 'info' });
      return;
    }
    // During dine-in food selection the table is already booked, so adds are always allowed.
    if (!isDineInEdit && !canOrderOnline) {
      showToast({
        message: availability.dine_in
          ? 'This restaurant is dine-in only — book a table from the Dine-In tab'
          : 'Online ordering is currently unavailable here',
        type: 'info',
      });
      return;
    }
    if ((item.variants?.length ?? 0) > 0 || (item.optionGroups?.length ?? 0) > 0) {
      setCustomizeItem(item);
      return;
    }
    addItem({
      menuItemId: item.menu_item_id,
      name: item.menu_item_name,
      pricePaise: item.price_paise,
      restaurantId: item.restaurant_id,
      restaurantName: item.restaurant_name,
      isVeg: item.is_veg,
      photoUrl: item.photo_url,
    });
  }

  async function confirmFoodForTable() {
    if (!editOrderId || cartItems.length === 0) return;
    setSubmittingFood(true);
    try {
      const orderItems = cartItems.map(c => ({
        name: c.name,
        quantity: c.quantity,
        // select-food has no modifiers field, so fold option deltas into the unit price.
        pricePaise: cartLineUnitPaise(c),
      }));
      await api.selectDineInFood(editOrderId, orderItems);
      showToast({ message: 'Food selection confirmed!', type: 'success' });
      navigation.getParent()?.navigate('TrackExploreTab', {
        screen: 'OrderDetail',
        params: { orderId: editOrderId },
      });
    } catch (e) {
      showToast({ message: e instanceof Error ? e.message : 'Could not confirm food', type: 'error' });
    } finally {
      setSubmittingFood(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.root}>
        <View style={styles.skeletonList}>
          {[0, 1, 2, 3, 4, 5].map(i => <MenuItemSkeleton key={i} />)}
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.root, styles.errorView]}>
        <EmptyState
          icon={<Ionicons name="wifi-outline" size={36} color={colors.textMuted} />}
          title="Menu unavailable"
          subtitle={error}
          cta={{
            label: 'Try Again',
            onPress: () => { setLoading(true); load().finally(() => setLoading(false)); },
          }}
        />
      </View>
    );
  }

  const hasMeta = ratingNum != null || distanceKmNum != null || restaurantEtaMinutes != null || isPureVeg || !!restaurantCuisine;

  return (
    <View style={styles.root}>
      {/* Sticky search + filters (stay pinned while the menu scrolls) */}
      <View style={styles.stickyBar}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={setQuery}
            placeholder={searchPlaceholder}
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow} keyboardShouldPersistTaps="handled">
            <PressableScale
              style={[styles.filterChip, vegFilter === 'all' && styles.filterChipActive]}
              onPress={() => toggleVegFilter('all')}
            >
              <Text style={[styles.filterChipText, vegFilter === 'all' && styles.filterChipTextActive]}>All</Text>
            </PressableScale>
            <PressableScale
              style={[styles.filterChip, vegFilter === 'veg' && styles.filterChipActive]}
              onPress={() => toggleVegFilter('veg')}
            >
              <View style={[styles.vegDot, { borderColor: colors.success, marginRight: 4 }]}>
                <View style={[styles.vegInner, { backgroundColor: colors.success }]} />
              </View>
              <Text style={[styles.filterChipText, vegFilter === 'veg' && styles.filterChipTextActive]}>Veg Only</Text>
            </PressableScale>
            <PressableScale
              style={[styles.filterChip, vegFilter === 'non_veg' && styles.filterChipNonVegActive]}
              onPress={() => toggleVegFilter('non_veg')}
            >
              <View style={[styles.vegDot, { borderColor: colors.error, marginRight: 4 }]}>
                <View style={[styles.vegInner, { backgroundColor: colors.error }]} />
              </View>
              <Text style={[styles.filterChipText, vegFilter === 'non_veg' && styles.filterChipTextNonVegActive]}>Non-Veg</Text>
            </PressableScale>
            <PressableScale
              style={[styles.filterChip, sortMode !== 'recommended' && styles.filterChipActive]}
              onPress={() => { selectionTap(); setFilterSheet(true); }}
            >
              <Ionicons name="swap-vertical" size={13} color={sortMode !== 'recommended' ? colors.primary : colors.textSub} style={{ marginRight: 4 }} />
              <Text style={[styles.filterChipText, sortMode !== 'recommended' && styles.filterChipTextActive]}>
                {sortMode === 'price_asc' ? 'Price ↑' : sortMode === 'price_desc' ? 'Price ↓' : 'Sort'}
              </Text>
            </PressableScale>
        </ScrollView>
      </View>

      {isClosed && (
        <View
          style={styles.closedBanner}
          accessibilityRole="alert"
          accessibilityLabel="This restaurant is currently closed and not accepting orders"
        >
          <Ionicons name="moon" size={16} color={colors.error} />
          <Text style={styles.closedBannerText}>Currently closed — not accepting orders right now</Text>
        </View>
      )}

      <SectionList
        ref={listRef}
        sections={sections}
        keyExtractor={item => item.menu_item_id}
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled
        showsVerticalScrollIndicator={false}
        onScrollToIndexFailed={() => { /* collapsed/virtualized — ignore */ }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        ListHeaderComponent={
          <FadeSlideIn>
            {/* Restaurant name + address on top (Zomato-style) — tap for details */}
            <Pressable
              style={styles.restTitleBlock}
              onPress={() => { if (items.length > 0) { selectionTap(); setInfoVisible(true); } }}
              accessibilityRole="button"
              accessibilityLabel={`${restaurantName}. View restaurant details`}
            >
              <View style={styles.restTitleRow}>
                {restaurantName ? <Text style={styles.restName}>{restaurantName}</Text> : null}
                {items.length > 0 && (
                  <Ionicons name="chevron-forward-circle-outline" size={20} color={colors.textSub} />
                )}
              </View>
              {restaurantAddress ? (
                <View style={styles.restAddressRow}>
                  <Ionicons name="location-outline" size={13} color={colors.textSub} style={{ marginTop: 1 }} />
                  <Text style={styles.restAddressText} numberOfLines={2}>{restaurantAddress}</Text>
                </View>
              ) : null}
            </Pressable>
            {hasMeta && (
              <View style={styles.restHeader}>
                <View style={styles.restMetaRow}>
                  {ratingNum != null && (
                    <View style={styles.ratingPill}>
                      <Ionicons name="star" size={11} color={colors.onPrimary} />
                      <Text style={styles.ratingPillText}>{ratingNum.toFixed(1)}</Text>
                    </View>
                  )}
                  {distanceKmNum != null && <Text style={styles.metaText}>{distanceKmNum.toFixed(1)} km</Text>}
                  {restaurantEtaMinutes != null && <Text style={styles.metaText}>· {restaurantEtaMinutes} mins</Text>}
                  {isPureVeg && (
                    <View style={styles.pureVegBadge}>
                      <View style={[styles.vegDot, { borderColor: colors.success }]}>
                        <View style={[styles.vegInner, { backgroundColor: colors.success }]} />
                      </View>
                      <Text style={styles.pureVegText}>Pure Veg</Text>
                    </View>
                  )}
                </View>
                {restaurantCuisine ? <Text style={styles.cuisineText}>{restaurantCuisine}</Text> : null}
              </View>
            )}
            {!isDineInEdit && canOrderOnline && availableCartModes.length > 1 && (
              <View style={styles.modeSelectorWrap}>
                <Text style={styles.modeSelectorLabel}>Order type</Text>
                <View style={styles.modeSelectorRow}>
                  {availableCartModes.map(m => {
                    const active = orderMode === m.mode;
                    return (
                      <PressableScale
                        key={m.mode}
                        style={[styles.modeOption, active && styles.modeOptionActive]}
                        onPress={() => selectMode(m.mode)}
                      >
                        <Ionicons name={m.icon} size={15} color={active ? colors.onPrimary : colors.textSub} />
                        <Text style={[styles.modeOptionText, active && styles.modeOptionTextActive]}>{m.label}</Text>
                      </PressableScale>
                    );
                  })}
                </View>
              </View>
            )}
            {bestsellers.length >= 3 && query.length === 0 && (
              <View style={styles.bestsellerBlock}>
                <View style={styles.bestsellerHeaderRow}>
                  <Ionicons name="flame" size={15} color={colors.primary} />
                  <Text style={styles.bestsellerHeading}>Recommended</Text>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.bestsellerRail}
                >
                  {bestsellers.map(item => {
                    const qty = getQty(item.menu_item_id);
                    return (
                      <View key={item.menu_item_id} style={styles.bestsellerCard}>
                        <FoodImage uri={item.photo_url} size={124} borderRadius={radius.md} emoji="🍽️" emojiSize={40} />
                        <View style={[styles.vegDot, styles.bestsellerVegDot, { borderColor: item.is_veg === true ? colors.success : item.is_veg === false ? colors.error : colors.textMuted }]}>
                          <View style={[styles.vegInner, { backgroundColor: item.is_veg === true ? colors.success : item.is_veg === false ? colors.error : colors.textMuted }]} />
                        </View>
                        {(item.order_count ?? 0) >= 5 && (
                          <View style={styles.bestsellerTag}>
                            <Text style={styles.bestsellerTagText}>🔥 Bestseller</Text>
                          </View>
                        )}
                        <Text style={styles.bestsellerName} numberOfLines={2}>{item.menu_item_name}</Text>
                        <View style={styles.bestsellerFooter}>
                          <Text style={styles.bestsellerPrice}>{formatCurrency(item.price_paise)}</Text>
                          {item.rating != null && (
                            <Text style={styles.bestsellerRating}>★ {Number(item.rating).toFixed(1)}</Text>
                          )}
                        </View>
                        <PressableScale style={styles.bestsellerAddBtn} scaleTo={0.92} haptic onPress={() => handleAdd(item)}>
                          <Text style={styles.addBtnText}>{qty > 0 ? `ADD · ${qty}` : 'ADD +'}</Text>
                        </PressableScale>
                      </View>
                    );
                  })}
                </ScrollView>
              </View>
            )}
          </FadeSlideIn>
        }
        ListEmptyComponent={
          <EmptyState
            icon={<Ionicons name="fast-food-outline" size={36} color={colors.primary} />}
            title="Menu not available"
            subtitle="Check back soon"
          />
        }
        renderSectionHeader={({ section }) => (
          <Pressable style={styles.sectionHeader} onPress={() => toggleCollapse(section.title)}>
            <Text style={styles.sectionTitle}>{section.title}  ·  {section.count}</Text>
            <Ionicons name={section.collapsed ? 'chevron-down' : 'chevron-up'} size={16} color={colors.primary} />
          </Pressable>
        )}
        renderItem={({ item, index }) => {
          const qty = getQty(item.menu_item_id);
          return (
            <FadeSlideIn delay={Math.min(index, 8) * 60}>
              <Card elevation="sm" style={styles.menuItem}>
                {/* Veg/Non-veg indicator */}
                <View style={[styles.vegDot, { borderColor: item.is_veg === true ? colors.success : item.is_veg === false ? colors.error : colors.textMuted }]}>
                  <View style={[styles.vegInner, { backgroundColor: item.is_veg === true ? colors.success : item.is_veg === false ? colors.error : colors.textMuted }]} />
                </View>

                {/* Consistent plate/cutlery placeholder when the dish has no photo
                    (avoids guessed emojis that don't match the actual dish). */}
                <FoodImage uri={item.photo_url} size={52} borderRadius={radius.md} emoji="🍽️" emojiSize={24} />

                <View style={styles.itemInfo}>
                  <Text
                    style={styles.itemName}
                    accessibilityRole="text"
                    accessibilityLabel={`${item.is_veg === true ? 'Veg' : item.is_veg === false ? 'Non-veg' : ''} ${item.menu_item_name}, ${formatCurrency(item.price_paise)}`}
                  >
                    {item.menu_item_name}
                  </Text>
                  {item.description ? (
                    <Text style={styles.itemDesc} numberOfLines={2}>{item.description}</Text>
                  ) : null}
                  <View style={styles.itemFooter}>
                    <Text style={styles.itemPrice}>{formatCurrency(item.price_paise)}</Text>
                    {item.rating != null && (
                      <Badge
                        label={`★ ${Number(item.rating).toFixed(1)}`}
                        color={colors.star}
                        size="sm"
                        uppercase={false}
                      />
                    )}
                  </View>
                  {/* Allergen tags — only when the restaurant supplied real data. */}
                  {(item.allergens?.length ?? 0) > 0 && (
                    <View
                      style={styles.allergenRow}
                      accessibilityRole="text"
                      accessibilityLabel={`Contains ${item.allergens!.join(', ')}`}
                    >
                      <Ionicons name="alert-circle-outline" size={11} color={colors.textMuted} />
                      {item.allergens!.map(a => (
                        <View key={a} style={styles.allergenTag}>
                          <Text style={styles.allergenTagText}>{a}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                  {((item.variants?.length ?? 0) > 0 || (item.optionGroups?.length ?? 0) > 0) && (
                    <Text style={styles.customisableText}>customisable</Text>
                  )}
                </View>

                {((item.variants?.length ?? 0) > 0 || (item.optionGroups?.length ?? 0) > 0) ? (
                  <PressableScale
                    style={[styles.addBtn, isClosed && !isDineInEdit && styles.addBtnDisabled]}
                    scaleTo={0.92} haptic onPress={() => handleAdd(item)}
                    accessibilityRole="button"
                    accessibilityLabel={isClosed && !isDineInEdit ? `${item.menu_item_name} — restaurant closed` : `Add ${item.menu_item_name}, customisable`}
                  >
                    <Text style={styles.addBtnText}>{qty > 0 ? `ADD · ${qty}` : 'ADD +'}</Text>
                  </PressableScale>
                ) : qty > 0 ? (
                  <View style={styles.qtyCtrl}>
                    <PressableScale style={styles.qtyBtn} scaleTo={0.9} haptic onPress={() => removeItem(item.menu_item_id)}
                      accessibilityRole="button" accessibilityLabel={`Remove one ${item.menu_item_name}`}>
                      <Text style={styles.qtyBtnText}>−</Text>
                    </PressableScale>
                    <Text style={styles.qtyCount} accessibilityLabel={`${qty} in cart`}>{qty}</Text>
                    <PressableScale style={styles.qtyBtn} scaleTo={0.9} haptic onPress={() => handleAdd(item)}
                      accessibilityRole="button" accessibilityLabel={`Add one more ${item.menu_item_name}`}>
                      <Text style={styles.qtyBtnText}>+</Text>
                    </PressableScale>
                  </View>
                ) : (
                  <PressableScale
                    style={[styles.addBtn, isClosed && !isDineInEdit && styles.addBtnDisabled]}
                    scaleTo={0.92} haptic onPress={() => handleAdd(item)}
                    accessibilityRole="button"
                    accessibilityLabel={isClosed && !isDineInEdit ? `${item.menu_item_name} — restaurant closed` : `Add ${item.menu_item_name}`}
                  >
                    <Text style={styles.addBtnText}>ADD</Text>
                  </PressableScale>
                )}
              </Card>
            </FadeSlideIn>
          );
        }}
      />

      {isDineInEdit ? (
        cartItems.length > 0 ? (
          <PressableScale
            style={[styles.dineInBar, submittingFood && { opacity: 0.65 }]}
            scaleTo={0.98}
            haptic
            onPress={confirmFoodForTable}
            disabled={submittingFood}
          >
            {submittingFood ? (
              <ActivityIndicator color={colors.onDark} size="small" />
            ) : (
              <>
                <View>
                  <Text style={styles.dineInBarLabel}>Confirm Food for Table</Text>
                  <Text style={styles.dineInBarSub}>{cartItems.length} items · ₹{Math.round(totalPaise / 100)}</Text>
                </View>
                <Ionicons name="checkmark-circle-outline" size={22} color={colors.onDark} />
              </>
            )}
          </PressableScale>
        ) : (
          <View style={styles.dineInBarEmpty}>
            <Ionicons name="restaurant-outline" size={16} color={colors.textMuted} />
            <Text style={styles.dineInBarEmptyText}>Add items to confirm your food selection</Text>
          </View>
        )
      ) : !loading && !canOrderOnline ? (
        <View style={styles.unavailableBar}>
          <Ionicons
            name={availability.dine_in ? 'restaurant-outline' : 'information-circle-outline'}
            size={16}
            color={colors.textMuted}
          />
          <Text style={styles.unavailableText}>
            {availability.dine_in
              ? 'Dine-in only — book a table from the Dine-In tab'
              : 'Online ordering is currently unavailable here'}
          </Text>
        </View>
      ) : (
        <CartBar onPress={() => navigation.navigate('Checkout')} />
      )}

      <ItemCustomizationSheet
        visible={!!customizeItem}
        item={customizeItem}
        onClose={() => setCustomizeItem(null)}
      />

      <PickupInfoModal
        visible={pickupModalVisible}
        onConfirm={() => { setOrderMode('pickup'); setPickupModalVisible(false); }}
        onDismiss={() => setPickupModalVisible(false)}
      />
      <QuickDineInInfoModal
        visible={quickDineInModalVisible}
        onConfirm={() => { setOrderMode('quick_dine_in'); setQuickDineInModalVisible(false); }}
        onDismiss={() => setQuickDineInModalVisible(false)}
      />
      <FarAwayModal
        visible={farAwayVisible}
        distanceKm={distanceKmNum}
        onDismiss={() => setFarAwayVisible(false)}
      />

      {/* Zomato-style restaurant details (legal name, GST, FSSAI, hours) */}
      <RestaurantInfoModal
        visible={infoVisible}
        onClose={() => setInfoVisible(false)}
        info={items[0] ?? null}
        isClosed={isClosed}
        cuisine={restaurantCuisine}
      />

      {/* Floating category-jump button (long menus) */}
      {sections.length > 1 && (
        <PressableScale style={styles.menuFab} haptic onPress={() => { selectionTap(); setJumpSheet(true); }}>
          <Ionicons name="restaurant" size={15} color={colors.onPrimary} />
          <Text style={styles.menuFabText}>Menu</Text>
        </PressableScale>
      )}

      {/* Sort & filter sheet */}
      <Modal visible={filterSheet} transparent animationType="slide" onRequestClose={() => setFilterSheet(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setFilterSheet(false)} />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Sort & Filter</Text>
          <Text style={styles.sheetLabel}>Sort by</Text>
          {([['recommended', 'Recommended'], ['price_asc', 'Price — low to high'], ['price_desc', 'Price — high to low']] as [SortMode, string][]).map(([key, label]) => (
            <Pressable key={key} style={styles.sheetRow} onPress={() => { selectionTap(); setSortMode(key); }}>
              <Text style={[styles.sheetRowText, sortMode === key && styles.sheetRowTextActive]}>{label}</Text>
              {sortMode === key && <Ionicons name="checkmark" size={18} color={colors.primary} />}
            </Pressable>
          ))}
          <Text style={styles.sheetLabel}>Dietary</Text>
          {([['all', 'All'], ['veg', 'Veg only'], ['non_veg', 'Non-veg only']] as ['all' | 'veg' | 'non_veg', string][]).map(([key, label]) => (
            <Pressable key={key} style={styles.sheetRow} onPress={() => toggleVegFilter(key)}>
              <Text style={[styles.sheetRowText, vegFilter === key && styles.sheetRowTextActive]}>{label}</Text>
              {vegFilter === key && <Ionicons name="checkmark" size={18} color={colors.primary} />}
            </Pressable>
          ))}
          <PressableScale style={styles.sheetApply} onPress={() => setFilterSheet(false)}>
            <Text style={styles.sheetApplyText}>Show {filteredItems.length} item{filteredItems.length === 1 ? '' : 's'}</Text>
          </PressableScale>
        </View>
      </Modal>

      {/* Category jump sheet */}
      <Modal visible={jumpSheet} transparent animationType="slide" onRequestClose={() => setJumpSheet(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setJumpSheet(false)} />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>Jump to category</Text>
          <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
            {sections.map((s, i) => (
              <Pressable key={s.title} style={styles.sheetRow} onPress={() => jumpTo(i, s.title)}>
                <Text style={styles.sheetRowText}>{s.title}</Text>
                <Text style={styles.sheetCount}>{s.count}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  list: { padding: spacing.lg, paddingBottom: 100, gap: spacing.sm },
  skeletonList: { padding: spacing.lg, gap: spacing.sm },

  sectionHeader: {
    backgroundColor: colors.bg,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginHorizontal: -spacing.lg,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: fontWeights.heavy,
    color: colors.primary,
    textTransform: 'uppercase',
    letterSpacing: letterSpacing.widest,
  },

  bestsellerBlock: { marginTop: spacing.md, marginBottom: spacing.xs },
  bestsellerHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, marginBottom: spacing.sm },
  bestsellerHeading: {
    fontSize: 13, fontWeight: fontWeights.heavy, color: colors.text,
    textTransform: 'uppercase', letterSpacing: letterSpacing.wide,
  },
  bestsellerRail: { paddingHorizontal: spacing.md, gap: spacing.sm },
  bestsellerCard: {
    width: 138, backgroundColor: colors.surface, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border, padding: spacing.sm, gap: 6,
  },
  bestsellerVegDot: { position: 'absolute', top: spacing.sm + 4, left: spacing.sm + 4, backgroundColor: colors.surface },
  bestsellerTag: {
    position: 'absolute', top: spacing.sm + 4, right: spacing.sm + 4,
    backgroundColor: colors.primary, borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 2,
  },
  bestsellerTagText: { fontSize: 9, fontWeight: fontWeights.heavy, color: colors.onPrimary },
  bestsellerName: { fontSize: 13, fontWeight: fontWeights.semibold, color: colors.text, minHeight: 34 },
  bestsellerFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bestsellerPrice: { fontSize: 14, fontWeight: fontWeights.heavy, color: colors.primary },
  bestsellerRating: { fontSize: 12, fontWeight: fontWeights.bold, color: colors.star },
  bestsellerAddBtn: {
    borderWidth: 1, borderColor: colors.primary, borderRadius: radius.sm,
    paddingVertical: 6, alignItems: 'center', marginTop: 2,
  },

  menuItem: {
    borderRadius: radius.md,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  vegDot: {
    width: 16,
    height: 16,
    borderRadius: 3,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  vegInner: { width: 8, height: 8, borderRadius: 4 },

  itemInfo: { flex: 1, gap: 4 },
  itemName: { fontSize: 15, fontWeight: fontWeights.bold, color: colors.text, letterSpacing: letterSpacing.snug },
  itemDesc: { ...typography.sm, color: colors.textSub, lineHeight: 18 },
  itemFooter: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: 2 },
  itemPrice: { fontSize: 15, fontWeight: fontWeights.heavy, color: colors.primary },

  qtyCtrl: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  qtyBtn: {
    width: 30,
    height: 30,
    backgroundColor: colors.primaryFaded,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnText: { color: colors.primary, fontSize: 18, fontWeight: fontWeights.heavy },
  qtyCount: { minWidth: 24, textAlign: 'center', fontWeight: fontWeights.heavy, color: colors.text, fontSize: 15 },

  addBtn: {
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: radius.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  addBtnText: { color: colors.primary, fontWeight: fontWeights.heavy, fontSize: 13, letterSpacing: letterSpacing.wide },
  addBtnDisabled: { opacity: 0.4 },

  closedBanner: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    backgroundColor: colors.errorFaded,
    borderBottomWidth: 1, borderBottomColor: colors.border,
    paddingVertical: spacing.sm, paddingHorizontal: spacing.lg,
  },
  closedBannerText: { color: colors.error, fontSize: 13, fontWeight: fontWeights.bold },

  allergenRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  allergenTag: {
    backgroundColor: colors.surface, borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.border, paddingHorizontal: 6, paddingVertical: 1,
  },
  allergenTagText: { fontSize: 10, color: colors.textMuted, fontWeight: fontWeights.semibold, textTransform: 'capitalize' },

  errorView: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },

  dineInBar: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: colors.accentIndigo,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.xl, paddingVertical: spacing.lg,
    paddingBottom: 32,
    ...shadows.glowIndigo,
  },
  dineInBarLabel: { fontSize: 15, fontWeight: fontWeights.black, color: colors.onDark, letterSpacing: letterSpacing.snug },
  dineInBarSub: { ...typography.xs, color: 'rgba(255,255,255,0.75)', marginTop: 2 },
  dineInBarEmpty: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: colors.surface,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    paddingVertical: spacing.md, paddingBottom: 28,
    borderTopWidth: 1, borderTopColor: colors.border,
  },
  dineInBarEmptyText: { ...typography.sm, color: colors.textMuted, fontWeight: fontWeights.semibold },

  modeSelectorWrap: {
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  modeSelectorLabel: {
    fontSize: 11, fontWeight: fontWeights.bold, color: colors.textMuted,
    textTransform: 'uppercase', letterSpacing: letterSpacing.wider,
  },
  modeSelectorRow: {
    flexDirection: 'row', gap: spacing.sm,
  },
  modeOption: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    paddingVertical: spacing.sm, paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1.5, borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  modeOptionActive: {
    borderColor: colors.primary, backgroundColor: colors.primary,
    ...shadows.glowSoft,
  },
  modeOptionText: { fontSize: 12, fontWeight: fontWeights.bold, color: colors.textSub },
  modeOptionTextActive: { color: colors.onPrimary },

  unavailableBar: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: colors.surface,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    paddingVertical: spacing.md, paddingBottom: 28,
    borderTopWidth: 1, borderTopColor: colors.border,
  },
  unavailableText: { ...typography.sm, color: colors.textMuted, fontWeight: fontWeights.semibold },

  stickyBar: {
    backgroundColor: colors.bg,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  filterRow: {
    flexDirection: 'row', gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  searchBox: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border,
    paddingHorizontal: spacing.md, paddingVertical: spacing.xs,
    marginBottom: spacing.sm,
  },
  searchInput: { flex: 1, fontSize: 14, color: colors.text, paddingVertical: 4 },

  restTitleBlock: { marginBottom: spacing.sm, gap: 3 },
  restTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  restName: { fontSize: 20, fontWeight: fontWeights.heavy, color: colors.text, letterSpacing: letterSpacing.snug },
  restAddressRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  restAddressText: { flex: 1, ...typography.sm, color: colors.textSub, lineHeight: 18 },
  restHeader: { marginBottom: spacing.md, gap: 4 },
  restMetaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  ratingPill: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: colors.success, borderRadius: radius.sm,
    paddingHorizontal: 6, paddingVertical: 2,
  },
  ratingPillText: { color: colors.onPrimary, fontSize: 12, fontWeight: fontWeights.heavy },
  metaText: { fontSize: 13, color: colors.textSub, fontWeight: fontWeights.semibold },
  pureVegBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    borderWidth: 1, borderColor: colors.success, borderRadius: radius.sm,
    paddingHorizontal: 6, paddingVertical: 2,
  },
  pureVegText: { fontSize: 11, color: colors.success, fontWeight: fontWeights.heavy },
  cuisineText: { fontSize: 12, color: colors.textMuted },
  customisableText: { fontSize: 11, color: colors.textMuted, fontStyle: 'italic', marginTop: 2 },

  menuFab: {
    position: 'absolute', bottom: 96, right: spacing.lg,
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    ...shadows.glowSoft,
  },
  menuFabText: { color: colors.onPrimary, fontWeight: fontWeights.heavy, fontSize: 13 },

  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg,
    padding: spacing.lg, paddingBottom: 32, gap: 2,
  },
  sheetTitle: { fontSize: 16, fontWeight: fontWeights.black, color: colors.text, marginBottom: spacing.sm },
  sheetLabel: {
    fontSize: 11, fontWeight: fontWeights.bold, color: colors.textMuted,
    textTransform: 'uppercase', letterSpacing: letterSpacing.wider, marginTop: spacing.sm, marginBottom: 2,
  },
  sheetRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  sheetRowText: { fontSize: 14, color: colors.textSub, fontWeight: fontWeights.semibold },
  sheetRowTextActive: { color: colors.primary, fontWeight: fontWeights.heavy },
  sheetCount: { fontSize: 13, color: colors.textMuted, fontWeight: fontWeights.bold },
  sheetApply: {
    marginTop: spacing.md, backgroundColor: colors.primary,
    borderRadius: radius.md, paddingVertical: spacing.md, alignItems: 'center',
  },
  sheetApplyText: { color: colors.onPrimary, fontWeight: fontWeights.heavy, fontSize: 15 },
  filterChip: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: spacing.md, paddingVertical: spacing.xs,
    borderRadius: radius.full,
    borderWidth: 1.5, borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  filterChipActive: {
    borderColor: colors.primary, backgroundColor: colors.primaryFaded,
  },
  filterChipNonVegActive: {
    borderColor: colors.error, backgroundColor: colors.errorFaded,
  },
  filterChipText: { fontSize: 13, fontWeight: fontWeights.bold, color: colors.textSub },
  filterChipTextActive: { color: colors.primary },
  filterChipTextNonVegActive: { color: colors.error },
});

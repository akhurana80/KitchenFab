import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import {
  ActivityIndicator, Pressable, RefreshControl, SectionList, StyleSheet, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, MenuItem } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useCart, OrderMode, OrderTypeAvailability } from '../../context/CartContext';
import { CartBar } from '../../components/CartBar';
import { MenuItemSkeleton } from '../../components/Skeleton';
import { showToast } from '../../components/Toast';
import { colors, radius, spacing, typography } from '../../theme';
import type { RestaurantDetailScreenProps } from '../../navigation/types';

function formatCurrency(paise: number) {
  return `₹${Math.round(paise / 100)}`;
}

type Section = { title: string; data: MenuItem[] };

// Order types that flow through the cart → checkout. Dine-In has its own dedicated
// booking flow (Dine-In tab), so it is not part of this in-restaurant selector.
const CART_ORDER_MODES: { mode: Exclude<OrderMode, 'dine_in'>; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { mode: 'delivery', label: 'Delivery', icon: 'bicycle' },
  { mode: 'pickup', label: 'Pickup', icon: 'walk' },
  { mode: 'quick_dine_in', label: 'Instant Table', icon: 'flash' },
];

export default function RestaurantDetailScreen({ route, navigation }: RestaurantDetailScreenProps) {
  const { restaurantId, editOrderId } = route.params;
  const isDineInEdit = !!editOrderId;
  const { token } = useAuth();
  const {
    addItem, removeItem, getQty, items: cartItems, totalPaise,
    orderMode, setOrderMode, setRestaurantSupports,
  } = useCart();
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittingFood, setSubmittingFood] = useState(false);
  const [vegFilter, setVegFilter] = useState<'all' | 'veg' | 'non_veg'>('all');

  useEffect(() => {
    SecureStore.getItemAsync('amber_veg_filter').then(v => {
      if (v === 'veg' || v === 'non_veg') setVegFilter(v);
    }).catch(() => {});
  }, []);

  function toggleVegFilter(next: 'all' | 'veg' | 'non_veg') {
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
    if (vegFilter === 'veg')     return items.filter(i => i.is_veg === true);
    if (vegFilter === 'non_veg') return items.filter(i => i.is_veg === false);
    return items;
  }, [items, vegFilter]);

  const sections: Section[] = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    for (const item of filteredItems) {
      const cuisine = item.cuisine_type ?? 'Other';
      const existing = map.get(cuisine) ?? [];
      map.set(cuisine, [...existing, item]);
    }
    return Array.from(map.entries()).map(([title, data]) => ({ title, data }));
  }, [filteredItems]);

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
    if (canOrderOnline && !availableCartModes.some(m => m.mode === orderMode)) {
      setOrderMode(availableCartModes[0].mode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, isDineInEdit]);

  function handleAdd(item: MenuItem) {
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
    addItem({
      menuItemId: item.menu_item_id,
      name: item.menu_item_name,
      pricePaise: item.price_paise,
      restaurantId: item.restaurant_id,
      restaurantName: item.restaurant_name,
      isVeg: item.is_veg,
    });
  }

  async function confirmFoodForTable() {
    if (!editOrderId || cartItems.length === 0) return;
    setSubmittingFood(true);
    try {
      const orderItems = cartItems.map(c => ({
        name: c.name,
        quantity: c.quantity,
        pricePaise: c.pricePaise,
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
        <Ionicons name="wifi-outline" size={52} color={colors.textMuted} />
        <Text style={styles.errorTitle}>Menu unavailable</Text>
        <Text style={styles.errorSub}>{error}</Text>
        <Pressable style={styles.retryBtn} onPress={() => { setLoading(true); load().finally(() => setLoading(false)); }}>
          <Text style={styles.retryText}>Try Again</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <SectionList
        sections={sections}
        keyExtractor={item => item.menu_item_id}
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        ListHeaderComponent={
          <View>
            {!isDineInEdit && canOrderOnline && availableCartModes.length > 1 && (
              <View style={styles.modeSelectorWrap}>
                <Text style={styles.modeSelectorLabel}>Order type</Text>
                <View style={styles.modeSelectorRow}>
                  {availableCartModes.map(m => {
                    const active = orderMode === m.mode;
                    return (
                      <Pressable
                        key={m.mode}
                        style={[styles.modeOption, active && styles.modeOptionActive]}
                        onPress={() => setOrderMode(m.mode)}
                      >
                        <Ionicons name={m.icon} size={15} color={active ? '#000' : colors.textSub} />
                        <Text style={[styles.modeOptionText, active && styles.modeOptionTextActive]}>{m.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}
            <View style={styles.filterRow}>
            <Pressable
              style={[styles.filterChip, vegFilter === 'all' && styles.filterChipActive]}
              onPress={() => toggleVegFilter('all')}
            >
              <Text style={[styles.filterChipText, vegFilter === 'all' && styles.filterChipTextActive]}>All</Text>
            </Pressable>
            <Pressable
              style={[styles.filterChip, vegFilter === 'veg' && styles.filterChipActive]}
              onPress={() => toggleVegFilter('veg')}
            >
              <View style={[styles.vegDot, { borderColor: colors.success, marginRight: 4 }]}>
                <View style={[styles.vegInner, { backgroundColor: colors.success }]} />
              </View>
              <Text style={[styles.filterChipText, vegFilter === 'veg' && styles.filterChipTextActive]}>Veg Only</Text>
            </Pressable>
            <Pressable
              style={[styles.filterChip, vegFilter === 'non_veg' && styles.filterChipNonVegActive]}
              onPress={() => toggleVegFilter('non_veg')}
            >
              <View style={[styles.vegDot, { borderColor: colors.error, marginRight: 4 }]}>
                <View style={[styles.vegInner, { backgroundColor: colors.error }]} />
              </View>
              <Text style={[styles.filterChipText, vegFilter === 'non_veg' && styles.filterChipTextNonVegActive]}>Non-Veg</Text>
            </Pressable>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="fast-food-outline" size={48} color={colors.textMuted} />
            <Text style={styles.emptyTitle}>Menu not available</Text>
            <Text style={styles.emptySub}>Check back soon</Text>
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
          </View>
        )}
        renderItem={({ item }) => {
          const qty = getQty(item.menu_item_id);
          return (
            <View style={styles.menuItem}>
              {/* Veg/Non-veg indicator */}
              <View style={[styles.vegDot, { borderColor: item.is_veg === true ? colors.success : item.is_veg === false ? colors.error : colors.textMuted }]}>
                <View style={[styles.vegInner, { backgroundColor: item.is_veg === true ? colors.success : item.is_veg === false ? colors.error : colors.textMuted }]} />
              </View>

              <View style={styles.itemInfo}>
                <Text style={styles.itemName}>{item.menu_item_name}</Text>
                {item.description ? (
                  <Text style={styles.itemDesc} numberOfLines={2}>{item.description}</Text>
                ) : null}
                <View style={styles.itemFooter}>
                  <Text style={styles.itemPrice}>{formatCurrency(item.price_paise)}</Text>
                  {item.rating != null && (
                    <Text style={styles.itemRating}>⭐ {Number(item.rating).toFixed(1)}</Text>
                  )}
                </View>
              </View>

              {qty > 0 ? (
                <View style={styles.qtyCtrl}>
                  <Pressable style={styles.qtyBtn} onPress={() => removeItem(item.menu_item_id)}>
                    <Text style={styles.qtyBtnText}>−</Text>
                  </Pressable>
                  <Text style={styles.qtyCount}>{qty}</Text>
                  <Pressable style={styles.qtyBtn} onPress={() => handleAdd(item)}>
                    <Text style={styles.qtyBtnText}>+</Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable style={styles.addBtn} onPress={() => handleAdd(item)}>
                  <Text style={styles.addBtnText}>ADD</Text>
                </Pressable>
              )}
            </View>
          );
        }}
      />

      {isDineInEdit ? (
        cartItems.length > 0 ? (
          <Pressable
            style={[styles.dineInBar, submittingFood && { opacity: 0.65 }]}
            onPress={confirmFoodForTable}
            disabled={submittingFood}
          >
            {submittingFood ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <>
                <View>
                  <Text style={styles.dineInBarLabel}>Confirm Food for Table</Text>
                  <Text style={styles.dineInBarSub}>{cartItems.length} items · ₹{Math.round(totalPaise / 100)}</Text>
                </View>
                <Ionicons name="checkmark-circle-outline" size={22} color="#fff" />
              </>
            )}
          </Pressable>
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
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.primary },

  menuItem: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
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
  itemName: { fontSize: 15, fontWeight: '700', color: colors.text },
  itemDesc: { ...typography.sm, color: colors.textSub, lineHeight: 18 },
  itemFooter: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: 2 },
  itemPrice: { fontSize: 15, fontWeight: '800', color: colors.primary },
  itemRating: { ...typography.sm, color: colors.textSub },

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
  qtyBtnText: { color: colors.primary, fontSize: 18, fontWeight: '800' },
  qtyCount: { minWidth: 24, textAlign: 'center', fontWeight: '800', color: colors.text, fontSize: 15 },

  addBtn: {
    borderWidth: 1.5,
    borderColor: colors.primary,
    borderRadius: radius.sm,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  addBtnText: { color: colors.primary, fontWeight: '800', fontSize: 13, letterSpacing: 0.5 },

  errorView: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxxl, gap: spacing.md },
  errorTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  errorSub: { ...typography.sm, color: colors.textSub, textAlign: 'center' },
  retryBtn: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, paddingHorizontal: spacing.xxl },
  retryText: { color: '#fff', fontWeight: '700', fontSize: 15 },

  empty: { alignItems: 'center', paddingVertical: spacing.xxxl, gap: spacing.sm },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: colors.text },
  emptySub: { ...typography.sm, color: colors.textSub },

  dineInBar: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: '#6366F1',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.xl, paddingVertical: spacing.lg,
    paddingBottom: 32,
    shadowColor: '#6366F1', shadowOpacity: 0.4, shadowRadius: 12,
    shadowOffset: { width: 0, height: -4 }, elevation: 10,
  },
  dineInBarLabel: { fontSize: 15, fontWeight: '900', color: '#fff' },
  dineInBarSub: { ...typography.xs, color: 'rgba(255,255,255,0.75)', marginTop: 2 },
  dineInBarEmpty: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: colors.surface,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    paddingVertical: spacing.md, paddingBottom: 28,
    borderTopWidth: 1, borderTopColor: colors.border,
  },
  dineInBarEmptyText: { ...typography.sm, color: colors.textMuted, fontWeight: '600' },

  modeSelectorWrap: {
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  modeSelectorLabel: {
    fontSize: 12, fontWeight: '700', color: colors.textSub,
    textTransform: 'uppercase', letterSpacing: 0.5,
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
  },
  modeOptionText: { fontSize: 12, fontWeight: '700', color: colors.textSub },
  modeOptionTextActive: { color: '#000' },

  unavailableBar: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: colors.surface,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    paddingVertical: spacing.md, paddingBottom: 28,
    borderTopWidth: 1, borderTopColor: colors.border,
  },
  unavailableText: { ...typography.sm, color: colors.textMuted, fontWeight: '600' },

  filterRow: {
    flexDirection: 'row', gap: spacing.sm,
    marginBottom: spacing.sm,
  },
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
  filterChipText: { fontSize: 13, fontWeight: '700', color: colors.textSub },
  filterChipTextActive: { color: colors.primary },
  filterChipTextNonVegActive: { color: colors.error },
});

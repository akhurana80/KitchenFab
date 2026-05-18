import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable, RefreshControl, SectionList, StyleSheet, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, MenuItem } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { CartBar } from '../../components/CartBar';
import { MenuItemSkeleton } from '../../components/Skeleton';
import { showToast } from '../../components/Toast';
import { colors, radius, spacing, typography } from '../../theme';
import type { RestaurantDetailScreenProps } from '../../navigation/types';

function formatCurrency(paise: number) {
  return `₹${Math.round(paise / 100)}`;
}

type Section = { title: string; data: MenuItem[] };

export default function RestaurantDetailScreen({ route, navigation }: RestaurantDetailScreenProps) {
  const { restaurantId } = route.params;
  const { token } = useAuth();
  const { addItem, removeItem, getQty } = useCart();
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const results = await api.searchRestaurants({ lat: 28.6139, lng: 77.209 });
      setItems(results.filter(i => i.restaurant_id === restaurantId));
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

  const sections: Section[] = useMemo(() => {
    const map = new Map<string, MenuItem[]>();
    for (const item of items) {
      const cuisine = item.cuisine_type ?? 'Other';
      const existing = map.get(cuisine) ?? [];
      map.set(cuisine, [...existing, item]);
    }
    return Array.from(map.entries()).map(([title, data]) => ({ title, data }));
  }, [items]);

  function handleAdd(item: MenuItem) {
    addItem({
      menuItemId: item.menu_item_id,
      name: item.menu_item_name,
      pricePaise: item.price_paise,
      restaurantId: item.restaurant_id,
      restaurantName: item.restaurant_name,
      isVeg: item.is_veg,
    });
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
              <View style={[styles.vegDot, { borderColor: item.is_veg ? colors.success : colors.error }]}>
                <View style={[styles.vegInner, { backgroundColor: item.is_veg ? colors.success : colors.error }]} />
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

      <CartBar onPress={() => navigation.navigate('Checkout')} />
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
});

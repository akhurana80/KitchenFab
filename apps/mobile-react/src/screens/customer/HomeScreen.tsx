import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Toast } from "../../components/Toast";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { HomeCardSkeleton } from "../../components/Skeleton";
import { RestaurantSearchResult, TrendingRestaurant } from "../../types";
import { formatCurrency, TEAL, useOperation } from "../../utils";
import { colors, radius, roleAccent, alpha, type as t } from "../../theme";
import { Button, Card, EmptyState, FadeSlideIn, PressableScale, SectionLabel } from "../../components/ui";
import { haptics } from "../../utils/haptics";

const ACCENT = roleAccent.customer;
const TEXT2 = colors.sub;

const DEFAULT_LAT = 28.6139;
const DEFAULT_LNG = 77.209;

type MenuItem = { id: string; name: string; description: string | null; price_paise: number; is_veg: boolean | null; is_available: boolean };
type CartMap = Record<string, number>;

export function CustomerHomeScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [trending, setTrending] = useState<TrendingRestaurant[]>([]);
  const [searchResults, setSearchResults] = useState<RestaurantSearchResult[] | null>(null);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cart / checkout state
  const [checkoutRestaurant, setCheckoutRestaurant] = useState<{ id: string; name: string } | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [cart, setCart] = useState<CartMap>({});

  const cartTotal = useMemo(
    () => menuItems.reduce((sum, item) => sum + (cart[item.id] ?? 0) * item.price_paise, 0),
    [menuItems, cart]
  );
  const cartCount = useMemo(() => Object.values(cart).reduce((a, b) => a + b, 0), [cart]);

  const load = useCallback(async () => {
    const result = await run("Loading restaurants", () =>
      api.trendingRestaurants(token, DEFAULT_LAT, DEFAULT_LNG)
    );
    if (result) setTrending(result);
  }, [token, run]);

  useEffect(() => { void load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setSearchResults(null);
    setQuery("");
    await load();
    setRefreshing(false);
  }, [load]);

  async function handleSearch(q: string) {
    if (!q.trim()) { setSearchResults(null); return; }
    setSearching(true);
    try {
      const results = await api.searchRestaurants(token, { q: q.trim(), lat: DEFAULT_LAT, lng: DEFAULT_LNG, sort: "distance" });
      setSearchResults(results ?? []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }

  function handleQueryChange(text: string) {
    setQuery(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => handleSearch(text), 400);
  }

  async function openCheckout(restaurantId: string, restaurantName: string) {
    setCheckoutRestaurant({ id: restaurantId, name: restaurantName });
    setCart({});
    setMenuLoading(true);
    try {
      const items = await api.getRestaurantMenu(token, restaurantId);
      setMenuItems(items?.filter(i => i.is_available) ?? []);
    } catch {
      setMenuItems([]);
    } finally {
      setMenuLoading(false);
    }
  }

  function addToCart(id: string) {
    setCart(prev => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
  }

  function removeFromCart(id: string) {
    setCart(prev => {
      const next = (prev[id] ?? 0) - 1;
      if (next <= 0) {
        const { [id]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [id]: next };
    });
  }

  async function placeOrder() {
    if (cartCount === 0) {
      Alert.alert("Empty cart", "Add at least one item before placing an order.");
      return;
    }
    const items = menuItems
      .filter(item => (cart[item.id] ?? 0) > 0)
      .map(item => ({ name: item.name, quantity: cart[item.id]!, pricePaise: item.price_paise }));

    const result = await run("Placing order", () =>
      api.createOrder(token, checkoutRestaurant!.id, DEFAULT_LAT, DEFAULT_LNG, items)
    );
    if (result) {
      haptics.success();
      setCheckoutRestaurant(null);
      const eta = result.estimatedDeliveryAt
        ? new Date(result.estimatedDeliveryAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        : null;
      Toast.show({
        type: "success",
        text1: `Order placed — ${formatCurrency(result.totalPaise)}`,
        text2: eta ? `Estimated delivery by ${eta}` : `Order #${result.id.slice(-8).toUpperCase()}`,
        position: "bottom",
        visibilityTime: 4000,
      });
    }
  }

  function renderTrending({ item, index }: { item: TrendingRestaurant; index: number }) {
    return (
      <FadeSlideIn index={index}>
        <PressableScale haptic="light" scaleTo={0.98} onPress={() => openCheckout(item.id, item.name)}>
          <Card style={styles.card}>
            <View style={styles.cardRow}>
              <Text style={styles.cardTitle} numberOfLines={1}>{item.name}</Text>
              {item.rating && <Text style={styles.rating}>★ {Number(item.rating).toFixed(1)}</Text>}
            </View>
            <Text style={styles.cardMeta} numberOfLines={1}>{item.address}</Text>
            <View style={styles.cardRow}>
              {item.cuisine_type && <Text style={styles.chip}>{item.cuisine_type}</Text>}
              {item.distance_km && <Text style={styles.distance}>{Number(item.distance_km).toFixed(1)} km</Text>}
              <Text style={styles.eta}>{item.predicted_eta_minutes} min</Text>
              {item.starting_price_paise && <Text style={styles.price}>from {formatCurrency(item.starting_price_paise)}</Text>}
            </View>
          </Card>
        </PressableScale>
      </FadeSlideIn>
    );
  }

  function renderSearchResult({ item, index }: { item: RestaurantSearchResult; index: number }) {
    return (
      <FadeSlideIn index={index}>
        <PressableScale haptic="light" scaleTo={0.98} onPress={() => openCheckout(item.restaurant_id, item.restaurant_name)}>
          <Card style={styles.card}>
            <View style={styles.cardRow}>
              <Text style={styles.cardTitle} numberOfLines={1}>{item.restaurant_name}</Text>
              {item.rating && <Text style={styles.rating}>★ {Number(item.rating).toFixed(1)}</Text>}
            </View>
            <Text style={styles.cardMeta} numberOfLines={1}>{item.restaurant_address}</Text>
            <View style={styles.cardRow}>
              <Text style={styles.menuItem} numberOfLines={1}>{item.menu_item_name}</Text>
              <Text style={styles.price}>{formatCurrency(item.price_paise)}</Text>
              {item.is_veg !== null && (
                <View style={[styles.vegDot, { backgroundColor: item.is_veg ? colors.success : colors.danger }]} />
              )}
            </View>
          </Card>
        </PressableScale>
      </FadeSlideIn>
    );
  }

  const showSearch = searchResults !== null;

  return (
    <>
      <FlatList
        style={styles.container}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={ACCENT} />}
        ListHeaderComponent={
          <>
            <View style={styles.searchRow}>
              <TextInput
                style={styles.searchInput}
                value={query}
                onChangeText={handleQueryChange}
                placeholder="Search restaurants or dishes…"
                placeholderTextColor={colors.muted}
                returnKeyType="search"
              />
              {searching
                ? <ActivityIndicator color={ACCENT} size="small" style={styles.searchIcon} />
                : query.length > 0
                  ? <Pressable style={styles.searchIcon} onPress={() => {
                      haptics.light();
                      setQuery(""); setSearchResults(null);
                      if (debounceRef.current) clearTimeout(debounceRef.current);
                    }}>
                      <Text style={styles.clearText}>✕</Text>
                    </Pressable>
                  : null
              }
            </View>
            {searching && <ActivityIndicator color={ACCENT} style={{ marginVertical: 8 }} />}
            <SectionLabel line style={styles.sectionLabel}>
              {showSearch ? `Results (${searchResults!.length})` : "Trending Near You"}
            </SectionLabel>
          </>
        }
        data={(showSearch ? searchResults! : trending) as (TrendingRestaurant | RestaurantSearchResult)[]}
        keyExtractor={(item, i) => ("id" in item ? item.id : item.restaurant_id) + i}
        renderItem={showSearch
          ? ({ item, index }) => renderSearchResult({ item: item as RestaurantSearchResult, index })
          : ({ item, index }) => renderTrending({ item: item as TrendingRestaurant, index })
        }
        ListEmptyComponent={
          loading && !refreshing && !showSearch ? (
            <View>
              {Array.from({ length: 5 }).map((_, i) => <HomeCardSkeleton key={i} />)}
            </View>
          ) : !loading ? (
            <EmptyState
              emoji="🍽️"
              title="No restaurants found"
              subtitle={showSearch ? "Try a different search term." : "Pull down to refresh."}
              tint={ACCENT}
            />
          ) : null
        }
      />

      {/* Checkout modal */}
      <Modal
        visible={checkoutRestaurant !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setCheckoutRestaurant(null)}
      >
        <SafeAreaView style={styles.modalContainer}>
          {/* Header */}
          <View style={styles.modalHeader}>
            <PressableScale haptic="light" scaleTo={0.9} onPress={() => setCheckoutRestaurant(null)} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>✕</Text>
            </PressableScale>
            <Text style={styles.modalTitle} numberOfLines={1}>{checkoutRestaurant?.name}</Text>
          </View>

          {menuLoading ? (
            <View style={styles.modalCentered}>
              <ActivityIndicator color={ACCENT} size="large" />
              <Text style={styles.modalLoadingText}>Loading menu…</Text>
            </View>
          ) : menuItems.length === 0 ? (
            <View style={styles.modalCentered}>
              <EmptyState
                emoji="📋"
                title="No items available"
                subtitle="This restaurant has no menu items yet."
                tint={ACCENT}
              />
            </View>
          ) : (
            <>
              <ScrollView style={styles.menuList} contentContainerStyle={{ paddingBottom: 120 }}>
                {menuItems.map((item, i) => {
                  const qty = cart[item.id] ?? 0;
                  return (
                    <FadeSlideIn key={item.id} index={i} stagger={40}>
                      <View style={styles.menuCard}>
                        <View style={styles.menuInfo}>
                          <View style={styles.menuNameRow}>
                            {item.is_veg !== null && (
                              <View style={[styles.vegSquare, { borderColor: item.is_veg ? colors.success : colors.danger }]}>
                                <View style={[styles.vegDot, { backgroundColor: item.is_veg ? colors.success : colors.danger }]} />
                              </View>
                            )}
                            <Text style={styles.menuName}>{item.name}</Text>
                          </View>
                          {item.description ? (
                            <Text style={styles.menuDesc} numberOfLines={2}>{item.description}</Text>
                          ) : null}
                          <Text style={styles.menuPrice}>{formatCurrency(item.price_paise)}</Text>
                        </View>
                        <View style={styles.qtyControl}>
                          {qty === 0 ? (
                            <PressableScale haptic="light" scaleTo={0.92} style={styles.addBtn} onPress={() => addToCart(item.id)}>
                              <Text style={styles.addBtnText}>ADD</Text>
                            </PressableScale>
                          ) : (
                            <>
                              <PressableScale haptic="light" scaleTo={0.88} style={styles.qtyBtn} onPress={() => removeFromCart(item.id)}>
                                <Text style={styles.qtyBtnText}>−</Text>
                              </PressableScale>
                              <Text style={styles.qtyNum}>{qty}</Text>
                              <PressableScale haptic="light" scaleTo={0.88} style={styles.qtyBtn} onPress={() => addToCart(item.id)}>
                                <Text style={styles.qtyBtnText}>+</Text>
                              </PressableScale>
                            </>
                          )}
                        </View>
                      </View>
                    </FadeSlideIn>
                  );
                })}
              </ScrollView>

              {/* Sticky cart bar */}
              <View style={styles.cartBar}>
                <View>
                  <Text style={styles.cartCount}>{cartCount} item{cartCount !== 1 ? "s" : ""}</Text>
                  <Text style={styles.cartTotal}>{formatCurrency(cartTotal)}</Text>
                </View>
                <Button
                  title="Place Order →"
                  accent={ACCENT}
                  haptic="medium"
                  loading={loading}
                  disabled={cartCount === 0}
                  onPress={placeOrder}
                />
              </View>
            </>
          )}
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingBottom: 40 },
  searchRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.borderLight,
    marginBottom: 12, paddingHorizontal: 12,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 14, paddingVertical: 12 },
  searchIcon: { paddingLeft: 8 },
  clearText: { color: TEXT2, fontSize: 16 },
  sectionLabel: { marginBottom: 10 },
  card: { padding: 14, marginBottom: 10 },
  cardRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4, flexWrap: "wrap" },
  cardTitle: { flex: 1, ...t.heading, fontSize: 15 },
  cardMeta: { color: TEXT2, fontSize: 12, marginBottom: 6 },
  rating: { color: colors.warning, fontSize: 12, fontWeight: "600" },
  chip: {
    backgroundColor: alpha(colors.info, "1A"), color: colors.info, fontSize: 11,
    paddingHorizontal: 7, paddingVertical: 3, borderRadius: radius.xs, overflow: "hidden",
  },
  distance: { color: TEXT2, fontSize: 11 },
  eta: { color: TEAL, fontSize: 11, fontWeight: "600" },
  price: { color: ACCENT, fontSize: 12, fontWeight: "600" },
  menuItem: { color: colors.text, fontSize: 12, flex: 1 },
  vegDot: { width: 8, height: 8, borderRadius: 4 },
  // Modal
  modalContainer: { flex: 1, backgroundColor: colors.bg },
  modalHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderLight },
  closeBtn: { padding: 4, marginRight: 12 },
  closeBtnText: { color: TEXT2, fontSize: 18 },
  modalTitle: { ...t.heading, fontSize: 18, flex: 1 },
  modalCentered: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  modalLoadingText: { color: TEXT2, marginTop: 12, fontSize: 14 },
  menuList: { flex: 1 },
  menuCard: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  menuInfo: { flex: 1, marginRight: 12 },
  menuNameRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  menuName: { color: colors.text, fontSize: 14, fontWeight: "600", flex: 1 },
  menuDesc: { color: TEXT2, fontSize: 12, marginBottom: 4 },
  menuPrice: { color: ACCENT, fontSize: 13, fontWeight: "700" },
  vegSquare: { width: 14, height: 14, borderWidth: 1.5, borderRadius: 2, alignItems: "center", justifyContent: "center" },
  qtyControl: { alignItems: "center" },
  addBtn: { borderWidth: 1.5, borderColor: ACCENT, backgroundColor: alpha(ACCENT, "12"), borderRadius: radius.xs, paddingHorizontal: 14, paddingVertical: 6 },
  addBtnText: { color: ACCENT, fontWeight: "700", fontSize: 12, letterSpacing: 0.5 },
  qtyBtn: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.borderLight, borderRadius: radius.xs, width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  qtyBtnText: { color: colors.text, fontSize: 18, lineHeight: 22 },
  qtyNum: { color: colors.text, fontSize: 15, fontWeight: "700", marginVertical: 4, minWidth: 24, textAlign: "center", fontVariant: ["tabular-nums"] },
  // Cart bar
  cartBar: {
    position: "absolute", bottom: 0, left: 0, right: 0,
    backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.borderLight,
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 20, paddingVertical: 14, paddingBottom: 28,
  },
  cartCount: { color: TEXT2, fontSize: 12 },
  cartTotal: { color: colors.text, fontSize: 16, fontWeight: "800", letterSpacing: -0.3, fontVariant: ["tabular-nums"] },
});

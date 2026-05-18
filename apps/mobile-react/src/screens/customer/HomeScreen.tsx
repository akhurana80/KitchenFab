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

  function renderTrending({ item }: { item: TrendingRestaurant }) {
    return (
      <Pressable style={styles.card} onPress={() => openCheckout(item.id, item.name)}>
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
      </Pressable>
    );
  }

  function renderSearchResult({ item }: { item: RestaurantSearchResult }) {
    return (
      <Pressable style={styles.card} onPress={() => openCheckout(item.restaurant_id, item.restaurant_name)}>
        <View style={styles.cardRow}>
          <Text style={styles.cardTitle} numberOfLines={1}>{item.restaurant_name}</Text>
          {item.rating && <Text style={styles.rating}>★ {Number(item.rating).toFixed(1)}</Text>}
        </View>
        <Text style={styles.cardMeta} numberOfLines={1}>{item.restaurant_address}</Text>
        <View style={styles.cardRow}>
          <Text style={styles.menuItem} numberOfLines={1}>{item.menu_item_name}</Text>
          <Text style={styles.price}>{formatCurrency(item.price_paise)}</Text>
          {item.is_veg !== null && (
            <View style={[styles.vegDot, { backgroundColor: item.is_veg ? "#22c55e" : "#ef4444" }]} />
          )}
        </View>
      </Pressable>
    );
  }

  const showSearch = searchResults !== null;

  return (
    <>
      <FlatList
        style={styles.container}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#E23744" />}
        ListHeaderComponent={
          <>
            <View style={styles.searchRow}>
              <TextInput
                style={styles.searchInput}
                value={query}
                onChangeText={handleQueryChange}
                placeholder="Search restaurants or dishes…"
                placeholderTextColor="#555"
                returnKeyType="search"
              />
              {searching
                ? <ActivityIndicator color="#E23744" size="small" style={styles.searchIcon} />
                : query.length > 0
                  ? <Pressable style={styles.searchIcon} onPress={() => {
                      setQuery(""); setSearchResults(null);
                      if (debounceRef.current) clearTimeout(debounceRef.current);
                    }}>
                      <Text style={styles.clearText}>✕</Text>
                    </Pressable>
                  : null
              }
            </View>
            {searching && <ActivityIndicator color="#E23744" style={{ marginVertical: 8 }} />}
            <Text style={styles.sectionLabel}>
              {showSearch ? `Results (${searchResults!.length})` : "Trending Near You"}
            </Text>
          </>
        }
        data={(showSearch ? searchResults! : trending) as (TrendingRestaurant | RestaurantSearchResult)[]}
        keyExtractor={(item, i) => ("id" in item ? item.id : item.restaurant_id) + i}
        renderItem={showSearch
          ? ({ item }) => renderSearchResult({ item: item as RestaurantSearchResult })
          : ({ item }) => renderTrending({ item: item as TrendingRestaurant })
        }
        ListEmptyComponent={
          loading && !refreshing && !showSearch ? (
            <View>
              {Array.from({ length: 5 }).map((_, i) => <HomeCardSkeleton key={i} />)}
            </View>
          ) : !loading ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyIcon}>🍽️</Text>
              <Text style={styles.emptyTitle}>No restaurants found</Text>
              <Text style={styles.emptySub}>
                {showSearch ? "Try a different search term." : "Pull down to refresh."}
              </Text>
            </View>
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
            <Pressable onPress={() => setCheckoutRestaurant(null)} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>✕</Text>
            </Pressable>
            <Text style={styles.modalTitle} numberOfLines={1}>{checkoutRestaurant?.name}</Text>
          </View>

          {menuLoading ? (
            <View style={styles.modalCentered}>
              <ActivityIndicator color="#E23744" size="large" />
              <Text style={styles.modalLoadingText}>Loading menu…</Text>
            </View>
          ) : menuItems.length === 0 ? (
            <View style={styles.modalCentered}>
              <Text style={styles.emptyIcon}>📋</Text>
              <Text style={styles.emptyTitle}>No items available</Text>
              <Text style={styles.emptySub}>This restaurant has no menu items yet.</Text>
            </View>
          ) : (
            <>
              <ScrollView style={styles.menuList} contentContainerStyle={{ paddingBottom: 120 }}>
                {menuItems.map(item => {
                  const qty = cart[item.id] ?? 0;
                  return (
                    <View key={item.id} style={styles.menuCard}>
                      <View style={styles.menuInfo}>
                        <View style={styles.menuNameRow}>
                          {item.is_veg !== null && (
                            <View style={[styles.vegSquare, { borderColor: item.is_veg ? "#22c55e" : "#ef4444" }]}>
                              <View style={[styles.vegDot, { backgroundColor: item.is_veg ? "#22c55e" : "#ef4444" }]} />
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
                          <Pressable style={styles.addBtn} onPress={() => addToCart(item.id)}>
                            <Text style={styles.addBtnText}>ADD</Text>
                          </Pressable>
                        ) : (
                          <>
                            <Pressable style={styles.qtyBtn} onPress={() => removeFromCart(item.id)}>
                              <Text style={styles.qtyBtnText}>−</Text>
                            </Pressable>
                            <Text style={styles.qtyNum}>{qty}</Text>
                            <Pressable style={styles.qtyBtn} onPress={() => addToCart(item.id)}>
                              <Text style={styles.qtyBtnText}>+</Text>
                            </Pressable>
                          </>
                        )}
                      </View>
                    </View>
                  );
                })}
              </ScrollView>

              {/* Sticky cart bar */}
              <View style={styles.cartBar}>
                <View>
                  <Text style={styles.cartCount}>{cartCount} item{cartCount !== 1 ? "s" : ""}</Text>
                  <Text style={styles.cartTotal}>{formatCurrency(cartTotal)}</Text>
                </View>
                <Pressable
                  style={[styles.placeOrderBtn, cartCount === 0 && styles.placeOrderBtnDisabled]}
                  onPress={placeOrder}
                  disabled={loading}
                >
                  {loading
                    ? <ActivityIndicator color="#fff" size="small" />
                    : <Text style={styles.placeOrderText}>Place Order →</Text>
                  }
                </Pressable>
              </View>
            </>
          )}
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f" },
  content: { padding: 16, paddingBottom: 40 },
  searchRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#1a1a1a", borderRadius: 10, borderWidth: 1, borderColor: "#2a2a2a",
    marginBottom: 12, paddingHorizontal: 12,
  },
  searchInput: { flex: 1, color: "#fff", fontSize: 14, paddingVertical: 12 },
  searchIcon: { paddingLeft: 8 },
  clearText: { color: "#888", fontSize: 16 },
  sectionLabel: { color: "#888", fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1, marginBottom: 10 },
  card: { backgroundColor: "#1a1a1a", borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: "#2a2a2a" },
  cardRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4, flexWrap: "wrap" },
  cardTitle: { flex: 1, color: "#fff", fontSize: 15, fontWeight: "700" },
  cardMeta: { color: "#888", fontSize: 12, marginBottom: 6 },
  rating: { color: "#f59e0b", fontSize: 12, fontWeight: "600" },
  chip: { backgroundColor: "#1e3a5f", color: "#93c5fd", fontSize: 11, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6 },
  distance: { color: "#888", fontSize: 11 },
  eta: { color: TEAL, fontSize: 11, fontWeight: "600" },
  price: { color: "#E23744", fontSize: 12, fontWeight: "600" },
  menuItem: { color: "#ccc", fontSize: 12, flex: 1 },
  vegDot: { width: 8, height: 8, borderRadius: 4 },
  // Empty state
  emptyBox: { alignItems: "center", paddingVertical: 48 },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyTitle: { color: "#fff", fontSize: 16, fontWeight: "700", marginBottom: 6 },
  emptySub: { color: "#666", fontSize: 13, textAlign: "center" },
  // Modal
  modalContainer: { flex: 1, backgroundColor: "#0f0f0f" },
  modalHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#1e1e1e" },
  closeBtn: { padding: 4, marginRight: 12 },
  closeBtnText: { color: "#888", fontSize: 18 },
  modalTitle: { color: "#fff", fontSize: 18, fontWeight: "700", flex: 1 },
  modalCentered: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  modalLoadingText: { color: "#888", marginTop: 12, fontSize: 14 },
  menuList: { flex: 1 },
  menuCard: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: "#1a1a1a",
  },
  menuInfo: { flex: 1, marginRight: 12 },
  menuNameRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  menuName: { color: "#fff", fontSize: 14, fontWeight: "600", flex: 1 },
  menuDesc: { color: "#888", fontSize: 12, marginBottom: 4 },
  menuPrice: { color: "#E23744", fontSize: 13, fontWeight: "700" },
  vegSquare: { width: 14, height: 14, borderWidth: 1.5, borderRadius: 2, alignItems: "center", justifyContent: "center" },
  qtyControl: { alignItems: "center" },
  addBtn: { borderWidth: 1.5, borderColor: "#E23744", borderRadius: 6, paddingHorizontal: 14, paddingVertical: 6 },
  addBtnText: { color: "#E23744", fontWeight: "700", fontSize: 12 },
  qtyBtn: { backgroundColor: "#1a1a1a", borderRadius: 6, width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  qtyBtnText: { color: "#fff", fontSize: 18, lineHeight: 22 },
  qtyNum: { color: "#fff", fontSize: 15, fontWeight: "700", marginVertical: 4, minWidth: 24, textAlign: "center" },
  // Cart bar
  cartBar: {
    position: "absolute", bottom: 0, left: 0, right: 0,
    backgroundColor: "#1a1a1a", borderTopWidth: 1, borderTopColor: "#2a2a2a",
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 20, paddingVertical: 14, paddingBottom: 28,
  },
  cartCount: { color: "#888", fontSize: 12 },
  cartTotal: { color: "#fff", fontSize: 16, fontWeight: "700" },
  placeOrderBtn: { backgroundColor: "#E23744", borderRadius: 10, paddingHorizontal: 20, paddingVertical: 12 },
  placeOrderBtnDisabled: { backgroundColor: "#5a1e24" },
  placeOrderText: { color: "#fff", fontWeight: "700", fontSize: 14 },
});

import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { RestaurantSearchResult, TrendingRestaurant } from "../../types";
import { formatCurrency, TEAL, useOperation } from "../../utils";

const DEFAULT_LAT = 28.6139;
const DEFAULT_LNG = 77.209;

export function CustomerHomeScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [trending, setTrending] = useState<TrendingRestaurant[]>([]);
  const [searchResults, setSearchResults] = useState<RestaurantSearchResult[] | null>(null);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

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

  async function handleSearch() {
    if (!query.trim()) { setSearchResults(null); return; }
    setSearching(true);
    try {
      const results = await api.searchRestaurants(token, {
        q: query.trim(),
        lat: DEFAULT_LAT,
        lng: DEFAULT_LNG,
        sort: "distance",
      });
      setSearchResults(results ?? []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }

  async function handleOrder(restaurantId: string, restaurantName: string) {
    Alert.alert("Place order?", `Order from ${restaurantName}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Order",
        onPress: async () => {
          await run("Placing order", async () => {
            const order = await api.createOrder(token, restaurantId, DEFAULT_LAT, DEFAULT_LNG);
            if (order) {
              Alert.alert("Order placed!", `Order ID: ${order.id.slice(-8).toUpperCase()}`);
            }
          });
        },
      },
    ]);
  }

  function renderTrending({ item }: { item: TrendingRestaurant }) {
    return (
      <Pressable style={styles.card} onPress={() => handleOrder(item.id, item.name)}>
        <View style={styles.cardRow}>
          <Text style={styles.cardTitle} numberOfLines={1}>{item.name}</Text>
          {item.rating && <Text style={styles.rating}>★ {Number(item.rating).toFixed(1)}</Text>}
        </View>
        <Text style={styles.cardMeta} numberOfLines={1}>{item.address}</Text>
        <View style={styles.cardRow}>
          {item.cuisine_type && <Text style={styles.chip}>{item.cuisine_type}</Text>}
          {item.distance_km && <Text style={styles.distance}>{Number(item.distance_km).toFixed(1)} km</Text>}
          <Text style={styles.eta}>{item.predicted_eta_minutes} min</Text>
          {item.starting_price_paise && (
            <Text style={styles.price}>from {formatCurrency(item.starting_price_paise)}</Text>
          )}
        </View>
      </Pressable>
    );
  }

  function renderSearchResult({ item }: { item: RestaurantSearchResult }) {
    return (
      <Pressable style={styles.card} onPress={() => handleOrder(item.restaurant_id, item.restaurant_name)}>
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
              onChangeText={setQuery}
              placeholder="Search restaurants or dishes…"
              placeholderTextColor="#555"
              returnKeyType="search"
              onSubmitEditing={handleSearch}
            />
            {searching
              ? <ActivityIndicator color="#E23744" size="small" style={styles.searchIcon} />
              : query.length > 0
                ? <Pressable style={styles.searchIcon} onPress={() => { setQuery(""); setSearchResults(null); }}>
                    <Text style={styles.clearText}>✕</Text>
                  </Pressable>
                : null
            }
          </View>
          {loading && !refreshing && <ActivityIndicator color="#E23744" style={{ marginVertical: 8 }} />}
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
        !loading ? <Text style={styles.empty}>No restaurants found.</Text> : null
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f" },
  content: { padding: 16, paddingBottom: 40 },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1a1a1a",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#2a2a2a",
    marginBottom: 12,
    paddingHorizontal: 12,
  },
  searchInput: { flex: 1, color: "#fff", fontSize: 14, paddingVertical: 12 },
  searchIcon: { paddingLeft: 8 },
  clearText: { color: "#888", fontSize: 16 },
  sectionLabel: { color: "#888", fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1, marginBottom: 10 },
  card: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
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
  empty: { color: "#555", fontSize: 14, textAlign: "center", marginVertical: 24 },
});

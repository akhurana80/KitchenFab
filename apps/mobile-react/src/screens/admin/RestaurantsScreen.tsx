import React, { useCallback, useEffect, useRef, useState } from "react";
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
import { Toast } from "../../components/Toast";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { RestaurantCardSkeleton } from "../../components/Skeleton";
import { titleCase, useOperation } from "../../utils";

type Restaurant = {
  id: string;
  name: string;
  address: string;
  approval_status: string;
  rejection_reason: string | null;
  is_active: boolean;
};

const PAGE_SIZE = 50;

function approvalColor(status: string): string {
  switch (status) {
    case "approved": return "#22c55e";
    case "rejected": return "#ef4444";
    default: return "#f59e0b";
  }
}

export function AdminRestaurantsScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (p: number, search: string, append = false) => {
    const result = await run("Loading restaurants", () => api.adminRestaurants(token, { page: p, limit: PAGE_SIZE, search: search || undefined }));
    if (result) {
      setRestaurants(prev => append ? [...prev, ...result.items] : result.items);
      setPage(result.page);
      setTotalPages(result.totalPages);
      setTotal(result.total);
    }
  }, [token, run]);

  useEffect(() => { void load(1, ""); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setQuery("");
    await load(1, "");
    setRefreshing(false);
  }, [load]);

  const onQueryChange = useCallback((text: string) => {
    setQuery(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void load(1, text.trim());
    }, 350);
  }, [load]);

  const loadMore = useCallback(async () => {
    if (page >= totalPages || loadingMore) return;
    setLoadingMore(true);
    await load(page + 1, query.trim(), true);
    setLoadingMore(false);
  }, [page, totalPages, loadingMore, load, query]);

  function handleApproval(restaurant: Restaurant) {
    if (!restaurant.is_active) {
      Alert.alert(restaurant.name, "This restaurant is currently offboarded.", [{ text: "OK" }]);
      return;
    }

    Alert.alert(
      restaurant.name,
      `Current status: ${titleCase(restaurant.approval_status)}`,
      [
        { text: "Approve",     onPress: () => setApprovalStatus(restaurant, "approved") },
        { text: "Set Pending", onPress: () => setApprovalStatus(restaurant, "pending") },
        { text: "Reject",      style: "destructive", onPress: () => setApprovalStatus(restaurant, "rejected") },
        { text: "Offboard",    style: "destructive", onPress: () => confirmOffboard(restaurant) },
        { text: "Cancel",      style: "cancel" },
      ],
    );
  }

  async function setApprovalStatus(restaurant: Restaurant, status: "approved" | "rejected" | "pending") {
    if (status === "rejected") {
      Alert.prompt(
        "Rejection reason",
        "Enter a reason (optional)",
        async (reason) => {
          await run("Updating approval", async () => {
            await api.updateRestaurantApproval(token, restaurant.id, status, reason || undefined);
            Toast.show({ type: "success", text1: "Restaurant rejected", text2: restaurant.name, position: "bottom" });
            await load(1, query.trim());
          });
        },
        "plain-text",
      );
      return;
    }
    await run("Updating approval", async () => {
      await api.updateRestaurantApproval(token, restaurant.id, status);
      const label = status === "approved" ? "Approved" : "Set to pending";
      Toast.show({ type: "success", text1: label, text2: restaurant.name, position: "bottom" });
      await load(1, query.trim());
    });
  }

  function confirmOffboard(restaurant: Restaurant) {
    Alert.alert(
      "Offboard restaurant?",
      `This will deactivate "${restaurant.name}". This action can be undone by re-approving.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Offboard",
          style: "destructive",
          onPress: async () => {
            await run("Offboarding", async () => {
              await api.offboardRestaurant(token, restaurant.id);
              Toast.show({ type: "success", text1: "Offboarded", text2: restaurant.name, position: "bottom" });
              await load(1, query.trim());
            });
          },
        },
      ],
    );
  }

  function renderItem({ item }: { item: Restaurant }) {
    return (
      <Pressable style={styles.card} onPress={() => handleApproval(item)}>
        <View style={styles.cardHeader}>
          <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
          {!item.is_active && (
            <View style={[styles.badge, { backgroundColor: "#374151" }]}>
              <Text style={styles.badgeText}>Offboarded</Text>
            </View>
          )}
        </View>
        <Text style={styles.address} numberOfLines={1}>{item.address}</Text>
        <View style={styles.cardFooter}>
          <View style={[styles.badge, { backgroundColor: approvalColor(item.approval_status) + "22", borderColor: approvalColor(item.approval_status) }]}>
            <Text style={[styles.badgeText, { color: approvalColor(item.approval_status) }]}>
              {titleCase(item.approval_status)}
            </Text>
          </View>
          {item.rejection_reason && (
            <Text style={styles.rejectionReason} numberOfLines={1}>"{item.rejection_reason}"</Text>
          )}
        </View>
      </Pressable>
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#E23744" />}
      ListHeaderComponent={
        <>
          <Text style={styles.heading}>Restaurants</Text>
          <View style={styles.searchRow}>
            <TextInput
              style={styles.searchInput}
              placeholder="Search by name, address or status…"
              placeholderTextColor="#666"
              value={query}
              onChangeText={onQueryChange}
              returnKeyType="search"
              autoCapitalize="none"
            />
            {query.length > 0 && (
              <Pressable style={styles.clearBtn} onPress={() => onQueryChange("")}>
                <Text style={styles.clearBtnText}>✕</Text>
              </Pressable>
            )}
          </View>
          {loading && !refreshing && <ActivityIndicator color="#E23744" style={{ marginBottom: 8 }} />}
          <Text style={styles.resultCount}>{total} restaurant{total !== 1 ? "s" : ""}</Text>
        </>
      }
      data={restaurants}
      keyExtractor={item => item.id}
      renderItem={renderItem}
      ListEmptyComponent={
        loading && !refreshing ? (
          <View>
            {Array.from({ length: 6 }).map((_, i) => <RestaurantCardSkeleton key={i} />)}
          </View>
        ) : (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyIcon}>🏪</Text>
            <Text style={styles.emptyTitle}>No restaurants found</Text>
            <Text style={styles.emptySub}>
              {query.trim() ? "Try a different search." : "No restaurants in the system yet."}
            </Text>
          </View>
        )
      }
      ListFooterComponent={
        page < totalPages ? (
          <Pressable style={styles.moreBtn} onPress={loadMore} disabled={loadingMore}>
            {loadingMore
              ? <ActivityIndicator color="#E23744" />
              : <Text style={styles.moreBtnText}>Load more ({total - restaurants.length} remaining)</Text>
            }
          </Pressable>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f" },
  content: { paddingTop: 56, paddingHorizontal: 16, paddingBottom: 32 },
  heading: { color: "#fff", fontSize: 22, fontWeight: "700", marginBottom: 16 },
  searchRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  searchInput: {
    flex: 1,
    backgroundColor: "#1a1a1a",
    color: "#fff",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    borderWidth: 1,
    borderColor: "#333",
  },
  clearBtn: { paddingHorizontal: 10, justifyContent: "center" },
  clearBtnText: { color: "#888", fontSize: 16 },
  resultCount: { color: "#888", fontSize: 12, marginBottom: 8 },
  card: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 },
  name: { color: "#fff", fontSize: 15, fontWeight: "700", flex: 1, marginRight: 8 },
  address: { color: "#888", fontSize: 13, marginBottom: 8 },
  cardFooter: { flexDirection: "row", alignItems: "center", gap: 8 },
  badge: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: "transparent",
  },
  badgeText: { fontSize: 11, fontWeight: "600", color: "#fff" },
  rejectionReason: { color: "#888", fontSize: 12, fontStyle: "italic", flex: 1 },
  emptyBox: { alignItems: "center", paddingVertical: 48 },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyTitle: { color: "#aaa", fontSize: 16, fontWeight: "600", marginBottom: 6 },
  emptySub: { color: "#555", fontSize: 13, textAlign: "center" },
  moreBtn: { alignItems: "center", paddingVertical: 16 },
  moreBtnText: { color: "#E23744", fontSize: 14 },
});

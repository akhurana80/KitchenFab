import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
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
import { AdminRestaurantDetailScreen } from "./RestaurantDetailScreen";

type Restaurant = {
  id: string;
  name: string;
  address: string;
  approval_status: string;
  rejection_reason: string | null;
  is_active: boolean;
};

const APPROVAL_FILTERS = ["all", "pending", "approved", "rejected"] as const;
type ApprovalFilter = (typeof APPROVAL_FILTERS)[number];

const APPROVAL_COLOR: Record<string, string> = {
  approved: "#34C759",
  pending:  "#FF9F0A",
  rejected: "#FF3B30",
};

const PAGE_SIZE = 50;

function approvalColor(status: string): string {
  return APPROVAL_COLOR[status] ?? "#8E8E93";
}

export function AdminRestaurantsScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [approvalFilter, setApprovalFilter] = useState<ApprovalFilter>("all");
  const [rejectTarget, setRejectTarget] = useState<Restaurant | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [refreshing, setRefreshing]   = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage]         = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal]       = useState(0);
  const [selectedRestaurant, setSelectedRestaurant] = useState<Restaurant | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (p: number, search: string, append = false) => {
    const result = await run("Loading restaurants", () =>
      api.adminRestaurants(token, { page: p, limit: PAGE_SIZE, search: search || undefined })
    );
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
    setSearchQuery("");
    setApprovalFilter("all");
    await load(1, "");
    setRefreshing(false);
  }, [load]);

  const onSearchChange = useCallback((text: string) => {
    setSearchQuery(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => { void load(1, text.trim()); }, 350);
  }, [load]);

  const loadMore = useCallback(async () => {
    if (page >= totalPages || loadingMore) return;
    setLoadingMore(true);
    await load(page + 1, searchQuery.trim(), true);
    setLoadingMore(false);
  }, [page, totalPages, loadingMore, load, searchQuery]);

  const displayed = useMemo(() =>
    approvalFilter === "all"
      ? restaurants
      : restaurants.filter(r => r.approval_status === approvalFilter),
    [restaurants, approvalFilter]
  );

  const approvalCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of restaurants) counts[r.approval_status] = (counts[r.approval_status] ?? 0) + 1;
    return counts;
  }, [restaurants]);

  const pendingCount = approvalCounts["pending"] ?? 0;

  function handleAction(restaurant: Restaurant) {
    Alert.alert(
      restaurant.name,
      `Status: ${titleCase(restaurant.approval_status)}`,
      [
        { text: "⚙️ Manage",      onPress: () => setSelectedRestaurant(restaurant) },
        { text: "✓ Approve",      onPress: () => setApprovalStatus(restaurant, "approved") },
        { text: "⟳ Set Pending",  onPress: () => setApprovalStatus(restaurant, "pending") },
        { text: "✕ Reject",       style: "destructive", onPress: () => promptReject(restaurant) },
        { text: "Offboard",       style: "destructive", onPress: () => confirmOffboard(restaurant) },
        { text: "Cancel",         style: "cancel" },
      ]
    );
  }

  async function setApprovalStatus(restaurant: Restaurant, status: "approved" | "rejected" | "pending", reason?: string) {
    await run("Updating approval", async () => {
      await api.updateRestaurantApproval(token, restaurant.id, status, reason);
      const label = status === "approved" ? "Approved" : status === "rejected" ? "Rejected" : "Set to pending";
      Toast.show({ type: "success", text1: label, text2: restaurant.name, position: "bottom" });
      await load(1, searchQuery.trim());
    });
  }

  function promptReject(restaurant: Restaurant) {
    if (Platform.OS === "ios") {
      Alert.prompt(
        "Rejection reason",
        "Enter a reason (optional)",
        (reason) => setApprovalStatus(restaurant, "rejected", reason || undefined),
        "plain-text",
      );
    } else {
      setRejectReason("");
      setRejectTarget(restaurant);
    }
  }

  async function confirmReject() {
    if (!rejectTarget) return;
    const r = rejectTarget;
    setRejectTarget(null);
    await setApprovalStatus(r, "rejected", rejectReason.trim() || undefined);
  }

  function confirmOffboard(restaurant: Restaurant) {
    Alert.alert(
      "Offboard restaurant?",
      `Deactivate "${restaurant.name}". Can be restored by re-approving.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Offboard",
          style: "destructive",
          onPress: async () => {
            await run("Offboarding", async () => {
              await api.offboardRestaurant(token, restaurant.id);
              Toast.show({ type: "success", text1: "Offboarded", text2: restaurant.name, position: "bottom" });
              await load(1, searchQuery.trim());
            });
          },
        },
      ]
    );
  }

  function renderItem({ item }: { item: Restaurant }) {
    const color    = item.is_active ? approvalColor(item.approval_status) : "#3A3A3C";
    const isPending = item.approval_status === "pending";

    return (
      <Pressable style={styles.card} onPress={() => handleAction(item)}>
        <View style={[styles.cardAccent, { backgroundColor: color }]} />
        <View style={styles.cardBody}>
          <View style={styles.cardTopRow}>
            <View style={styles.nameLine}>
              {/* Active status dot */}
              <View style={[styles.activeDot, { backgroundColor: item.is_active ? "#34C759" : "#3A3A3C" }]} />
              <Text style={styles.restaurantName} numberOfLines={1}>{item.name}</Text>
            </View>
            <View style={styles.badgeGroup}>
              {!item.is_active && (
                <View style={styles.offboardedBadge}>
                  <Text style={styles.offboardedText}>Offboarded</Text>
                </View>
              )}
              <View style={[styles.approvalBadge, { backgroundColor: color + "1A", borderColor: color + "50" }]}>
                <Text style={[styles.approvalBadgeText, { color }]}>{titleCase(item.approval_status)}</Text>
              </View>
            </View>
          </View>

          <Text style={styles.address} numberOfLines={1}>{item.address || "No address set"}</Text>

          {item.rejection_reason && (
            <View style={styles.rejectionBox}>
              <Text style={styles.rejectionText} numberOfLines={2}>"{item.rejection_reason}"</Text>
            </View>
          )}

          {isPending && item.is_active && (
            <View style={styles.inlineActions}>
              <Pressable
                style={[styles.inlineBtn, styles.approveInlineBtn]}
                onPress={() => setApprovalStatus(item, "approved")}
              >
                <Text style={[styles.inlineBtnText, { color: "#34C759" }]}>✓ Approve</Text>
              </Pressable>
              <Pressable
                style={[styles.inlineBtn, styles.rejectInlineBtn]}
                onPress={() => promptReject(item)}
              >
                <Text style={[styles.inlineBtnText, { color: "#FF3B30" }]}>✕ Reject</Text>
              </Pressable>
            </View>
          )}
        </View>
      </Pressable>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {/* Android reject-reason modal */}
      <Modal visible={!!rejectTarget} transparent animationType="fade" onRequestClose={() => setRejectTarget(null)}>
        <KeyboardAvoidingView style={styles.modalOverlay} behavior="height">
          <View style={styles.rejectModal}>
            <Text style={styles.rejectModalTitle}>Rejection Reason</Text>
            <Text style={styles.rejectModalSub}>{rejectTarget?.name}</Text>
            <TextInput
              style={styles.rejectInput}
              value={rejectReason}
              onChangeText={setRejectReason}
              placeholder="Enter reason (optional)"
              placeholderTextColor="#555"
              autoFocus
              multiline
              maxLength={300}
            />
            <View style={styles.rejectModalActions}>
              <Pressable style={styles.rejectCancelBtn} onPress={() => setRejectTarget(null)}>
                <Text style={styles.rejectCancelText}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.rejectConfirmBtn} onPress={confirmReject}>
                <Text style={styles.rejectConfirmText}>Reject</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Restaurant detail modal */}
      <Modal visible={!!selectedRestaurant} transparent animationType="slide" onRequestClose={() => setSelectedRestaurant(null)}>
        <View style={{ flex: 1, backgroundColor: "#0A0A0A" }}>
          {selectedRestaurant && (
            <AdminRestaurantDetailScreen
              restaurantId={selectedRestaurant.id}
              onClose={() => setSelectedRestaurant(null)}
            />
          )}
        </View>
      </Modal>

      <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FF3B30" />}
      ListHeaderComponent={
        <>
          {/* Pending review banner */}
          {pendingCount > 0 && (
            <View style={styles.pendingBanner}>
              <Text style={styles.pendingBannerIcon}>⏳</Text>
              <Text style={styles.pendingBannerText}>
                {pendingCount} restaurant{pendingCount > 1 ? "s" : ""} awaiting approval
              </Text>
              <View style={styles.pendingPulseDot} />
            </View>
          )}

          {/* Search */}
          <View style={styles.searchBox}>
            <Text style={styles.searchMagnifier}>⌕</Text>
            <TextInput
              style={styles.searchInput}
              placeholder="Search by name or address…"
              placeholderTextColor="#3A3A3C"
              value={searchQuery}
              onChangeText={onSearchChange}
              returnKeyType="search"
              autoCapitalize="none"
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => onSearchChange("")}>
                <Text style={styles.clearText}>✕</Text>
              </Pressable>
            )}
          </View>

          {/* Approval filter strip */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterStrip} contentContainerStyle={{ paddingRight: 16 }}>
            {APPROVAL_FILTERS.map(f => {
              const active = approvalFilter === f;
              const color  = f === "all" ? "#FF3B30" : approvalColor(f);
              const count  = f === "all" ? restaurants.length : (approvalCounts[f] ?? 0);
              return (
                <Pressable
                  key={f}
                  style={[styles.chip, active && { backgroundColor: color + "1A", borderColor: color }]}
                  onPress={() => setApprovalFilter(f)}
                >
                  <Text style={[styles.chipText, active && { color }]}>
                    {f === "all" ? "All" : titleCase(f)}
                  </Text>
                  {count > 0 && (
                    <View style={[styles.chipCount, active && { backgroundColor: color }]}>
                      <Text style={[styles.chipCountText, active && { color: "#fff" }]}>{count}</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Stats */}
          <View style={styles.statsBar}>
            {loading && !refreshing
              ? <ActivityIndicator size="small" color="#FF3B30" />
              : <Text style={styles.statsText}>
                  {total} total · {approvalCounts["approved"] ?? 0} approved
                  {pendingCount > 0 ? ` · ${pendingCount} pending` : ""}
                </Text>
            }
          </View>
        </>
      }
      data={displayed}
      keyExtractor={item => item.id}
      renderItem={renderItem}
      ListEmptyComponent={
        loading && !refreshing ? (
          <View>{Array.from({ length: 5 }).map((_, i) => <RestaurantCardSkeleton key={i} />)}</View>
        ) : (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyIcon}>🏪</Text>
            <Text style={styles.emptyTitle}>No restaurants found</Text>
            <Text style={styles.emptySub}>
              {searchQuery.trim()
                ? "Try a different search."
                : approvalFilter !== "all"
                  ? `No ${approvalFilter} restaurants.`
                  : "No restaurants in the system yet."}
            </Text>
          </View>
        )
      }
      ListFooterComponent={
        page < totalPages ? (
          <Pressable style={styles.loadMoreBtn} onPress={loadMore} disabled={loadingMore}>
            {loadingMore
              ? <ActivityIndicator color="#FF3B30" />
              : <Text style={styles.loadMoreText}>Load more · {total - restaurants.length} remaining</Text>
            }
          </Pressable>
        ) : restaurants.length > 0 ? (
          <Text style={styles.endLine}>— {restaurants.length} of {total} loaded —</Text>
        ) : null
      }
    />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0A0A0A" },
  content:   { paddingTop: 16, paddingHorizontal: 16, paddingBottom: 48 },

  pendingBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FF9F0A12",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#FF9F0A40",
    padding: 12,
    marginBottom: 12,
    gap: 8,
  },
  pendingBannerIcon: { fontSize: 16 },
  pendingBannerText: { flex: 1, color: "#FF9F0A", fontSize: 13, fontWeight: "600" },
  pendingPulseDot:   { width: 8, height: 8, borderRadius: 4, backgroundColor: "#FF9F0A" },

  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#141414",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#1E1E1E",
    paddingHorizontal: 12,
    marginBottom: 12,
    gap: 8,
  },
  searchMagnifier: { fontSize: 16, color: "#3A3A3C" },
  searchInput:     { flex: 1, color: "#fff", fontSize: 14, paddingVertical: 13 },
  clearText:       { color: "#3A3A3C", fontSize: 16, paddingLeft: 4 },

  filterStrip: { marginBottom: 10 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginRight: 8,
    borderWidth: 1,
    borderColor: "#1E1E1E",
    backgroundColor: "#141414",
    gap: 5,
  },
  chipText:  { color: "#3A3A3C", fontSize: 12, fontWeight: "600" },
  chipCount: {
    backgroundColor: "#2C2C2E",
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  chipCountText: { color: "#8E8E93", fontSize: 10, fontWeight: "700" },

  statsBar:  { marginBottom: 14, height: 20, justifyContent: "center" },
  statsText: { color: "#3A3A3C", fontSize: 12 },

  card: {
    flexDirection: "row",
    backgroundColor: "#141414",
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#1E1E1E",
    overflow: "hidden",
  },
  cardAccent: { width: 3 },
  cardBody:   { flex: 1, padding: 14 },

  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
    gap: 8,
  },
  nameLine: { flexDirection: "row", alignItems: "center", flex: 1, gap: 8, marginRight: 8 },
  activeDot: { width: 7, height: 7, borderRadius: 4, flexShrink: 0 },
  restaurantName: { color: "#fff", fontSize: 15, fontWeight: "700", flex: 1 },

  badgeGroup: { flexDirection: "row", alignItems: "center", gap: 6 },
  offboardedBadge: {
    backgroundColor: "#2C2C2E",
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  offboardedText: { color: "#636366", fontSize: 10, fontWeight: "600" },
  approvalBadge: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
  },
  approvalBadgeText: { fontSize: 11, fontWeight: "700" },

  address: { color: "#3A3A3C", fontSize: 13, marginBottom: 8 },

  rejectionBox: {
    backgroundColor: "#FF3B3010",
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: "#FF3B3030",
    marginBottom: 8,
  },
  rejectionText: { color: "#FF3B30", fontSize: 12, fontStyle: "italic" },

  inlineActions: { flexDirection: "row", gap: 8, marginTop: 4 },
  inlineBtn: {
    flex: 1,
    borderRadius: 8,
    paddingVertical: 8,
    alignItems: "center",
    borderWidth: 1,
  },
  approveInlineBtn: { borderColor: "#34C75940", backgroundColor: "#34C75908" },
  rejectInlineBtn:  { borderColor: "#FF3B3040", backgroundColor: "#FF3B3008" },
  inlineBtnText:    { fontSize: 12, fontWeight: "700" },

  emptyBox:   { alignItems: "center", paddingVertical: 60 },
  emptyIcon:  { fontSize: 40, marginBottom: 12 },
  emptyTitle: { color: "#636366", fontSize: 16, fontWeight: "600", marginBottom: 6 },
  emptySub:   { color: "#3A3A3C", fontSize: 13, textAlign: "center" },

  loadMoreBtn:  { alignItems: "center", paddingVertical: 18 },
  loadMoreText: { color: "#FF3B30", fontSize: 13, fontWeight: "600" },
  endLine:      { color: "#2C2C2E", fontSize: 12, textAlign: "center", paddingVertical: 18 },

  // Android reject-reason modal
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.75)", justifyContent: "center", paddingHorizontal: 24 },
  rejectModal: {
    backgroundColor: "#1C1C1E",
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: "#2C2C2E",
  },
  rejectModalTitle: { color: "#fff", fontSize: 17, fontWeight: "700", marginBottom: 4 },
  rejectModalSub:   { color: "#8E8E93", fontSize: 13, marginBottom: 16 },
  rejectInput: {
    backgroundColor: "#141414",
    color: "#fff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#3A3A3C",
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 72,
    textAlignVertical: "top",
    marginBottom: 16,
  },
  rejectModalActions: { flexDirection: "row", gap: 10 },
  rejectCancelBtn: {
    flex: 1, borderRadius: 10, paddingVertical: 12, alignItems: "center",
    borderWidth: 1, borderColor: "#2C2C2E", backgroundColor: "#141414",
  },
  rejectCancelText: { color: "#8E8E93", fontWeight: "600" },
  rejectConfirmBtn: {
    flex: 1, borderRadius: 10, paddingVertical: 12, alignItems: "center",
    backgroundColor: "#FF3B3015", borderWidth: 1, borderColor: "#FF3B3050",
  },
  rejectConfirmText: { color: "#FF3B30", fontWeight: "700" },
});

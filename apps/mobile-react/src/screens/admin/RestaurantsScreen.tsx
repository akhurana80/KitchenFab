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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { RestaurantCardSkeleton } from "../../components/Skeleton";
import { titleCase, useOperation } from "../../utils";
import { AdminRestaurantDetailScreen } from "./RestaurantDetailScreen";
import { colors, radius, alpha, type as ty } from "../../theme";
import { Badge, Button, Card, EmptyState, FadeSlideIn, PressableScale } from "../../components/ui";
import { haptics } from "../../utils/haptics";

const RED    = colors.danger;
const GREEN  = colors.success;
const AMBER  = colors.pending;
const TEXT2  = colors.sub;
const TEXT3  = colors.borderStrong;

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
  approved: GREEN,
  pending:  AMBER,
  rejected: RED,
};

const PAGE_SIZE = 50;

function approvalColor(status: string): string {
  return APPROVAL_COLOR[status] ?? TEXT2;
}

export function AdminRestaurantsScreen() {
  const insets = useSafeAreaInsets();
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
      haptics.success();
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
              haptics.success();
              Toast.show({ type: "success", text1: "Offboarded", text2: restaurant.name, position: "bottom" });
              await load(1, searchQuery.trim());
            });
          },
        },
      ]
    );
  }

  function renderItem({ item, index }: { item: Restaurant; index: number }) {
    const color    = item.is_active ? approvalColor(item.approval_status) : TEXT3;
    const isPending = item.approval_status === "pending";

    return (
      <FadeSlideIn index={index} stagger={40}>
        <PressableScale haptic="light" scaleTo={0.98} onPress={() => handleAction(item)}>
          <Card unpadded style={styles.card}>
            <View style={[styles.cardAccent, { backgroundColor: color }]} />
            <View style={styles.cardBody}>
              <View style={styles.cardTopRow}>
                <View style={styles.nameLine}>
                  {/* Active status dot */}
                  <View style={[styles.activeDot, { backgroundColor: item.is_active ? GREEN : TEXT3 }]} />
                  <Text style={styles.restaurantName} numberOfLines={1}>{item.name}</Text>
                </View>
                <View style={styles.badgeGroup}>
                  {!item.is_active && <Badge label="Offboarded" color={colors.muted} />}
                  <Badge status={item.approval_status} color={item.is_active ? undefined : colors.muted} />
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
                  <Button
                    title="✓ Approve"
                    variant="ghost"
                    accent={GREEN}
                    size="sm"
                    haptic="medium"
                    onPress={() => setApprovalStatus(item, "approved")}
                    containerStyle={{ flex: 1 }}
                    style={{ width: "100%" }}
                  />
                  <Button
                    title="✕ Reject"
                    variant="danger"
                    size="sm"
                    haptic="warning"
                    onPress={() => promptReject(item)}
                    containerStyle={{ flex: 1 }}
                    style={{ width: "100%" }}
                  />
                </View>
              )}
            </View>
          </Card>
        </PressableScale>
      </FadeSlideIn>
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
              placeholderTextColor={colors.muted}
              autoFocus
              multiline
              maxLength={300}
            />
            <View style={styles.rejectModalActions}>
              <Button
                title="Cancel"
                variant="secondary"
                size="md"
                haptic="light"
                onPress={() => setRejectTarget(null)}
                containerStyle={{ flex: 1 }}
                style={{ width: "100%" }}
                textStyle={{ color: TEXT2 }}
              />
              <Button
                title="Reject"
                variant="danger"
                size="md"
                haptic="warning"
                onPress={confirmReject}
                containerStyle={{ flex: 1 }}
                style={{ width: "100%" }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Restaurant detail modal */}
      <Modal visible={!!selectedRestaurant} transparent animationType="slide" onRequestClose={() => setSelectedRestaurant(null)}>
        <View style={{ flex: 1, backgroundColor: colors.bg }}>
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
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
      ListHeaderComponent={
        <>
          {/* Pending review banner */}
          {pendingCount > 0 && (
            <FadeSlideIn>
              <View style={styles.pendingBanner}>
                <Text style={styles.pendingBannerIcon}>⏳</Text>
                <Text style={styles.pendingBannerText}>
                  {pendingCount} restaurant{pendingCount > 1 ? "s" : ""} awaiting approval
                </Text>
                <View style={styles.pendingPulseDot} />
              </View>
            </FadeSlideIn>
          )}

          {/* Search */}
          <View style={styles.searchBox}>
            <Text style={styles.searchMagnifier}>⌕</Text>
            <TextInput
              style={styles.searchInput}
              placeholder="Search by name or address…"
              placeholderTextColor={colors.muted}
              value={searchQuery}
              onChangeText={onSearchChange}
              returnKeyType="search"
              autoCapitalize="none"
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => { haptics.light(); onSearchChange(""); }}>
                <Text style={styles.clearText}>✕</Text>
              </Pressable>
            )}
          </View>

          {/* Approval filter strip */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterStrip} contentContainerStyle={{ paddingRight: 16 }}>
            {APPROVAL_FILTERS.map(f => {
              const active = approvalFilter === f;
              const color  = f === "all" ? RED : approvalColor(f);
              const count  = f === "all" ? restaurants.length : (approvalCounts[f] ?? 0);
              return (
                <PressableScale
                  key={f}
                  haptic="selection"
                  scaleTo={0.94}
                  style={[styles.chip, active && { backgroundColor: alpha(color, "1A"), borderColor: color }]}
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
                </PressableScale>
              );
            })}
          </ScrollView>

          {/* Stats */}
          <View style={styles.statsBar}>
            {loading && !refreshing
              ? <ActivityIndicator size="small" color={RED} />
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
          <EmptyState
            icon="storefront-outline"
            title="No restaurants found"
            subtitle={
              searchQuery.trim()
                ? "Try a different search."
                : approvalFilter !== "all"
                  ? `No ${approvalFilter} restaurants.`
                  : "No restaurants in the system yet."
            }
            tint={RED}
          />
        )
      }
      ListFooterComponent={
        page < totalPages ? (
          <Pressable style={styles.loadMoreBtn} onPress={() => { haptics.light(); void loadMore(); }} disabled={loadingMore}>
            {loadingMore
              ? <ActivityIndicator color={RED} />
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
  container: { flex: 1, backgroundColor: colors.bg },
  content:   { paddingTop: 16, paddingHorizontal: 16, paddingBottom: 48 },

  pendingBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: alpha(AMBER, "12"),
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: alpha(AMBER, "40"),
    padding: 12,
    marginBottom: 12,
    gap: 8,
  },
  pendingBannerIcon: { fontSize: 16 },
  pendingBannerText: { flex: 1, color: AMBER, fontSize: 13, fontWeight: "600" },
  pendingPulseDot:   { width: 8, height: 8, borderRadius: 4, backgroundColor: AMBER },

  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    marginBottom: 12,
    gap: 8,
  },
  searchMagnifier: { fontSize: 16, color: TEXT3 },
  searchInput:     { flex: 1, color: colors.text, fontSize: 14, paddingVertical: 13 },
  clearText:       { color: TEXT3, fontSize: 16, paddingLeft: 4 },

  filterStrip: { marginBottom: 10 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginRight: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 5,
  },
  chipText:  { color: colors.text, fontSize: 12, fontWeight: "600" },
  chipCount: {
    backgroundColor: colors.card,
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  chipCountText: { color: TEXT2, fontSize: 10, fontWeight: "700" },

  statsBar:  { marginBottom: 14, height: 20, justifyContent: "center" },
  statsText: { ...ty.caption, color: colors.muted },

  card: {
    flexDirection: "row",
    marginBottom: 10,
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
  restaurantName: { color: colors.text, fontSize: 15, fontWeight: "700", flex: 1 },

  badgeGroup: { flexDirection: "row", alignItems: "center", gap: 6 },

  address: { color: colors.muted, fontSize: 13, marginBottom: 8 },

  rejectionBox: {
    backgroundColor: alpha(RED, "10"),
    borderRadius: radius.sm,
    padding: 8,
    borderWidth: 1,
    borderColor: alpha(RED, "30"),
    marginBottom: 8,
  },
  rejectionText: { color: RED, fontSize: 12, fontStyle: "italic" },

  inlineActions: { flexDirection: "row", gap: 8, marginTop: 4 },

  loadMoreBtn:  { alignItems: "center", paddingVertical: 18 },
  loadMoreText: { color: RED, fontSize: 13, fontWeight: "600" },
  endLine:      { color: colors.faint, fontSize: 12, textAlign: "center", paddingVertical: 18 },

  // Android reject-reason modal
  modalOverlay: { flex: 1, backgroundColor: colors.backdrop, justifyContent: "center", paddingHorizontal: 24 },
  rejectModal: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  rejectModalTitle: { ...ty.heading, marginBottom: 4 },
  rejectModalSub:   { ...ty.sub, marginBottom: 16 },
  rejectInput: {
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    minHeight: 72,
    textAlignVertical: "top",
    marginBottom: 16,
  },
  rejectModalActions: { flexDirection: "row", gap: 10 },
});

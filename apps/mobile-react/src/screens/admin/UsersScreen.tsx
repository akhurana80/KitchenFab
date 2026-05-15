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
import { UserCardSkeleton } from "../../components/Skeleton";
import { TEAL, titleCase, useOperation } from "../../utils";

type User = { id: string; phone: string | null; email: string | null; name: string | null; role: string; is_banned: boolean };

const ROLE_OPTIONS = ["customer", "driver", "restaurant", "admin"];
const PAGE_SIZE = 50;

export function AdminUsersScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [users, setUsers] = useState<User[]>([]);
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (p: number, search: string, append = false) => {
    const result = await run("Loading users", () => api.adminUsers(token, { page: p, limit: PAGE_SIZE, search: search || undefined }));
    if (result) {
      setUsers(prev => append ? [...prev, ...result.items] : result.items);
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

  function updateUserInList(updated: User) {
    setUsers(prev => prev.map(u => u.id === updated.id ? updated : u));
  }

  async function handleBanToggle(user: User) {
    const action = user.is_banned ? "Unban" : "Ban";
    Alert.alert(`${action} user?`, `${action} ${user.phone ?? user.email ?? user.id}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: action,
        style: user.is_banned ? "default" : "destructive",
        onPress: async () => {
          await run(action, async () => {
            const updated = await api.banUser(token, user.id, !user.is_banned);
            if (updated) {
              updateUserInList(updated);
              Toast.show({ type: "success", text1: updated.is_banned ? "User banned" : "User unbanned", text2: user.phone ?? user.email ?? user.id, position: "bottom" });
            }
          });
        },
      },
    ]);
  }

  async function handleChangeRole(user: User) {
    Alert.alert("Change Role", `Select new role for ${user.phone ?? user.email ?? user.id}`,
      ROLE_OPTIONS.map(r => ({
        text: titleCase(r),
        onPress: async () => {
          await run("Changing role", async () => {
            const updated = await api.changeUserRole(token, user.id, r);
            if (updated) {
              updateUserInList(updated);
              Toast.show({ type: "success", text1: "Role updated", text2: `Changed to ${titleCase(updated.role)}`, position: "bottom" });
            }
          });
        },
      })).concat([{ text: "Cancel", style: "cancel" } as never])
    );
  }

  function renderUser({ item }: { item: User }) {
    return (
      <View style={styles.userCard}>
        <View style={styles.userRow}>
          <View style={styles.userInfo}>
            <Text style={styles.userName} numberOfLines={1}>
              {item.name ?? item.phone ?? item.email ?? item.id.slice(-8)}
            </Text>
            <Text style={styles.userSub} numberOfLines={1}>
              {[item.phone, item.email].filter(Boolean).join(" · ") || item.id.slice(-12)}
            </Text>
          </View>
          <View style={styles.badgeGroup}>
            <View style={[styles.badge, { backgroundColor: TEAL }]}>
              <Text style={styles.badgeText}>{item.role}</Text>
            </View>
            {item.is_banned && (
              <View style={[styles.badge, { backgroundColor: "#ef4444" }]}>
                <Text style={styles.badgeText}>Banned</Text>
              </View>
            )}
          </View>
        </View>
        <View style={styles.actionRow}>
          <Pressable
            style={[styles.actionBtn, item.is_banned ? styles.unbanBtn : styles.banBtn]}
            onPress={() => handleBanToggle(item)}
          >
            <Text style={styles.actionBtnText}>{item.is_banned ? "Unban" : "Ban"}</Text>
          </Pressable>
          <Pressable style={[styles.actionBtn, styles.roleBtn]} onPress={() => handleChangeRole(item)}>
            <Text style={styles.actionBtnText}>Change Role</Text>
          </Pressable>
        </View>
      </View>
    );
  }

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
              onChangeText={onQueryChange}
              placeholder="Search by phone, email, name…"
              placeholderTextColor="#555"
              returnKeyType="search"
              autoCapitalize="none"
            />
            {query.length > 0 && (
              <Pressable style={styles.searchIcon} onPress={() => onQueryChange("")}>
                <Text style={styles.clearText}>✕</Text>
              </Pressable>
            )}
          </View>
          {loading && !refreshing && <ActivityIndicator color="#E23744" style={{ marginVertical: 8 }} />}
          <Text style={styles.resultCount}>{total} user{total !== 1 ? "s" : ""}</Text>
        </>
      }
      data={users}
      keyExtractor={item => item.id}
      renderItem={renderUser}
      ListEmptyComponent={
        loading && !refreshing ? (
          <View>
            {Array.from({ length: 6 }).map((_, i) => <UserCardSkeleton key={i} />)}
          </View>
        ) : (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyIcon}>👤</Text>
            <Text style={styles.emptyTitle}>No users found</Text>
            <Text style={styles.emptySub}>
              {query.trim() ? "Try a different search." : "No users in the system yet."}
            </Text>
          </View>
        )
      }
      ListFooterComponent={
        page < totalPages ? (
          <Pressable style={styles.moreBtn} onPress={loadMore} disabled={loadingMore}>
            {loadingMore
              ? <ActivityIndicator color="#E23744" />
              : <Text style={styles.moreBtnText}>Load more ({total - users.length} remaining)</Text>
            }
          </Pressable>
        ) : null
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
  resultCount: { color: "#888", fontSize: 12, marginBottom: 8 },
  userCard: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  userRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 },
  userInfo: { flex: 1, marginRight: 8 },
  userName: { color: "#fff", fontSize: 14, fontWeight: "600", marginBottom: 2 },
  userSub: { color: "#666", fontSize: 12 },
  badgeGroup: { flexDirection: "row", gap: 4, flexWrap: "wrap", justifyContent: "flex-end" },
  badge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "600" },
  actionRow: { flexDirection: "row", gap: 8 },
  actionBtn: { flex: 1, borderRadius: 7, paddingVertical: 8, alignItems: "center" },
  banBtn: { backgroundColor: "#7f1d1d" },
  unbanBtn: { backgroundColor: "#14532d" },
  roleBtn: { backgroundColor: "#1e3a5f" },
  actionBtnText: { color: "#fff", fontWeight: "600", fontSize: 12 },
  emptyBox: { alignItems: "center", paddingVertical: 48 },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyTitle: { color: "#aaa", fontSize: 16, fontWeight: "600", marginBottom: 6 },
  emptySub: { color: "#555", fontSize: 13, textAlign: "center" },
  moreBtn: { alignItems: "center", paddingVertical: 16 },
  moreBtnText: { color: "#E23744", fontSize: 14 },
});

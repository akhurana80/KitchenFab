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
import { TEAL, titleCase, useOperation } from "../../utils";

type User = { id: string; phone: string | null; email: string | null; name: string | null; role: string; is_banned: boolean };

const ROLE_OPTIONS = ["customer", "driver", "restaurant", "admin"];

export function AdminUsersScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [users, setUsers] = useState<User[]>([]);
  const [searchResults, setSearchResults] = useState<User[] | null>(null);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [limit, setLimit] = useState(20);

  const displayed = searchResults ?? users;

  const load = useCallback(async () => {
    const result = await run("Loading users", () => api.adminUsers(token));
    if (result) setUsers(result);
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
      const result = await api.adminUsersSearch(token, query.trim());
      setSearchResults(result ?? []);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  }

  function clearSearch() {
    setQuery("");
    setSearchResults(null);
  }

  function updateUserInList(updated: User) {
    setUsers(prev => prev.map(u => u.id === updated.id ? updated : u));
    setSearchResults(prev => prev ? prev.map(u => u.id === updated.id ? updated : u) : null);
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
            if (updated) updateUserInList(updated);
          });
        },
      },
    ]);
  }

  async function handleChangeRole(user: User) {
    Alert.alert("Change Role", `Select new role for ${user.phone ?? user.email ?? user.id}`,
      ROLE_OPTIONS.map(r => ({
        text: r,
        onPress: async () => {
          await run("Changing role", async () => {
            const updated = await api.changeUserRole(token, user.id, r);
            if (updated) updateUserInList(updated);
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
              onChangeText={setQuery}
              placeholder="Search by phone, email, name…"
              placeholderTextColor="#555"
              returnKeyType="search"
              onSubmitEditing={handleSearch}
              autoCapitalize="none"
            />
            {searching
              ? <ActivityIndicator color="#E23744" style={styles.searchIcon} size="small" />
              : query.length > 0
                ? <Pressable style={styles.searchIcon} onPress={clearSearch}>
                    <Text style={styles.clearText}>✕</Text>
                  </Pressable>
                : null
            }
          </View>
          {loading && !refreshing && <ActivityIndicator color="#E23744" style={{ marginVertical: 8 }} />}
          {searchResults !== null && (
            <Text style={styles.resultCount}>{searchResults.length} result{searchResults.length !== 1 ? "s" : ""}</Text>
          )}
        </>
      }
      data={displayed.slice(0, limit)}
      keyExtractor={item => item.id}
      renderItem={renderUser}
      ListEmptyComponent={
        <Text style={styles.empty}>
          {searchResults !== null ? "No users match your search." : "No users found."}
        </Text>
      }
      ListFooterComponent={
        displayed.length > limit ? (
          <Pressable style={styles.moreBtn} onPress={() => setLimit(l => l + 20)}>
            <Text style={styles.moreBtnText}>Load more</Text>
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
  empty: { color: "#555", fontSize: 14, textAlign: "center", marginVertical: 24 },
  moreBtn: { alignItems: "center", paddingVertical: 12 },
  moreBtnText: { color: "#E23744", fontSize: 14 },
});

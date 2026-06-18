import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Toast } from "../../components/Toast";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { UserCardSkeleton } from "../../components/Skeleton";
import { titleCase, useOperation } from "../../utils";
import { colors, radius, alpha, type as ty } from "../../theme";
import { Badge, Button, Card, EmptyState, FadeSlideIn, PressableScale } from "../../components/ui";
import { haptics } from "../../utils/haptics";

const RED   = colors.danger;
const GREEN = colors.success;
const TEXT2 = colors.sub;
const TEXT3 = colors.borderStrong;

type User = { id: string; phone: string | null; email: string | null; name: string | null; role: string; is_banned: boolean };

const ROLE_COLOR: Record<string, string> = {
  customer:       colors.successAlt,
  driver:         colors.success,
  restaurant:     colors.warning,
  admin:          colors.info,
  super_admin:    colors.purple,
  delivery_admin: colors.brandAlt,
};

const ROLE_LABEL: Record<string, string> = {
  customer:       "Customer",
  driver:         "Driver",
  restaurant:     "Restaurant",
  admin:          "Admin",
  super_admin:    "Super Admin",
  delivery_admin: "Fleet",
};

const ROLE_FILTERS = ["all", "customer", "driver", "restaurant", "admin", "super_admin"] as const;
type RoleFilter = (typeof ROLE_FILTERS)[number];

const ASSIGNABLE_ROLES = ["customer", "driver", "restaurant", "admin"];
const PAGE_SIZE = 50;

const ROLE_PRIORITY: Record<string, number> = {
  super_admin:    0,
  admin:          1,
  delivery_admin: 2,
  restaurant:     3,
  driver:         4,
  customer:       5,
};

function getInitials(user: User): string {
  if (user.name) {
    const parts = user.name.trim().split(/\s+/);
    return parts.length >= 2
      ? (parts[0][0] + parts[1][0]).toUpperCase()
      : parts[0].slice(0, 2).toUpperCase();
  }
  return (ROLE_LABEL[user.role] ?? user.role).slice(0, 2).toUpperCase();
}

function roleColor(role: string): string {
  return ROLE_COLOR[role] ?? TEXT2;
}

function roleLabel(role: string): string {
  return ROLE_LABEL[role] ?? titleCase(role);
}

export function AdminUsersScreen() {
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [users, setUsers]           = useState<User[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage]             = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal]           = useState(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (p: number, search: string, append = false) => {
    const result = await run("Loading users", () =>
      api.adminUsers(token, { page: p, limit: PAGE_SIZE, search: search || undefined })
    );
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
    setSearchQuery("");
    setRoleFilter("all");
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

  const displayed = useMemo(() => {
    const filtered = roleFilter === "all" ? users : users.filter(u => u.role === roleFilter);
    return [...filtered].sort((a, b) =>
      (ROLE_PRIORITY[a.role] ?? 99) - (ROLE_PRIORITY[b.role] ?? 99)
    );
  }, [users, roleFilter]);

  const roleCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const u of users) counts[u.role] = (counts[u.role] ?? 0) + 1;
    return counts;
  }, [users]);

  function updateUser(updated: User) {
    setUsers(prev => prev.map(u => u.id === updated.id ? updated : u));
  }

  async function handleBanToggle(user: User) {
    const action = user.is_banned ? "Unban" : "Ban";
    Alert.alert(
      `${action} user?`,
      `${action} ${user.name ?? user.phone ?? user.email ?? user.id}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: action,
          style: user.is_banned ? "default" : "destructive",
          onPress: async () => {
            await run(action, async () => {
              const updated = await api.banUser(token, user.id, !user.is_banned);
              if (updated) {
                updateUser(updated);
                haptics.success();
                Toast.show({
                  type: "success",
                  text1: updated.is_banned ? "User banned" : "User unbanned",
                  text2: user.name ?? user.phone ?? "—",
                  position: "bottom",
                });
              }
            });
          },
        },
      ]
    );
  }

  async function handleChangeRole(user: User) {
    Alert.alert(
      "Change Role",
      `Current: ${roleLabel(user.role)}`,
      ASSIGNABLE_ROLES.map(r => ({
        text: roleLabel(r),
        onPress: async () => {
          await run("Changing role", async () => {
            const updated = await api.changeUserRole(token, user.id, r);
            if (updated) {
              updateUser(updated);
              haptics.success();
              Toast.show({ type: "success", text1: "Role updated", text2: `→ ${roleLabel(updated.role)}`, position: "bottom" });
            }
          });
        },
      })).concat([{ text: "Cancel", style: "cancel" } as never])
    );
  }

  async function handleDeactivate(user: User) {
    if (user.is_banned) return;
    const name = user.name ?? user.phone ?? user.email ?? user.id.slice(-8);
    Alert.alert(
      "Deactivate Account",
      `Deactivate ${name}? They will be blocked from logging in.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Deactivate",
          style: "destructive",
          onPress: async () => {
            await run("Deactivating", async () => {
              const updated = await api.banUser(token, user.id, true);
              if (updated) {
                updateUser(updated);
                haptics.success();
                Toast.show({ type: "success", text1: "Account deactivated", text2: name, position: "bottom" });
              }
            });
          },
        },
      ]
    );
  }

  function renderUser({ item, index }: { item: User; index: number }) {
    const color    = roleColor(item.role);
    const initStr  = getInitials(item);
    const name     = item.name ?? item.phone ?? item.email ?? item.id.slice(-8);
    const subLine  = [item.phone, item.email].filter(Boolean).join(" · ") || item.id.slice(-12);

    return (
      <FadeSlideIn index={index} stagger={40}>
        <Card unpadded style={styles.card}>
          <View style={[styles.cardAccent, { backgroundColor: color }]} />
          <View style={styles.cardBody}>
            {/* Top row */}
            <View style={styles.topRow}>
              <View style={[styles.avatar, { backgroundColor: alpha(color, "1A"), borderColor: alpha(color, "50") }]}>
                <Text style={[styles.avatarText, { color }]}>{initStr}</Text>
              </View>
              <View style={styles.userInfo}>
                <Text style={styles.userName} numberOfLines={1}>{name}</Text>
                <Text style={styles.userSub} numberOfLines={1}>{subLine}</Text>
              </View>
              <View style={styles.badgeStack}>
                <Badge label={roleLabel(item.role)} color={color} />
                {item.is_banned && <Badge label="Banned" color={RED} />}
              </View>
            </View>

            {/* Actions */}
            <View style={styles.actionRow}>
              <Button
                title={item.is_banned ? "✓ Unban" : "⊘ Ban"}
                variant={item.is_banned ? "ghost" : "danger"}
                accent={GREEN}
                size="sm"
                haptic={item.is_banned ? "light" : "warning"}
                onPress={() => handleBanToggle(item)}
                containerStyle={{ flex: 1 }}
                style={{ width: "100%" }}
              />
              <Button
                title="Change Role ↓"
                variant="secondary"
                size="sm"
                haptic="light"
                onPress={() => handleChangeRole(item)}
                containerStyle={{ flex: 1 }}
                style={{ width: "100%" }}
                textStyle={{ color: TEXT2 }}
              />
              {!item.is_banned && item.role !== "super_admin" && (
                <Button
                  title="Deactivate"
                  variant="ghost"
                  accent={colors.brandAlt}
                  size="sm"
                  haptic="warning"
                  onPress={() => handleDeactivate(item)}
                  containerStyle={{ flex: 1 }}
                  style={{ width: "100%" }}
                />
              )}
            </View>
          </View>
        </Card>
      </FadeSlideIn>
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={RED} />}
      ListHeaderComponent={
        <>
          {/* Search */}
          <View style={styles.searchBox}>
            <Text style={styles.searchMagnifier}>⌕</Text>
            <TextInput
              style={styles.searchInput}
              value={searchQuery}
              onChangeText={onSearchChange}
              placeholder="Search by name, phone, email…"
              placeholderTextColor={colors.muted}
              returnKeyType="search"
              autoCapitalize="none"
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => { haptics.light(); onSearchChange(""); }}>
                <Text style={styles.clearText}>✕</Text>
              </Pressable>
            )}
          </View>

          {/* Role filter strip */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterStrip} contentContainerStyle={{ paddingRight: 16 }}>
            {ROLE_FILTERS.map(r => {
              const active = roleFilter === r;
              const color  = r === "all" ? RED : roleColor(r);
              const count  = r === "all" ? users.length : (roleCounts[r] ?? 0);
              return (
                <PressableScale
                  key={r}
                  haptic="selection"
                  scaleTo={0.94}
                  style={[styles.chip, active && { backgroundColor: alpha(color, "1A"), borderColor: color }]}
                  onPress={() => setRoleFilter(r)}
                >
                  <Text style={[styles.chipText, active && { color }]}>
                    {r === "all" ? "All" : roleLabel(r)}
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

          {/* Stats line */}
          <View style={styles.statsBar}>
            {loading && !refreshing
              ? <ActivityIndicator size="small" color={RED} />
              : <Text style={styles.statsText}>
                  {total} total users
                  {roleFilter !== "all" && ` · ${displayed.length} ${roleLabel(roleFilter).toLowerCase()}s`}
                </Text>
            }
          </View>
        </>
      }
      data={displayed}
      keyExtractor={item => item.id}
      renderItem={renderUser}
      ListEmptyComponent={
        loading && !refreshing ? (
          <View>{Array.from({ length: 5 }).map((_, i) => <UserCardSkeleton key={i} />)}</View>
        ) : (
          <EmptyState
            icon="people-outline"
            title="No users found"
            subtitle={searchQuery.trim() ? "Try a different search." : "No users in the system yet."}
            tint={RED}
          />
        )
      }
      ListFooterComponent={
        page < totalPages ? (
          <Pressable style={styles.loadMoreBtn} onPress={() => { haptics.light(); void loadMore(); }} disabled={loadingMore}>
            {loadingMore
              ? <ActivityIndicator color={RED} />
              : <Text style={styles.loadMoreText}>Load more · {total - users.length} remaining</Text>
            }
          </Pressable>
        ) : users.length > 0 ? (
          <Text style={styles.endLine}>— {users.length} of {total} loaded —</Text>
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content:   { paddingTop: 16, paddingHorizontal: 16, paddingBottom: 48 },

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
  chipText:      { color: colors.text, fontSize: 12, fontWeight: "600" },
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

  statsBar:    { marginBottom: 14, height: 20, justifyContent: "center" },
  statsText:   { ...ty.caption, color: colors.muted },

  card: {
    flexDirection: "row",
    marginBottom: 10,
    overflow: "hidden",
  },
  cardAccent: { width: 3 },
  cardBody:   { flex: 1, padding: 14 },

  topRow: { flexDirection: "row", alignItems: "center", marginBottom: 12 },

  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    marginRight: 12,
  },
  avatarText: { fontSize: 14, fontWeight: "800" },

  userInfo:    { flex: 1, marginRight: 8 },
  userName:    { color: colors.text, fontSize: 14, fontWeight: "700", marginBottom: 3 },
  userSub:     { color: colors.muted, fontSize: 12 },

  badgeStack:  { alignItems: "flex-end", gap: 4 },

  actionRow: { flexDirection: "row", gap: 8 },

  loadMoreBtn:  { alignItems: "center", paddingVertical: 18 },
  loadMoreText: { color: RED, fontSize: 13, fontWeight: "600" },
  endLine:      { color: colors.faint, fontSize: 12, textAlign: "center", paddingVertical: 18 },
});

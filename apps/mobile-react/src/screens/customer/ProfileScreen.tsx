import React, { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAuth } from "../../context/AuthContext";
import { AvatarPicker } from "../../components/AvatarPicker";
import { api } from "../../api";
import { titleCase } from "../../utils";

type JwtPayload = { id?: string; sub?: string; phone?: string; email?: string; role?: string; iat?: number; exp?: number };

function decodeToken(token: string): JwtPayload | null {
  try {
    return JSON.parse(atob(token.split(".")[1]));
  } catch {
    return null;
  }
}

export function CustomerProfileScreen() {
  const { token, logout } = useAuth();
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  const payload = useMemo(() => decodeToken(token), [token]);

  const initial = (payload?.phone ?? payload?.email ?? "C")[0].toUpperCase();
  const displayName = payload?.phone ?? payload?.email ?? "Customer";
  const expiry = payload?.exp ? new Date(payload.exp * 1000).toLocaleDateString() : null;

  useEffect(() => {
    api.getProfile(token)
      .then(p => setAvatarUrl(p.avatar_url))
      .catch(() => {});
  }, [token]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.avatarRow}>
        <AvatarPicker
          url={avatarUrl}
          initials={initial}
          size={72}
          accentColor="#E23744"
          onChangeUrl={setAvatarUrl}
        />
        <View style={styles.info}>
          <Text style={styles.name}>{displayName}</Text>
          {payload?.role && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{titleCase(payload.role)}</Text>
            </View>
          )}
        </View>
      </View>

      <Text style={styles.sectionLabel}>Account Details</Text>
      <View style={styles.card}>
        {payload?.phone && <DetailRow label="Phone" value={payload.phone} />}
        {payload?.email && <DetailRow label="Email" value={payload.email} />}
        {payload?.role && <DetailRow label="Role" value={titleCase(payload.role)} />}
        {payload?.id && <DetailRow label="User ID" value={payload.id.slice(-12)} />}
        {expiry && <DetailRow label="Session Expires" value={expiry} />}
      </View>

      <Pressable style={styles.logoutBtn} onPress={logout}>
        <Text style={styles.logoutBtnText}>Log Out</Text>
      </Pressable>
    </ScrollView>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f" },
  content: { padding: 16, paddingBottom: 40 },
  avatarRow: { flexDirection: "row", alignItems: "center", marginBottom: 28, marginTop: 8, gap: 16 },
  info: { flex: 1 },
  name: { color: "#fff", fontSize: 20, fontWeight: "700", marginBottom: 6 },
  badge: { alignSelf: "flex-start", backgroundColor: "#1e3a5f", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: "#93c5fd", fontSize: 11, fontWeight: "600" },
  sectionLabel: { color: "#888", fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 },
  card: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 4,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#2a2a2a",
  },
  rowLabel: { color: "#888", fontSize: 14 },
  rowValue: { color: "#fff", fontSize: 14, fontWeight: "600" },
  logoutBtn: {
    backgroundColor: "#1a1a1a",
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E23744",
  },
  logoutBtnText: { color: "#E23744", fontWeight: "700", fontSize: 15 },
});

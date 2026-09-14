import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../../context/AuthContext";
import { AvatarPicker } from "../../components/AvatarPicker";
import { api } from "../../api";
import { titleCase } from "../../utils";
import { colors, spacing, type as t, accentForRole } from "../../theme";
import { Badge, Button, Card, FadeSlideIn, SectionLabel } from "../../components/ui";
import { LegalPoliciesCard } from "../../components/LegalModal";
import { haptics } from "../../utils/haptics";

type JwtPayload = { id?: string; sub?: string; phone?: string; email?: string; role?: string; iat?: number; exp?: number };

function decodeToken(token: string): JwtPayload | null {
  try {
    return JSON.parse(atob(token.split(".")[1]));
  } catch {
    return null;
  }
}

export function AdminProfileScreen() {
  const insets = useSafeAreaInsets();
  const { token, logout } = useAuth();
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  const payload = useMemo(() => decodeToken(token), [token]);

  const initial = (payload?.phone ?? payload?.email ?? "A")[0].toUpperCase();
  const displayName = payload?.phone ?? payload?.email ?? "Admin";
  const expiry = payload?.exp ? new Date(payload.exp * 1000).toLocaleDateString() : null;
  const roleColor = accentForRole(payload?.role);

  useEffect(() => {
    api.getProfile(token)
      .then(p => setAvatarUrl(p.avatar_url))
      .catch(() => {});
  }, [token]);

  function confirmLogout() {
    haptics.warning();
    Alert.alert("Log out?", "You will need to sign in again to access the admin console.", [
      { text: "Cancel", style: "cancel" },
      { text: "Log Out", style: "destructive", onPress: logout },
    ]);
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingTop: insets.top + 8 }]}>
      <FadeSlideIn index={0}>
        <View style={styles.avatarRow}>
          <AvatarPicker
            url={avatarUrl}
            initials={initial}
            size={72}
            accentColor={colors.brand}
            onChangeUrl={setAvatarUrl}
          />
          <View style={styles.info}>
            <Text style={styles.name}>{displayName}</Text>
            {payload?.role && (
              <Badge label={titleCase(payload.role)} color={roleColor} dot size="md" />
            )}
          </View>
        </View>
      </FadeSlideIn>

      <FadeSlideIn index={1}>
        <SectionLabel line>Account Details</SectionLabel>
        <Card unpadded style={styles.card}>
          {payload?.phone && <DetailRow label="Phone" value={payload.phone} />}
          {payload?.email && <DetailRow label="Email" value={payload.email} />}
          {payload?.role && <DetailRow label="Role" value={titleCase(payload.role)} />}
          {payload?.id && <DetailRow label="User ID" value={payload.id.slice(-12)} />}
          {expiry && <DetailRow label="Session Expires" value={expiry} last />}
        </Card>
      </FadeSlideIn>

      <LegalPoliciesCard index={2} />

      <FadeSlideIn index={3}>
        <Button title="Log Out" variant="danger" haptic="warning" onPress={confirmLogout} />
      </FadeSlideIn>
    </ScrollView>
  );
}

function DetailRow({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.row, !last && styles.rowBorder]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: 40 },
  avatarRow: { flexDirection: "row", alignItems: "center", marginBottom: 28, marginTop: spacing.sm, gap: spacing.lg },
  info: { flex: 1, gap: spacing.sm },
  name: { ...t.title, fontSize: 20 },
  card: { marginBottom: spacing.xxl },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: 13,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowLabel: { ...t.sub, fontSize: 14 },
  rowValue: { ...t.body, fontWeight: "600" },
});

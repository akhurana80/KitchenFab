import React, { useEffect, useMemo, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAuth } from "../../context/AuthContext";
import { AvatarPicker } from "../../components/AvatarPicker";
import { api } from "../../api";
import { titleCase } from "../../utils";
import { colors, roleAccent, type as t } from "../../theme";
import { Badge, Button, Card, FadeSlideIn, SectionLabel } from "../../components/ui";
import { LegalPoliciesCard } from "../../components/LegalModal";

const ACCENT = roleAccent.customer;
const TEXT2 = colors.sub;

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
      <FadeSlideIn index={0}>
        <Card style={styles.profileCard}>
          <View style={styles.avatarRow}>
            <AvatarPicker
              url={avatarUrl}
              initials={initial}
              size={72}
              accentColor={ACCENT}
              onChangeUrl={setAvatarUrl}
            />
            <View style={styles.info}>
              <Text style={styles.name} numberOfLines={1}>{displayName}</Text>
              {payload?.role && <Badge label={titleCase(payload.role)} color={ACCENT} size="md" />}
            </View>
          </View>
        </Card>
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
        <Button title="Log Out" variant="danger" haptic="warning" onPress={logout} />
      </FadeSlideIn>
    </ScrollView>
  );
}

function DetailRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.row, last && { borderBottomWidth: 0 }]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingBottom: 40 },
  profileCard: { padding: 20, marginBottom: 24, marginTop: 8 },
  avatarRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  info: { flex: 1, gap: 8 },
  name: { ...t.title, fontSize: 20 },
  card: { marginBottom: 24, overflow: "hidden" },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderLight,
  },
  rowLabel: { color: TEXT2, fontSize: 14 },
  rowValue: { color: colors.text, fontSize: 14, fontWeight: "600" },
});

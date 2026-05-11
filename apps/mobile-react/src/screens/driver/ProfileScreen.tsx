import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { DriverOnboardingApplication } from "../../types";
import { titleCase, useOperation } from "../../utils";

export function DriverProfileScreen() {
  const { token, logout } = useAuth();
  const { loading, run } = useOperation();
  const [application, setApplication] = useState<DriverOnboardingApplication | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const result = await run("Loading profile", () => api.myDriverOnboarding(token));
    if (result !== null) setApplication(result);
  }, [token, run]);

  useEffect(() => { void load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const approvalColor = (s: string) =>
    s === "approved" ? "#22c55e" : s === "rejected" ? "#ef4444" : "#f59e0b";

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#E23744" />}
    >
      {loading && <ActivityIndicator color="#E23744" style={{ marginVertical: 16 }} />}

      <View style={styles.avatarRow}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {application?.full_name?.[0]?.toUpperCase() ?? "D"}
          </Text>
        </View>
        <View style={styles.avatarInfo}>
          <Text style={styles.name}>{application?.full_name ?? "Driver"}</Text>
          {application?.phone && <Text style={styles.phone}>{application.phone}</Text>}
          {application && (
            <View style={[styles.badge, { backgroundColor: approvalColor(application.approval_status) }]}>
              <Text style={styles.badgeText}>{titleCase(application.approval_status)}</Text>
            </View>
          )}
        </View>
      </View>

      {application && (
        <>
          <Text style={styles.sectionLabel}>Verification Status</Text>
          <View style={styles.card}>
            <StatusRow label="OCR" value={application.ocr_status} color={approvalColor(application.ocr_status)} />
            <StatusRow label="Selfie Match" value={application.selfie_status} color={approvalColor(application.selfie_status)} />
            <StatusRow label="Background Check" value={application.background_check_status} color={approvalColor(application.background_check_status)} />
          </View>

          {(application.bank_account_last4 || application.upi_id) && (
            <>
              <Text style={styles.sectionLabel}>Payment Details</Text>
              <View style={styles.card}>
                {application.bank_account_last4 && (
                  <DetailRow label="Bank Account" value={`••••${application.bank_account_last4}`} />
                )}
                {application.upi_id && (
                  <DetailRow label="UPI ID" value={application.upi_id} />
                )}
              </View>
            </>
          )}

          {application.referral_code && (
            <>
              <Text style={styles.sectionLabel}>Referral</Text>
              <View style={styles.card}>
                <DetailRow label="Your Referral Code" value={application.referral_code} />
              </View>
            </>
          )}

          {application.admin_note && (
            <>
              <Text style={styles.sectionLabel}>Admin Note</Text>
              <View style={styles.noteCard}>
                <Text style={styles.noteText}>{application.admin_note}</Text>
              </View>
            </>
          )}
        </>
      )}

      <Pressable style={styles.logoutBtn} onPress={logout}>
        <Text style={styles.logoutBtnText}>Log Out</Text>
      </Pressable>
    </ScrollView>
  );
}

function StatusRow({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={[styles.badge, { backgroundColor: color }]}>
        <Text style={styles.badgeText}>{titleCase(value)}</Text>
      </View>
    </View>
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
  avatarRow: { flexDirection: "row", alignItems: "center", marginBottom: 24, marginTop: 8 },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#E23744",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 16,
  },
  avatarText: { color: "#fff", fontSize: 28, fontWeight: "700" },
  avatarInfo: { flex: 1 },
  name: { color: "#fff", fontSize: 20, fontWeight: "700", marginBottom: 2 },
  phone: { color: "#888", fontSize: 13, marginBottom: 6 },
  badge: { alignSelf: "flex-start", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "600" },
  sectionLabel: { color: "#888", fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 1, marginBottom: 8, marginTop: 4 },
  card: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#2a2a2a",
  },
  rowLabel: { color: "#ccc", fontSize: 14 },
  rowValue: { color: "#fff", fontSize: 14, fontWeight: "600" },
  noteCard: {
    backgroundColor: "#1a1a1a",
    borderRadius: 10,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  noteText: { color: "#ccc", fontSize: 14 },
  logoutBtn: {
    backgroundColor: "#1a1a1a",
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 8,
    borderWidth: 1,
    borderColor: "#E23744",
  },
  logoutBtnText: { color: "#E23744", fontWeight: "700", fontSize: 15 },
});

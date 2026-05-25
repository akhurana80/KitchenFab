import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { AvatarPicker } from "../../components/AvatarPicker";
import { DriverOnboardingApplication } from "../../types";
import { titleCase, useOperation } from "../../utils";

export function DriverProfileScreen() {
  const { token, logout } = useAuth();
  const { loading, run } = useOperation();
  const [application, setApplication] = useState<DriverOnboardingApplication | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Aadhaar re-upload state
  const [frontUri, setFrontUri] = useState<string | null>(null);
  const [backUri, setBackUri] = useState<string | null>(null);
  const [uploadingDocs, setUploadingDocs] = useState(false);

  const load = useCallback(async () => {
    const [profile, app] = await Promise.all([
      api.getProfile(token).catch(() => null),
      run("Loading profile", () => api.myDriverOnboarding(token)),
    ]);
    if (profile) setAvatarUrl(profile.avatar_url);
    if (app !== null) setApplication(app);
  }, [token, run]);

  useEffect(() => { void load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  async function pickDoc(setter: (uri: string) => void, label: string) {
    Alert.alert(`Scan ${label}`, "Choose how to capture the document.", [
      {
        text: "Take Photo",
        onPress: async () => {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) { Alert.alert("Permission required", "Allow camera access to scan documents."); return; }
          const result = await ImagePicker.launchCameraAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            quality: 0.9,
            base64: true,
          });
          if (!result.canceled && result.assets[0]) setter(result.assets[0].uri);
        },
      },
      {
        text: "Choose from Library",
        onPress: async () => {
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) { Alert.alert("Permission required", "Allow photo library access."); return; }
          const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            quality: 0.9,
            base64: true,
          });
          if (!result.canceled && result.assets[0]) setter(result.assets[0].uri);
        },
      },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  async function uploadDocs() {
    if (!frontUri && !backUri) { Alert.alert("Nothing selected", "Select at least one document to update."); return; }
    setUploadingDocs(true);
    try {
      let frontUrl: string | undefined;
      let backUrl: string | undefined;
      if (frontUri) {
        const asset = await api.createAzureBlobAsset(token, "aadhaar_front.jpg", "image/jpeg", 0, frontUri) as { url?: string };
        frontUrl = asset?.url;
      }
      if (backUri) {
        const asset = await api.createAzureBlobAsset(token, "aadhaar_back.jpg", "image/jpeg", 0, backUri) as { url?: string };
        backUrl = asset?.url;
      }
      await api.updateAadhaarDocs(token, { aadhaarFrontUrl: frontUrl, aadhaarBackUrl: backUrl });
      const refreshed = await api.myDriverOnboarding(token);
      if (refreshed !== null) setApplication(refreshed);
      setFrontUri(null);
      setBackUri(null);
      Alert.alert("Uploaded", "Documents uploaded — verification will complete within 24 hours.");
    } catch {
      Alert.alert("Upload failed", "Could not upload documents. Please try again.");
    } finally {
      setUploadingDocs(false);
    }
  }

  const approvalColor = (s: string) =>
    s === "approved" ? "#22c55e" : s === "rejected" ? "#ef4444" : "#f59e0b";

  const initials = (application?.full_name?.[0] ?? "D").toUpperCase();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#E23744" />}
    >
      {loading && <ActivityIndicator color="#E23744" style={{ marginVertical: 16 }} />}

      <View style={styles.avatarRow}>
        <AvatarPicker
          url={avatarUrl}
          initials={initials}
          size={72}
          accentColor="#E23744"
          onChangeUrl={setAvatarUrl}
        />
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

          <Text style={styles.sectionLabel}>Aadhaar Documents</Text>
          <View style={styles.card}>
            <DocPickerRow
              label="Front"
              existingUrl={application.aadhaar_front_url ?? null}
              localUri={frontUri}
              onPick={() => pickDoc(setFrontUri, "Aadhaar Front")}
            />
            <DocPickerRow
              label="Back"
              existingUrl={application.aadhaar_back_url ?? null}
              localUri={backUri}
              onPick={() => pickDoc(setBackUri, "Aadhaar Back")}
            />
          </View>

          {(frontUri || backUri) && (
            <Pressable
              style={[styles.updateBtn, uploadingDocs && { opacity: 0.6 }]}
              onPress={uploadDocs}
              disabled={uploadingDocs}
            >
              {uploadingDocs
                ? <ActivityIndicator color="#fff" size="small" />
                : <Text style={styles.updateBtnText}>Upload Documents</Text>
              }
            </Pressable>
          )}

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

function DocPickerRow({
  label,
  existingUrl,
  localUri,
  onPick,
}: {
  label: string;
  existingUrl: string | null;
  localUri: string | null;
  onPick: () => void;
}) {
  const displayUri = localUri ?? existingUrl;
  return (
    <Pressable style={styles.docRow} onPress={onPick}>
      <View style={styles.docThumbWrap}>
        {displayUri ? (
          <Image source={{ uri: displayUri }} style={styles.docThumb} resizeMode="cover" />
        ) : (
          <View style={styles.docThumbEmpty}>
            <Text style={styles.docThumbEmptyText}>?</Text>
          </View>
        )}
      </View>
      <View style={styles.docInfo}>
        <Text style={styles.docLabel}>Aadhaar {label}</Text>
        <Text style={styles.docSub}>
          {localUri ? "New image selected — tap Upload" : existingUrl ? "Uploaded · Tap to replace" : "Not uploaded · Tap to scan"}
        </Text>
      </View>
      <Text style={styles.docChevron}>›</Text>
    </Pressable>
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
  avatarInfo: { flex: 1, marginLeft: 16 },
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
  docRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#2a2a2a",
  },
  docThumbWrap: { marginRight: 12 },
  docThumb: { width: 52, height: 36, borderRadius: 6 },
  docThumbEmpty: {
    width: 52,
    height: 36,
    borderRadius: 6,
    backgroundColor: "#2a2a2a",
    justifyContent: "center",
    alignItems: "center",
  },
  docThumbEmptyText: { color: "#555", fontSize: 18 },
  docInfo: { flex: 1 },
  docLabel: { color: "#fff", fontSize: 14, fontWeight: "600", marginBottom: 2 },
  docSub: { color: "#666", fontSize: 12 },
  docChevron: { color: "#555", fontSize: 20 },
  updateBtn: {
    backgroundColor: "#E23744",
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: "center",
    marginBottom: 16,
  },
  updateBtnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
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

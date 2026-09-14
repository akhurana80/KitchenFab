import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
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
import { Toast } from "../../components/Toast";
import { DriverOnboardingApplication } from "../../types";
import { useOperation } from "../../utils";
import { colors, roleAccent, type as t } from "../../theme";
import { Badge, Button, Card, FadeSlideIn, PressableScale, SectionLabel } from "../../components/ui";
import { LegalModal, LegalSection } from "../../components/LegalModal";
import { Ionicons } from "@expo/vector-icons";
import { haptics } from "../../utils/haptics";

const ACCENT = roleAccent.driver;
const TEXT2 = colors.sub;

export function DriverProfileScreen() {
  const { token, logout } = useAuth();
  const { loading, run } = useOperation();
  const [application, setApplication] = useState<DriverOnboardingApplication | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [legal, setLegal] = useState<LegalSection | null>(null);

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
      haptics.success();
      Toast.show({
        type: "success",
        text1: "Documents uploaded",
        text2: "Verification will complete within 24 hours.",
        position: "bottom",
      });
    } catch {
      Alert.alert("Upload failed", "Could not upload documents. Please try again.");
    } finally {
      setUploadingDocs(false);
    }
  }

  const initials = (application?.full_name?.[0] ?? "D").toUpperCase();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={ACCENT} />}
    >
      {loading && <ActivityIndicator color={ACCENT} style={{ marginVertical: 16 }} />}

      <FadeSlideIn index={0}>
        <Card style={styles.profileCard}>
          <View style={styles.avatarRow}>
            <AvatarPicker
              url={avatarUrl}
              initials={initials}
              size={72}
              accentColor={ACCENT}
              onChangeUrl={setAvatarUrl}
            />
            <View style={styles.avatarInfo}>
              <Text style={styles.name} numberOfLines={1}>{application?.full_name ?? "Driver"}</Text>
              {application?.phone && <Text style={styles.phone}>{application.phone}</Text>}
              {application && <Badge status={application.approval_status} size="md" dot />}
            </View>
          </View>
        </Card>
      </FadeSlideIn>

      {application && (
        <>
          <FadeSlideIn index={1}>
            <SectionLabel line>Verification Status</SectionLabel>
            <Card unpadded style={styles.card}>
              <StatusRow label="OCR" value={application.ocr_status} />
              <StatusRow label="Selfie Match" value={application.selfie_status} />
              <StatusRow label="Background Check" value={application.background_check_status} last />
            </Card>
          </FadeSlideIn>

          <FadeSlideIn index={2}>
            <SectionLabel line>Aadhaar Documents</SectionLabel>
            <Card unpadded style={styles.card}>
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
                last
              />
            </Card>
          </FadeSlideIn>

          {(frontUri || backUri) && (
            <Button
              title="Upload Documents"
              accent={ACCENT}
              haptic="medium"
              loading={uploadingDocs}
              onPress={uploadDocs}
              containerStyle={{ marginBottom: 16 }}
            />
          )}

          {(application.bank_account_last4 || application.upi_id) && (
            <FadeSlideIn index={3}>
              <SectionLabel line>Payment Details</SectionLabel>
              <Card unpadded style={styles.card}>
                {application.bank_account_last4 && (
                  <DetailRow label="Bank Account" value={`••••${application.bank_account_last4}`} last={!application.upi_id} />
                )}
                {application.upi_id && (
                  <DetailRow label="UPI ID" value={application.upi_id} last />
                )}
              </Card>
            </FadeSlideIn>
          )}

          {application.referral_code && (
            <FadeSlideIn index={4}>
              <SectionLabel line>Referral</SectionLabel>
              <Card unpadded style={styles.card}>
                <DetailRow label="Your Referral Code" value={application.referral_code} last />
              </Card>
            </FadeSlideIn>
          )}

          {application.admin_note && (
            <FadeSlideIn index={5}>
              <SectionLabel line color={colors.warning}>Admin Note</SectionLabel>
              <Card accent={colors.warning} style={styles.noteCard}>
                <Text style={styles.noteText}>{application.admin_note}</Text>
              </Card>
            </FadeSlideIn>
          )}
        </>
      )}

      <FadeSlideIn index={6}>
        <SectionLabel line>Legal</SectionLabel>
        <Card style={{ paddingVertical: 4 }}>
          <LegalRow label="Privacy Policy" onPress={() => setLegal("privacy")} />
          <LegalRow label="Terms of Service" onPress={() => setLegal("terms")} />
          <LegalRow label="Grievance & Support" onPress={() => setLegal("grievance")} last />
        </Card>
      </FadeSlideIn>

      <FadeSlideIn index={7}>
        <Button title="Log Out" variant="danger" haptic="warning" onPress={logout} containerStyle={{ marginTop: 8 }} />
      </FadeSlideIn>

      <LegalModal
        visible={legal !== null}
        section={legal ?? "privacy"}
        role="driver"
        onClose={() => setLegal(null)}
      />
    </ScrollView>
  );
}

function LegalRow({ label, onPress, last }: { label: string; onPress: () => void; last?: boolean }) {
  return (
    <PressableScale haptic="light" scaleTo={0.98} style={[styles.legalRow, last && { borderBottomWidth: 0 }]} onPress={onPress}>
      <Text style={styles.legalRowLabel}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
    </PressableScale>
  );
}

function DocPickerRow({
  label,
  existingUrl,
  localUri,
  onPick,
  last,
}: {
  label: string;
  existingUrl: string | null;
  localUri: string | null;
  onPick: () => void;
  last?: boolean;
}) {
  const displayUri = localUri ?? existingUrl;
  return (
    <PressableScale haptic="light" scaleTo={0.98} style={[styles.docRow, last && { borderBottomWidth: 0 }]} onPress={onPick}>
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
    </PressableScale>
  );
}

function StatusRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.row, last && { borderBottomWidth: 0 }]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Badge status={value} dot />
    </View>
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
  profileCard: { padding: 20, marginBottom: 20, marginTop: 8 },
  avatarRow: { flexDirection: "row", alignItems: "center" },
  avatarInfo: { flex: 1, marginLeft: 16, gap: 4 },
  name: { ...t.title, fontSize: 20 },
  phone: { color: TEXT2, fontSize: 13 },
  card: { marginBottom: 16, overflow: "hidden" },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderLight,
  },
  rowLabel: { color: colors.text, fontSize: 14 },
  rowValue: { color: colors.text, fontSize: 14, fontWeight: "600" },
  docRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderLight,
  },
  legalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderLight,
  },
  legalRowLabel: { fontSize: 14, color: colors.text, fontWeight: "600" },
  docThumbWrap: { marginRight: 12 },
  docThumb: { width: 52, height: 36, borderRadius: 6 },
  docThumbEmpty: {
    width: 52,
    height: 36,
    borderRadius: 6,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderLight,
    justifyContent: "center",
    alignItems: "center",
  },
  docThumbEmptyText: { color: colors.muted, fontSize: 18 },
  docInfo: { flex: 1 },
  docLabel: { color: colors.text, fontSize: 14, fontWeight: "600", marginBottom: 2 },
  docSub: { color: colors.muted, fontSize: 12 },
  docChevron: { color: colors.faint, fontSize: 20 },
  noteCard: { marginBottom: 16 },
  noteText: { color: colors.text, fontSize: 14, lineHeight: 20 },
});

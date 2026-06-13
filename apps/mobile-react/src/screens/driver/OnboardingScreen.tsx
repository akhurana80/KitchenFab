import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { DriverOnboardingApplication } from "../../types";
import { titleCase, useOperation } from "../../utils";
import { colors, radius, roleAccent, alpha, type as t } from "../../theme";
import { Badge, Button, Card, Celebration, FadeSlideIn, PressableScale, SectionLabel } from "../../components/ui";
import { haptics } from "../../utils/haptics";

const ACCENT = roleAccent.driver;
const GREEN = colors.success;
const TEXT2 = colors.sub;

type UploadStep = "" | "uploading_front" | "uploading_back" | "uploading_selfie" | "submitting" | "verifying_ocr" | "verifying_face";

const UPLOAD_LABELS: Record<UploadStep, string> = {
  "": "",
  uploading_front: "Uploading Aadhaar front…",
  uploading_back: "Uploading Aadhaar back…",
  uploading_selfie: "Uploading selfie…",
  submitting: "Submitting application…",
  verifying_ocr: "Running OCR verification…",
  verifying_face: "Running face match…",
};

export function DriverOnboardingScreen() {
  const { token } = useAuth();
  const { loading, run } = useOperation();

  const [application, setApplication] = useState<DriverOnboardingApplication | null | undefined>(undefined);
  const [fullName, setFullName] = useState("");
  const [aadhaarLast4, setAadhaarLast4] = useState("");
  const [bankLast4, setBankLast4] = useState("");
  const [upiId, setUpiId] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [aadhaarFront, setAadhaarFront] = useState<string | null>(null);
  const [aadhaarBack, setAadhaarBack] = useState<string | null>(null);
  const [selfie, setSelfie] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [uploadStep, setUploadStep] = useState<UploadStep>("");

  const load = useCallback(async () => {
    const result = await run("Loading application", () => api.myDriverOnboarding(token));
    setApplication(result ?? null);
  }, [token, run]);

  useEffect(() => { void load(); }, [load]);

  async function pickImage(setter: (uri: string) => void) {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission required", "Allow photo library access to upload documents.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
      base64: true,
    });
    if (!result.canceled && result.assets[0]) {
      setter(result.assets[0].uri);
    }
  }

  async function handleSubmit() {
    if (!fullName.trim()) { Alert.alert("Required", "Enter your full name as it appears on Aadhaar."); return; }
    if (fullName.trim().length < 3) { Alert.alert("Invalid name", "Full name must be at least 3 characters."); return; }
    if (!aadhaarLast4.trim() || aadhaarLast4.length !== 4) { Alert.alert("Required", "Enter exactly the last 4 digits of your Aadhaar number."); return; }
    if (upiId.trim() && !/^[\w.\-+]+@[a-zA-Z]+$/.test(upiId.trim())) {
      Alert.alert("Invalid UPI ID", "UPI ID must be in the format name@provider (e.g. vikram@upi, name@okaxis)."); return;
    }
    if (!aadhaarFront || !aadhaarBack || !selfie) {
      Alert.alert("Required", "Upload Aadhaar front, back, and selfie to proceed.");
      return;
    }

    await run("Submitting onboarding", async () => {
      setUploadStep("uploading_front");
      const front = await api.createAzureBlobAsset(token, "aadhaar_front.jpg", "image/jpeg", 0, aadhaarFront);
      setUploadStep("uploading_back");
      const back = await api.createAzureBlobAsset(token, "aadhaar_back.jpg", "image/jpeg", 0, aadhaarBack);
      setUploadStep("uploading_selfie");
      const selfieAsset = await api.createAzureBlobAsset(token, "selfie.jpg", "image/jpeg", 0, selfie);

      setUploadStep("submitting");
      await api.submitDriverOnboarding(token, {
        fullName,
        aadhaarLast4,
        bankAccountLast4: bankLast4 || undefined,
        upiId: upiId || undefined,
        referredByCode: referralCode || undefined,
        aadhaarFrontUrl: (front as { url?: string })?.url,
        aadhaarBackUrl: (back as { url?: string })?.url,
        selfieUrl: (selfieAsset as { url?: string })?.url,
      });

      setUploadStep("verifying_ocr");
      await api.verifyAzureOcr(token, (front as { url?: string })?.url ?? "");

      setUploadStep("verifying_face");
      await api.verifyAzureFace(
        token,
        (selfieAsset as { url?: string })?.url ?? "",
        (front as { url?: string })?.url ?? ""
      );

      setUploadStep("");
      haptics.success();
      setCelebrate(true);
      await load();
    });
    setUploadStep("");
  }

  async function handleBackgroundCheck() {
    await run("Running background check", async () => {
      await api.runDriverBackgroundCheck(token);
      await load();
    });
  }

  if (application === undefined || loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={ACCENT} size="large" />
        {uploadStep !== "" && <Text style={styles.uploadLabel}>{UPLOAD_LABELS[uploadStep]}</Text>}
      </View>
    );
  }

  if (application) {
    return (
      <>
      <Celebration visible={celebrate} onDone={() => setCelebrate(false)} message="Application submitted!" accent={GREEN} />
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Text style={styles.heading}>Onboarding Status</Text>

        <FadeSlideIn index={0}>
          <SectionLabel line>Verification</SectionLabel>
          <Card unpadded style={styles.card}>
            <StatusRow label="OCR Verification" value={application.ocr_status} />
            <StatusRow label="Selfie Match" value={application.selfie_status} />
            <StatusRow label="Background Check" value={application.background_check_status} />
            <StatusRow label="Approval" value={application.approval_status} last={!application.referral_code} />
            {application.referral_code && (
              <StatusRow label="Referral Code" value={application.referral_code} plain last />
            )}
          </Card>
        </FadeSlideIn>

        {application.admin_note && (
          <FadeSlideIn index={1}>
            <Card accent={colors.warning} style={styles.noteCard}>
              <SectionLabel color={colors.warning}>Admin Note</SectionLabel>
              <Text style={styles.noteText}>{application.admin_note}</Text>
            </Card>
          </FadeSlideIn>
        )}

        {application.background_check_status === "pending" && (
          <FadeSlideIn index={2}>
            <Button title="Run Background Check" accent={ACCENT} haptic="medium" onPress={handleBackgroundCheck} containerStyle={{ marginTop: 8 }} />
          </FadeSlideIn>
        )}
      </ScrollView>
      </>
    );
  }

  // Form progress: name + aadhaar digits + 3 documents
  const steps = [
    fullName.trim().length >= 3,
    aadhaarLast4.length === 4,
    !!aadhaarFront,
    !!aadhaarBack,
    !!selfie,
  ];
  const done = steps.filter(Boolean).length;
  const total = steps.length;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.heading}>Driver Onboarding</Text>

      {/* Step progress */}
      <View style={styles.progressHeader}>
        <Text style={styles.progressLabel}>Step {Math.min(done + 1, total)} of {total}</Text>
        <Text style={styles.progressPct}>{Math.round((done / total) * 100)}%</Text>
      </View>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${Math.max((done / total) * 100, 4)}%` }]} />
      </View>

      <Field label="Full Name" value={fullName} onChangeText={setFullName} placeholder="As on Aadhaar" maxLength={80} autoCorrect={false} />
      <Field label="Aadhaar Last 4 Digits" value={aadhaarLast4} onChangeText={v => setAadhaarLast4(v.replace(/\D/g, ""))} placeholder="XXXX" keyboardType="number-pad" maxLength={4} />
      <Field label="Bank Account Last 4 (optional)" value={bankLast4} onChangeText={v => setBankLast4(v.replace(/\D/g, ""))} placeholder="XXXX" keyboardType="number-pad" maxLength={4} />
      <Field label="UPI ID (optional)" value={upiId} onChangeText={setUpiId} placeholder="name@upi" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
      <Field label="Referral Code (optional)" value={referralCode} onChangeText={v => setReferralCode(v.toUpperCase().replace(/[^A-Z0-9]/g, ""))} placeholder="AMBRXXXX" maxLength={12} autoCapitalize="characters" />

      <SectionLabel line style={{ marginTop: 8 }}>Documents</SectionLabel>
      <ImagePickerRow label="Aadhaar Front" uri={aadhaarFront} onPress={() => pickImage(setAadhaarFront)} />
      <ImagePickerRow label="Aadhaar Back" uri={aadhaarBack} onPress={() => pickImage(setAadhaarBack)} />
      <ImagePickerRow label="Selfie" uri={selfie} onPress={() => pickImage(setSelfie)} />

      {uploadStep !== "" && (
        <View style={styles.progressRow}>
          <ActivityIndicator color={ACCENT} size="small" />
          <Text style={styles.uploadLabel}>{UPLOAD_LABELS[uploadStep]}</Text>
        </View>
      )}

      <Button title="Submit Application" accent={ACCENT} haptic="medium" size="lg" onPress={handleSubmit} containerStyle={{ marginTop: 16 }} />
    </ScrollView>
  );
}

function Field({ label, ...props }: { label: string } & React.ComponentProps<typeof TextInput>) {
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} placeholderTextColor={colors.muted} {...props} />
    </>
  );
}

function ImagePickerRow({ label, uri, onPress }: { label: string; uri: string | null; onPress: () => void }) {
  const filled = !!uri;
  return (
    <PressableScale
      haptic="light"
      scaleTo={0.98}
      style={[styles.pickerRow, filled ? styles.pickerRowDone : styles.pickerRowEmpty]}
      onPress={onPress}
    >
      <View style={[styles.pickerIcon, filled ? styles.pickerIconDone : styles.pickerIconEmpty]}>
        <Ionicons
          name={filled ? "checkmark" : "cloud-upload-outline"}
          size={16}
          color={filled ? GREEN : TEXT2}
        />
      </View>
      <Text style={styles.pickerLabel}>{label}</Text>
      <Text style={[styles.pickerStatus, filled ? styles.pickerDone : styles.pickerPending]}>
        {filled ? "Selected" : "Tap to select"}
      </Text>
    </PressableScale>
  );
}

function StatusRow({ label, value, plain, last }: { label: string; value: string; plain?: boolean; last?: boolean }) {
  return (
    <View style={[styles.statusRow, last && { borderBottomWidth: 0 }]}>
      <Text style={styles.statusLabel}>{label}</Text>
      {plain
        ? <Text style={styles.statusValue}>{titleCase(value)}</Text>
        : <Badge status={value} dot />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, paddingBottom: 40 },
  centered: { flex: 1, backgroundColor: colors.bg, justifyContent: "center", alignItems: "center" },
  heading: { ...t.title, marginBottom: 20 },
  // Step progress
  progressHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  progressLabel: { ...t.label, color: ACCENT },
  progressPct: { color: TEXT2, fontSize: 11, fontWeight: "700", fontVariant: ["tabular-nums"] },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: colors.card, marginBottom: 20, overflow: "hidden" },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: ACCENT },
  label: { ...t.label, fontSize: 11, letterSpacing: 0.8, marginBottom: 6 },
  input: {
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    borderWidth: 1,
    borderColor: colors.borderLight,
    marginBottom: 14,
  },
  pickerRow: {
    borderRadius: radius.md,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1.5,
    marginBottom: 10,
  },
  pickerRowEmpty: { backgroundColor: colors.inset, borderColor: colors.borderStrong, borderStyle: "dashed" },
  pickerRowDone: { backgroundColor: alpha(GREEN, "0D"), borderColor: alpha(GREEN, "50") },
  pickerIcon: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  pickerIconEmpty: { backgroundColor: colors.card, borderColor: colors.borderLight },
  pickerIconDone: { backgroundColor: alpha(GREEN, "1A"), borderColor: alpha(GREEN, "50") },
  pickerLabel: { color: colors.text, fontSize: 14, fontWeight: "600", flex: 1 },
  pickerStatus: { fontSize: 13 },
  pickerDone: { color: GREEN, fontWeight: "700" },
  pickerPending: { color: colors.muted },
  progressRow: { flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 12 },
  uploadLabel: { color: TEXT2, fontSize: 13, marginTop: 8 },
  card: { marginBottom: 16, paddingHorizontal: 16, overflow: "hidden" },
  statusRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.borderLight },
  statusLabel: { color: colors.text, fontSize: 14 },
  statusValue: { color: TEXT2, fontSize: 13, fontWeight: "600" },
  noteCard: { marginBottom: 16 },
  noteText: { color: colors.text, fontSize: 14, lineHeight: 20 },
});

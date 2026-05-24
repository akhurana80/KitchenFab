import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { DriverOnboardingApplication } from "../../types";
import { titleCase, useOperation } from "../../utils";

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
        <ActivityIndicator color="#E23744" size="large" />
        {uploadStep !== "" && <Text style={styles.uploadLabel}>{UPLOAD_LABELS[uploadStep]}</Text>}
      </View>
    );
  }

  if (application) {
    const statusColor = (s: string) =>
      s === "approved" ? "#22c55e" : s === "rejected" ? "#ef4444" : "#f59e0b";

    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Text style={styles.heading}>Onboarding Status</Text>

        <View style={styles.card}>
          <StatusRow label="OCR Verification" value={application.ocr_status} color={statusColor(application.ocr_status)} />
          <StatusRow label="Selfie Match" value={application.selfie_status} color={statusColor(application.selfie_status)} />
          <StatusRow label="Background Check" value={application.background_check_status} color={statusColor(application.background_check_status)} />
          <StatusRow label="Approval" value={application.approval_status} color={statusColor(application.approval_status)} />
          {application.referral_code && (
            <StatusRow label="Referral Code" value={application.referral_code} color="#888" />
          )}
        </View>

        {application.admin_note && (
          <View style={styles.noteCard}>
            <Text style={styles.noteLabel}>Admin Note</Text>
            <Text style={styles.noteText}>{application.admin_note}</Text>
          </View>
        )}

        {application.background_check_status === "pending" && (
          <Pressable style={styles.submitBtn} onPress={handleBackgroundCheck}>
            <Text style={styles.submitBtnText}>Run Background Check</Text>
          </Pressable>
        )}
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.heading}>Driver Onboarding</Text>

      <Field label="Full Name" value={fullName} onChangeText={setFullName} placeholder="As on Aadhaar" maxLength={80} autoCorrect={false} />
      <Field label="Aadhaar Last 4 Digits" value={aadhaarLast4} onChangeText={v => setAadhaarLast4(v.replace(/\D/g, ""))} placeholder="XXXX" keyboardType="number-pad" maxLength={4} />
      <Field label="Bank Account Last 4 (optional)" value={bankLast4} onChangeText={v => setBankLast4(v.replace(/\D/g, ""))} placeholder="XXXX" keyboardType="number-pad" maxLength={4} />
      <Field label="UPI ID (optional)" value={upiId} onChangeText={setUpiId} placeholder="name@upi" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
      <Field label="Referral Code (optional)" value={referralCode} onChangeText={v => setReferralCode(v.toUpperCase().replace(/[^A-Z0-9]/g, ""))} placeholder="AMBRXXXX" maxLength={12} autoCapitalize="characters" />

      <Text style={styles.label}>Documents</Text>
      <ImagePickerRow label="Aadhaar Front" uri={aadhaarFront} onPress={() => pickImage(setAadhaarFront)} />
      <ImagePickerRow label="Aadhaar Back" uri={aadhaarBack} onPress={() => pickImage(setAadhaarBack)} />
      <ImagePickerRow label="Selfie" uri={selfie} onPress={() => pickImage(setSelfie)} />

      {uploadStep !== "" && (
        <View style={styles.progressRow}>
          <ActivityIndicator color="#E23744" size="small" />
          <Text style={styles.uploadLabel}>{UPLOAD_LABELS[uploadStep]}</Text>
        </View>
      )}

      <Pressable style={styles.submitBtn} onPress={handleSubmit}>
        <Text style={styles.submitBtnText}>Submit Application</Text>
      </Pressable>
    </ScrollView>
  );
}

function Field({ label, ...props }: { label: string } & React.ComponentProps<typeof TextInput>) {
  return (
    <>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} placeholderTextColor="#555" {...props} />
    </>
  );
}

function ImagePickerRow({ label, uri, onPress }: { label: string; uri: string | null; onPress: () => void }) {
  return (
    <Pressable style={styles.pickerRow} onPress={onPress}>
      <Text style={styles.pickerLabel}>{label}</Text>
      <Text style={[styles.pickerStatus, uri ? styles.pickerDone : styles.pickerPending]}>
        {uri ? "✓ Selected" : "Tap to select"}
      </Text>
    </Pressable>
  );
}

function StatusRow({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={styles.statusRow}>
      <Text style={styles.statusLabel}>{label}</Text>
      <View style={[styles.badge, { backgroundColor: color }]}>
        <Text style={styles.badgeText}>{titleCase(value)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f0f0f" },
  content: { padding: 16, paddingBottom: 40 },
  centered: { flex: 1, backgroundColor: "#0f0f0f", justifyContent: "center", alignItems: "center" },
  heading: { color: "#fff", fontSize: 22, fontWeight: "800", marginBottom: 20 },
  label: { color: "#aaa", fontSize: 13, marginBottom: 6 },
  input: {
    backgroundColor: "#1a1a1a",
    color: "#fff",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    borderWidth: 1,
    borderColor: "#2a2a2a",
    marginBottom: 14,
  },
  pickerRow: {
    backgroundColor: "#1a1a1a",
    borderRadius: 8,
    padding: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#2a2a2a",
    marginBottom: 10,
  },
  pickerLabel: { color: "#ccc", fontSize: 14 },
  pickerStatus: { fontSize: 13 },
  pickerDone: { color: "#22c55e" },
  pickerPending: { color: "#666" },
  progressRow: { flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 12 },
  uploadLabel: { color: "#aaa", fontSize: 13, marginTop: 8 },
  submitBtn: {
    backgroundColor: "#E23744",
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 16,
  },
  submitBtnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  card: {
    backgroundColor: "#1a1a1a",
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  statusRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#2a2a2a" },
  statusLabel: { color: "#ccc", fontSize: 14 },
  badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "600" },
  noteCard: { backgroundColor: "#1a1a1a", borderRadius: 10, padding: 14, marginBottom: 16, borderWidth: 1, borderColor: "#2a2a2a" },
  noteLabel: { color: "#888", fontSize: 12, marginBottom: 4 },
  noteText: { color: "#ccc", fontSize: 14 },
});

import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { Role } from "../../types";

const ROLE_OPTIONS: Role[] = ["customer", "driver", "restaurant", "admin", "super_admin", "delivery_admin"];

export function LoginScreen() {
  const { setRole, saveToken } = useAuth();

  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [selectedRole, setSelectedRole] = useState<Role>("customer");
  const [googleIdToken, setGoogleIdToken] = useState("");
  const [loading, setLoading] = useState(false);

  async function run<T>(label: string, work: () => Promise<T>): Promise<T | null> {
    setLoading(true);
    try {
      return await work();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unexpected error.";
      Alert.alert(label + " failed", message);
      return null;
    } finally {
      setLoading(false);
    }
  }

  function validatePhone(p: string): string | null {
    const digits = p.replace(/\D/g, "");
    if (!digits) return "Phone number is required.";
    if (digits.length < 10) return "Enter a valid 10-digit phone number.";
    if (digits.length > 12) return "Phone number is too long.";
    return null;
  }

  function validateOtp(o: string): string | null {
    const digits = o.replace(/\D/g, "");
    if (!digits) return "OTP is required.";
    if (digits.length !== 6) return "OTP must be exactly 6 digits.";
    return null;
  }

  async function handleRequestOtp() {
    const err = validatePhone(phone);
    if (err) { Alert.alert("Invalid phone number", err); return; }
    const response = await run("Sending OTP", () => api.requestOtp(phone));
    if (response != null) {
      setOtpSent(true);
      if (__DEV__ && typeof response === "object" && "devCode" in response && response.devCode) {
        setOtp(String(response.devCode));
      }
    }
  }

  async function handleVerifyOtp() {
    const phoneErr = validatePhone(phone);
    if (phoneErr) { Alert.alert("Invalid phone number", phoneErr); return; }
    const otpErr = validateOtp(otp);
    if (otpErr) { Alert.alert("Invalid OTP", otpErr); return; }
    const response = await run("Verifying OTP", () => api.verifyOtp(phone, otp, selectedRole));
    if (response && typeof response === "object" && "token" in response) {
      const r = response as { token: string; refreshToken?: string; user?: { role?: string } };
      const userRole = r.user?.role as Role | undefined;
      if (userRole && ROLE_OPTIONS.includes(userRole)) setRole(userRole);
      else setRole(selectedRole);
      await saveToken(r.token, r.refreshToken);
    }
  }

  async function handleGoogleLogin() {
    if (!googleIdToken.trim()) {
      Alert.alert("Token required", "Paste a Google ID token to sign in with Google.");
      return;
    }
    const response = await run("Google login", () => api.googleLogin(googleIdToken, selectedRole));
    if (response && typeof response === "object" && "token" in response) {
      const r = response as { token: string; refreshToken?: string };
      setRole(selectedRole);
      await saveToken(r.token, r.refreshToken);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>AmberKitchen</Text>
        <Text style={styles.subtitle}>Sign in to continue</Text>

        <Text style={styles.label}>Role</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.roleRow}>
          {ROLE_OPTIONS.map(r => (
            <Pressable
              key={r}
              style={[styles.roleChip, selectedRole === r && styles.roleChipActive]}
              onPress={() => setSelectedRole(r)}
            >
              <Text style={[styles.roleChipText, selectedRole === r && styles.roleChipTextActive]}>
                {r}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        <Text style={styles.label}>Phone</Text>
        <TextInput
          style={styles.input}
          value={phone}
          onChangeText={setPhone}
          placeholder="+91 XXXXXXXXXX"
          placeholderTextColor="#666"
          keyboardType="phone-pad"
          autoComplete="tel"
        />

        {otpSent && (
          <>
            <Text style={styles.label}>OTP</Text>
            <TextInput
              style={styles.input}
              value={otp}
              onChangeText={setOtp}
              placeholder="6-digit code"
              placeholderTextColor="#666"
              keyboardType="number-pad"
              maxLength={6}
            />
          </>
        )}

        {loading ? (
          <ActivityIndicator color="#E23744" style={{ marginTop: 16 }} />
        ) : (
          <>
            {!otpSent ? (
              <Pressable style={styles.btn} onPress={handleRequestOtp}>
                <Text style={styles.btnText}>Send OTP</Text>
              </Pressable>
            ) : (
              <>
                <Pressable style={styles.btn} onPress={handleVerifyOtp}>
                  <Text style={styles.btnText}>Verify OTP</Text>
                </Pressable>
                <Pressable style={styles.linkBtn} onPress={() => setOtpSent(false)}>
                  <Text style={styles.linkText}>Resend OTP</Text>
                </Pressable>
              </>
            )}
          </>
        )}

        <Text style={[styles.label, { marginTop: 32 }]}>Google ID Token (optional)</Text>
        <TextInput
          style={[styles.input, { height: 72 }]}
          value={googleIdToken}
          onChangeText={setGoogleIdToken}
          placeholder="Paste Google ID token"
          placeholderTextColor="#666"
          multiline
        />
        <Pressable style={[styles.btn, styles.btnSecondary]} onPress={handleGoogleLogin}>
          <Text style={styles.btnText}>Sign in with Google</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: "#0f0f0f" },
  container: { padding: 24, paddingTop: 80 },
  title: { color: "#E23744", fontSize: 28, fontWeight: "bold", marginBottom: 4 },
  subtitle: { color: "#aaa", fontSize: 15, marginBottom: 32 },
  label: { color: "#ccc", fontSize: 13, marginBottom: 6 },
  input: {
    backgroundColor: "#1a1a1a",
    color: "#fff",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#333",
  },
  roleRow: { marginBottom: 16 },
  roleChip: {
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "#444",
    marginRight: 8,
  },
  roleChipActive: { backgroundColor: "#E23744", borderColor: "#E23744" },
  roleChipText: { color: "#aaa", fontSize: 13 },
  roleChipTextActive: { color: "#fff", fontWeight: "600" },
  btn: {
    backgroundColor: "#E23744",
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: "center",
    marginBottom: 12,
  },
  btnSecondary: { backgroundColor: "#333" },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  linkBtn: { alignItems: "center", marginBottom: 12 },
  linkText: { color: "#E23744", fontSize: 14 },
});

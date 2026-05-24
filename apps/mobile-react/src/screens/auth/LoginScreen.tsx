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

const ROLE_OPTIONS: Role[] = ["driver", "restaurant", "admin", "super_admin", "delivery_admin"];

function digitsOnly(v: string) { return v.replace(/\D/g, ""); }

function validatePhone(phone: string): string | null {
  const d = digitsOnly(phone);
  if (!d) return "Phone number is required";
  if (d.length < 10) return "Enter a valid 10-digit number";
  return null;
}

function FieldError({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return <Text style={styles.fieldError}>{msg}</Text>;
}

export function LoginScreen() {
  const { setRole, saveToken } = useAuth();

  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [selectedRole, setSelectedRole] = useState<Role>("restaurant");
  const [googleIdToken, setGoogleIdToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);

  function handlePhoneChange(raw: string) {
    const digits = digitsOnly(raw);
    setPhone(digits);
    if (phoneError) setPhoneError(validatePhone(digits));
  }

  async function run<T>(label: string, work: () => Promise<T>): Promise<T | null> {
    setLoading(true);
    try { return await work(); }
    catch (err) {
      Alert.alert(label + " failed", err instanceof Error ? err.message : "Unexpected error.");
      return null;
    }
    finally { setLoading(false); }
  }

  async function handleRequestOtp() {
    const err = validatePhone(phone);
    if (err) { setPhoneError(err); return; }
    setPhoneError(null);
    const response = await run("Sending OTP", () => api.requestOtp(phone));
    if (response != null) {
      setOtpSent(true);
      if (__DEV__ && typeof response === "object" && "devCode" in response && response.devCode) {
        setOtp(String(response.devCode));
      }
    }
  }

  async function handleVerifyOtp() {
    const err = validatePhone(phone);
    if (err) { setPhoneError(err); return; }
    setPhoneError(null);
    if (otp.length !== 6) { Alert.alert("Invalid OTP", "OTP must be exactly 6 digits."); return; }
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
        <Text style={styles.title}>MyKitchen Ops</Text>
        <Text style={styles.subtitle}>Staff sign-in</Text>

        <Text style={styles.label}>Role</Text>
        <View style={styles.roleRow}>
          {ROLE_OPTIONS.map(r => (
            <Pressable
              key={r}
              style={[styles.roleChip, selectedRole === r && styles.roleChipActive]}
              onPress={() => setSelectedRole(r)}
            >
              <Text style={[styles.roleChipText, selectedRole === r && styles.roleChipTextActive]}>
                {r.replace(/_/g, " ")}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Phone number</Text>
        <View style={[styles.inputRow, phoneError && styles.inputRowError]}>
          <Text style={styles.countryCode}>+91</Text>
          <TextInput
            style={styles.phoneInput}
            value={phone}
            onChangeText={handlePhoneChange}
            placeholder="9999000002"
            placeholderTextColor="#555"
            keyboardType="number-pad"
            maxLength={10}
            autoComplete="tel"
            returnKeyType="done"
            onSubmitEditing={handleRequestOtp}
          />
          {phone.length > 0 && (
            <Text style={styles.phoneCount}>{phone.length}/10</Text>
          )}
        </View>
        <FieldError msg={phoneError} />

        {otpSent && (
          <>
            <Text style={[styles.label, { marginTop: 12 }]}>OTP</Text>
            <TextInput
              style={styles.input}
              value={otp}
              onChangeText={v => setOtp(digitsOnly(v))}
              placeholder="6-digit code"
              placeholderTextColor="#555"
              keyboardType="number-pad"
              maxLength={6}
              returnKeyType="done"
              onSubmitEditing={handleVerifyOtp}
            />
            {__DEV__ && otp.length > 0 && (
              <Text style={styles.devHint}>Dev: OTP auto-filled</Text>
            )}
          </>
        )}

        {loading ? (
          <ActivityIndicator color="#FF3B30" style={{ marginTop: 20 }} />
        ) : (
          <>
            {!otpSent ? (
              <Pressable
                style={[styles.btn, phone.length < 10 && styles.btnDisabled]}
                onPress={handleRequestOtp}
                disabled={phone.length < 10}
              >
                <Text style={styles.btnText}>Send OTP</Text>
              </Pressable>
            ) : (
              <>
                <Pressable
                  style={[styles.btn, otp.length !== 6 && styles.btnDisabled]}
                  onPress={handleVerifyOtp}
                  disabled={otp.length !== 6}
                >
                  <Text style={styles.btnText}>Verify OTP</Text>
                </Pressable>
                <Pressable style={styles.linkBtn} onPress={() => { setOtpSent(false); setOtp(""); }}>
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
          placeholderTextColor="#555"
          multiline
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Pressable style={[styles.btn, styles.btnSecondary]} onPress={handleGoogleLogin}>
          <Text style={styles.btnText}>Sign in with Google</Text>
        </Pressable>

        <Text style={styles.hint}>
          Demo: 9999000002 (restaurant) · 9999000003 (driver) · 9999000004 (admin)
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: "#0A0A0A" },
  container: { padding: 24, paddingTop: 72 },
  title: { color: "#FF3B30", fontSize: 28, fontWeight: "800", marginBottom: 4, letterSpacing: -0.5 },
  subtitle: { color: "#8E8E93", fontSize: 15, marginBottom: 32 },
  label: { color: "#8E8E93", fontSize: 12, fontWeight: "600", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.6 },
  roleRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 20 },
  roleChip: { borderRadius: 20, paddingHorizontal: 14, paddingVertical: 7, borderWidth: 1, borderColor: "#333" },
  roleChipActive: { backgroundColor: "#FF3B30", borderColor: "#FF3B30" },
  roleChipText: { color: "#8E8E93", fontSize: 12 },
  roleChipTextActive: { color: "#fff", fontWeight: "700" },

  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#141414",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#2a2a2a",
    paddingHorizontal: 14,
    marginBottom: 4,
  },
  inputRowError: { borderColor: "#FF3B30" },
  countryCode: { color: "#8E8E93", fontSize: 15, marginRight: 8, fontWeight: "600" },
  phoneInput: { flex: 1, color: "#fff", fontSize: 15, paddingVertical: 13 },
  phoneCount: { color: "#48484A", fontSize: 11 },
  fieldError: { color: "#FF3B30", fontSize: 12, marginBottom: 8, marginTop: 2 },

  input: {
    backgroundColor: "#141414",
    color: "#fff",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: "#2a2a2a",
  },
  devHint: { color: "#34C759", fontSize: 11, marginBottom: 8 },
  btn: {
    backgroundColor: "#FF3B30",
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 12,
    marginBottom: 8,
  },
  btnDisabled: { backgroundColor: "#3a1a18" },
  btnSecondary: { backgroundColor: "#1E1E1E" },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  linkBtn: { alignItems: "center", paddingVertical: 10, marginBottom: 4 },
  linkText: { color: "#FF3B30", fontSize: 14 },
  hint: { color: "#48484A", fontSize: 11, textAlign: "center", marginTop: 32, lineHeight: 18 },
});

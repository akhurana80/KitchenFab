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

const ROLE_META: Record<Role, { icon: string; label: string; desc: string; color: string }> = {
  customer:   { icon: "🛒", label: "Customer",       desc: "Order food",                color: "#E23744" },
  restaurant: { icon: "🍳", label: "Restaurant",     desc: "Manage orders & menu",      color: "#FF9F0A" },
  driver:     { icon: "🛵", label: "Driver",         desc: "Accept & deliver orders",   color: "#34C759" },
  admin:      { icon: "🛡️", label: "Admin",          desc: "Platform oversight",        color: "#0A84FF" },
  super_admin:{ icon: "⚡", label: "Super Admin",    desc: "Full platform control",     color: "#BF5AF2" },
  delivery_admin: { icon: "📍", label: "Fleet Admin", desc: "Manage driver fleet",      color: "#FF6B35" },
};

function digitsOnly(v: string) { return v.replace(/\D/g, ""); }

function validatePhone(phone: string): string | null {
  if (!phone) return "Phone number is required";
  if (phone.length < 10) return "Enter a valid 10-digit number";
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
  const [showGoogle, setShowGoogle] = useState(false);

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
      Alert.alert("Token required", "Paste a Google ID token.");
      return;
    }
    const response = await run("Google login", () => api.googleLogin(googleIdToken, selectedRole));
    if (response && typeof response === "object" && "token" in response) {
      const r = response as { token: string; refreshToken?: string };
      setRole(selectedRole);
      await saveToken(r.token, r.refreshToken);
    }
  }

  const meta = ROLE_META[selectedRole];

  // Primary roles: restaurant + driver; Staff roles: admin, super_admin, delivery_admin
  const primaryRoles: Role[] = ["restaurant", "driver"];
  const staffRoles: Role[] = ["admin", "super_admin", "delivery_admin"];

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">

        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>MyKitchen</Text>
          <View style={styles.opsBadge}><Text style={styles.opsBadgeText}>OPS</Text></View>
        </View>
        <Text style={styles.subtitle}>Operations platform · Staff sign-in</Text>

        {/* Role selector */}
        <Text style={styles.sectionLabel}>I am a</Text>

        {/* Primary role cards */}
        <View style={styles.primaryRow}>
          {primaryRoles.map(r => {
            const m = ROLE_META[r];
            const active = selectedRole === r;
            return (
              <Pressable
                key={r}
                style={[styles.primaryCard, active && { borderColor: m.color, backgroundColor: m.color + "12" }]}
                onPress={() => setSelectedRole(r)}
              >
                <Text style={styles.roleIcon}>{m.icon}</Text>
                <Text style={[styles.roleLabel, active && { color: m.color }]}>{m.label}</Text>
                <Text style={styles.roleDesc}>{m.desc}</Text>
                {active && <View style={[styles.activeBar, { backgroundColor: m.color }]} />}
              </Pressable>
            );
          })}
        </View>

        {/* Staff roles */}
        <Text style={[styles.sectionLabel, { marginTop: 8 }]}>Staff / Admin</Text>
        <View style={styles.staffRow}>
          {staffRoles.map(r => {
            const m = ROLE_META[r];
            const active = selectedRole === r;
            return (
              <Pressable
                key={r}
                style={[styles.staffChip, active && { borderColor: m.color, backgroundColor: m.color + "15" }]}
                onPress={() => setSelectedRole(r)}
              >
                <Text style={styles.staffIcon}>{m.icon}</Text>
                <Text style={[styles.staffLabel, active && { color: m.color }]}>{m.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Selected role summary */}
        <View style={[styles.selectedBanner, { borderLeftColor: meta.color }]}>
          <Text style={[styles.selectedBannerText, { color: meta.color }]}>
            {meta.icon}  Signing in as <Text style={{ fontWeight: "800" }}>{meta.label}</Text> · {meta.desc}
          </Text>
        </View>

        {/* Phone */}
        <Text style={[styles.sectionLabel, { marginTop: 20 }]}>Phone number</Text>
        <View style={[styles.inputRow, phoneError && styles.inputRowError]}>
          <Text style={styles.countryCode}>+91</Text>
          <TextInput
            style={styles.phoneInput}
            value={phone}
            onChangeText={handlePhoneChange}
            placeholder="10-digit mobile number"
            placeholderTextColor="#555"
            keyboardType="number-pad"
            maxLength={10}
            autoComplete="tel"
            returnKeyType="done"
            onSubmitEditing={handleRequestOtp}
          />
          {phone.length > 0 && (
            <Text style={[styles.phoneCount, phone.length === 10 && { color: "#34C759" }]}>
              {phone.length}/10
            </Text>
          )}
        </View>
        <FieldError msg={phoneError} />

        {/* OTP */}
        {otpSent && (
          <>
            <Text style={[styles.sectionLabel, { marginTop: 12 }]}>OTP</Text>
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
              <Text style={styles.devHint}>Dev mode: OTP auto-filled</Text>
            )}
          </>
        )}

        {/* Actions */}
        {loading ? (
          <ActivityIndicator color="#FF3B30" style={{ marginTop: 24 }} />
        ) : !otpSent ? (
          <Pressable
            style={[styles.btn, { backgroundColor: meta.color }, phone.length < 10 && styles.btnDisabled]}
            onPress={handleRequestOtp}
            disabled={phone.length < 10}
          >
            <Text style={styles.btnText}>Send OTP →</Text>
          </Pressable>
        ) : (
          <>
            <Pressable
              style={[styles.btn, { backgroundColor: meta.color }, otp.length !== 6 && styles.btnDisabled]}
              onPress={handleVerifyOtp}
              disabled={otp.length !== 6}
            >
              <Text style={styles.btnText}>Verify & Sign In</Text>
            </Pressable>
            <Pressable style={styles.linkBtn} onPress={() => { setOtpSent(false); setOtp(""); }}>
              <Text style={styles.linkText}>← Resend OTP</Text>
            </Pressable>
          </>
        )}

        {/* Google (collapsed) */}
        <Pressable style={styles.googleToggle} onPress={() => setShowGoogle(v => !v)}>
          <Text style={styles.googleToggleText}>{showGoogle ? "− Hide" : "Sign in with Google ID token"}</Text>
        </Pressable>
        {showGoogle && (
          <>
            <TextInput
              style={[styles.input, { height: 72, marginTop: 8 }]}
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
          </>
        )}

        <Text style={styles.hint}>
          Demo: 9999000002 · Restaurant  ·  9999000003 · Driver  ·  9999000004 · Admin
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: "#0A0A0A" },
  container: { padding: 24, paddingTop: 64, paddingBottom: 48 },

  header: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6 },
  title: { color: "#fff", fontSize: 30, fontWeight: "800", letterSpacing: -1 },
  opsBadge: { backgroundColor: "#FF3B30", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, marginTop: 2 },
  opsBadgeText: { color: "#fff", fontSize: 11, fontWeight: "800", letterSpacing: 1.5 },
  subtitle: { color: "#48484A", fontSize: 13, marginBottom: 28 },

  sectionLabel: { color: "#8E8E93", fontSize: 11, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1, marginBottom: 10 },

  // Primary role cards (2-up)
  primaryRow: { flexDirection: "row", gap: 10, marginBottom: 10 },
  primaryCard: {
    flex: 1,
    backgroundColor: "#141414",
    borderRadius: 14,
    padding: 16,
    borderWidth: 1.5,
    borderColor: "#1E1E1E",
    alignItems: "center",
    position: "relative",
    overflow: "hidden",
  },
  roleIcon: { fontSize: 28, marginBottom: 6 },
  roleLabel: { color: "#fff", fontSize: 15, fontWeight: "700", marginBottom: 2 },
  roleDesc: { color: "#48484A", fontSize: 11, textAlign: "center" },
  activeBar: { position: "absolute", bottom: 0, left: 0, right: 0, height: 3 },

  // Staff chips (3-up)
  staffRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  staffChip: {
    flex: 1,
    backgroundColor: "#141414",
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderWidth: 1.5,
    borderColor: "#1E1E1E",
    alignItems: "center",
    gap: 4,
  },
  staffIcon: { fontSize: 16 },
  staffLabel: { color: "#8E8E93", fontSize: 11, fontWeight: "600", textAlign: "center" },

  // Selected summary
  selectedBanner: {
    backgroundColor: "#141414",
    borderRadius: 10,
    padding: 12,
    borderLeftWidth: 3,
    borderLeftColor: "#FF3B30",
    marginBottom: 4,
  },
  selectedBannerText: { fontSize: 13, fontWeight: "600" },

  // Phone input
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
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 16,
    marginBottom: 4,
  },
  btnDisabled: { opacity: 0.35 },
  btnSecondary: { backgroundColor: "#1E1E1E" },
  btnText: { color: "#fff", fontWeight: "800", fontSize: 15, letterSpacing: 0.3 },

  linkBtn: { alignItems: "center", paddingVertical: 12 },
  linkText: { color: "#8E8E93", fontSize: 14 },

  googleToggle: { alignItems: "center", paddingVertical: 14, marginTop: 8 },
  googleToggleText: { color: "#48484A", fontSize: 13 },

  hint: { color: "#2a2a2a", fontSize: 11, textAlign: "center", marginTop: 28, lineHeight: 20 },
});

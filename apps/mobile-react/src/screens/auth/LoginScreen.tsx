import React, { useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { api } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { Role } from "../../types";
import { colors, alpha, spacing, radius, type as t, shadows, accentForRole } from "../../theme";
import { Button, PressableScale, SectionLabel } from "../../components/ui";
import { haptics } from "../../utils/haptics";

const ROLE_OPTIONS: Role[] = ["driver", "restaurant", "admin", "super_admin", "delivery_admin"];

const ROLE_META: Record<Role, { icon: string; label: string; desc: string; color: string }> = {
  customer:   { icon: "🛒", label: "Customer",       desc: "Order food",                color: accentForRole("customer") },
  restaurant: { icon: "🍳", label: "Restaurant",     desc: "Manage orders & menu",      color: accentForRole("restaurant") },
  driver:     { icon: "🛵", label: "Driver",         desc: "Accept & deliver orders",   color: accentForRole("driver") },
  admin:      { icon: "🛡️", label: "Admin",          desc: "Platform oversight",        color: accentForRole("admin") },
  super_admin:{ icon: "⚡", label: "Super Admin",    desc: "Full platform control",     color: accentForRole("super_admin") },
  delivery_admin: { icon: "📍", label: "Fleet Admin", desc: "Manage driver fleet",      color: accentForRole("delivery_admin") },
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
  const [devCode, setDevCode] = useState<string | null>(null);
  const [phoneFocused, setPhoneFocused] = useState(false);
  const [otpFocused, setOtpFocused] = useState(false);

  function handlePhoneChange(raw: string) {
    const digits = digitsOnly(raw);
    setPhone(digits);
    if (phoneError) setPhoneError(validatePhone(digits));
  }

  function handleSelectRole(r: Role) {
    if (r !== selectedRole) haptics.selection();
    setSelectedRole(r);
  }

  async function run<T>(label: string, work: () => Promise<T>): Promise<T | null> {
    setLoading(true);
    try { return await work(); }
    catch (err) {
      haptics.error();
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
      if (response.devCode) setDevCode(response.devCode);
      setOtpSent(true);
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

      // Phone exists with a different role — block login without revealing the actual role
      if (userRole && userRole !== selectedRole) {
        Alert.alert(
          "Incorrect role selected",
          "The role you selected does not match this number. Please select the correct role and try again.",
          [{ text: "OK" }]
        );
        setOtp("");
        setOtpSent(false);
        return;
      }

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
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">

        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>KREW</Text>
          <Text style={{ fontSize: 28 }}>⚙️</Text>
        </View>
        <Text style={styles.subtitle}>Operations platform · Staff sign-in</Text>

        {/* Role selector */}
        <SectionLabel>I am a</SectionLabel>

        {/* Primary role cards */}
        <View style={styles.primaryRow}>
          {primaryRoles.map(r => {
            const m = ROLE_META[r];
            const active = selectedRole === r;
            return (
              <PressableScale
                key={r}
                containerStyle={styles.flexOne}
                style={[
                  styles.primaryCard,
                  active && {
                    borderColor: m.color,
                    backgroundColor: alpha(m.color, "14"),
                    ...shadows.glow(m.color),
                  },
                ]}
                onPress={() => handleSelectRole(r)}
              >
                <Text style={styles.roleIcon}>{m.icon}</Text>
                <Text style={[styles.roleLabel, active && { color: m.color }]}>{m.label}</Text>
                <Text style={styles.roleDesc}>{m.desc}</Text>
                {active && <View style={[styles.activeBar, { backgroundColor: m.color }]} />}
              </PressableScale>
            );
          })}
        </View>

        {/* Staff roles */}
        <SectionLabel style={{ marginTop: spacing.sm }}>Staff / Admin</SectionLabel>
        <View style={styles.staffRow}>
          {staffRoles.map(r => {
            const m = ROLE_META[r];
            const active = selectedRole === r;
            return (
              <PressableScale
                key={r}
                containerStyle={styles.flexOne}
                style={[
                  styles.staffChip,
                  active && {
                    borderColor: m.color,
                    backgroundColor: alpha(m.color, "14"),
                    ...shadows.glow(m.color),
                  },
                ]}
                onPress={() => handleSelectRole(r)}
              >
                <Text style={styles.staffIcon}>{m.icon}</Text>
                <Text style={[styles.staffLabel, active && { color: m.color }]}>{m.label}</Text>
              </PressableScale>
            );
          })}
        </View>

        {/* Selected role summary */}
        <View style={[styles.selectedBanner, { borderLeftColor: meta.color, backgroundColor: alpha(meta.color, "0D") }]}>
          <Text style={[styles.selectedBannerText, { color: meta.color }]}>
            {meta.icon}  Signing in as <Text style={{ fontWeight: "800" }}>{meta.label}</Text> · {meta.desc}
          </Text>
        </View>

        {/* Phone */}
        <SectionLabel style={{ marginTop: spacing.xl }}>Phone number</SectionLabel>
        <View
          style={[
            styles.inputRow,
            phoneFocused && { borderColor: alpha(meta.color, "AA"), ...shadows.glow(meta.color) },
            phoneError && styles.inputRowError,
          ]}
        >
          <Text style={styles.countryCode}>+91</Text>
          <TextInput
            style={styles.phoneInput}
            value={phone}
            onChangeText={handlePhoneChange}
            onFocus={() => setPhoneFocused(true)}
            onBlur={() => setPhoneFocused(false)}
            placeholder="10-digit mobile number"
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            maxLength={10}
            autoComplete="tel"
            returnKeyType="done"
            onSubmitEditing={handleRequestOtp}
          />
          {phone.length > 0 && (
            <Text style={[styles.phoneCount, phone.length === 10 && { color: colors.success }]}>
              {phone.length}/10
            </Text>
          )}
        </View>
        <FieldError msg={phoneError} />

        {/* OTP */}
        {otpSent && (
          <>
            <SectionLabel style={{ marginTop: spacing.md }}>OTP</SectionLabel>
            <TextInput
              style={[
                styles.input,
                otpFocused && {
                  borderColor: alpha(meta.color, "AA"),
                  ...shadows.glow(meta.color),
                },
              ]}
              value={otp}
              onChangeText={v => setOtp(digitsOnly(v))}
              onFocus={() => setOtpFocused(true)}
              onBlur={() => setOtpFocused(false)}
              placeholder="6-digit code"
              placeholderTextColor={colors.muted}
              keyboardType="number-pad"
              maxLength={6}
              returnKeyType="done"
              onSubmitEditing={handleVerifyOtp}
            />
            {devCode && (
              <View style={styles.devCodeBanner}>
                <Text style={styles.devCodeLabel}>Dev OTP</Text>
                <Text style={styles.devCodeValue}>{devCode}</Text>
              </View>
            )}
          </>
        )}

        {/* Actions */}
        {!otpSent ? (
          <Button
            title="Send OTP →"
            onPress={handleRequestOtp}
            accent={meta.color}
            size="lg"
            loading={loading}
            disabled={phone.length < 10}
            style={styles.submitBtn}
          />
        ) : (
          <>
            <Button
              title="Verify & Sign In"
              onPress={handleVerifyOtp}
              accent={meta.color}
              size="lg"
              loading={loading}
              disabled={otp.length !== 6}
              style={styles.submitBtn}
            />
            <PressableScale haptic="light" style={styles.linkBtn} onPress={() => { setOtpSent(false); setOtp(""); }}>
              <Text style={styles.linkText}>← Resend OTP</Text>
            </PressableScale>
          </>
        )}


      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  container: { padding: spacing.xxl, paddingTop: 64, paddingBottom: 48 },
  flexOne: { flex: 1 },

  header: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6 },
  title: { ...t.hero, fontSize: 30 },
  subtitle: { ...t.sub, color: colors.faint, marginBottom: 28 },

  // Primary role cards (2-up)
  primaryRow: { flexDirection: "row", gap: 10, marginBottom: 10 },
  primaryCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: "center",
    position: "relative",
    overflow: "hidden",
  },
  roleIcon: { fontSize: 28, marginBottom: 6 },
  roleLabel: { color: colors.text, fontSize: 15, fontWeight: "700", marginBottom: 2, letterSpacing: -0.3 },
  roleDesc: { color: colors.faint, fontSize: 11, textAlign: "center" },
  activeBar: { position: "absolute", bottom: 0, left: 0, right: 0, height: 3 },

  // Staff chips (3-up)
  staffRow: { flexDirection: "row", gap: spacing.sm, marginBottom: 14 },
  staffChip: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: "center",
    gap: 4,
  },
  staffIcon: { fontSize: 16 },
  staffLabel: { color: colors.sub, fontSize: 11, fontWeight: "600", textAlign: "center" },

  // Selected summary
  selectedBanner: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderLeftWidth: 3,
    borderLeftColor: colors.danger,
    marginBottom: spacing.xs,
  },
  selectedBannerText: { fontSize: 13, fontWeight: "600" },

  // Phone input
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderLight,
    paddingHorizontal: 14,
    marginBottom: spacing.xs,
  },
  inputRowError: { borderColor: colors.danger },
  countryCode: { color: colors.sub, fontSize: 15, marginRight: spacing.sm, fontWeight: "600" },
  phoneInput: { flex: 1, color: colors.text, fontSize: 15, paddingVertical: 13 },
  phoneCount: { color: colors.faint, fontSize: 11 },
  fieldError: { color: colors.danger, fontSize: 12, marginBottom: spacing.sm, marginTop: spacing.xxs },

  input: {
    backgroundColor: colors.surface,
    color: colors.text,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    marginBottom: spacing.xs,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },

  // Dev OTP banner — tinted info chip with emphasized code
  devCodeBanner: {
    backgroundColor: alpha(colors.info, "14"),
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: alpha(colors.info, "55"),
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginTop: spacing.xs,
    marginBottom: spacing.xs,
  },
  devCodeLabel: { ...t.label, color: colors.info },
  devCodeValue: {
    fontSize: 22,
    fontWeight: "900",
    color: colors.info,
    letterSpacing: 6,
    fontFamily: Platform.OS === "ios" ? "Courier" : "monospace",
  },

  submitBtn: { marginTop: spacing.lg, marginBottom: spacing.xs },

  linkBtn: { alignItems: "center", paddingVertical: spacing.md },
  linkText: { color: colors.sub, fontSize: 14 },
});

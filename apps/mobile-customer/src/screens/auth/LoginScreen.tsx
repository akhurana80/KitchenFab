import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { showToast } from '../../components/Toast';
import { colors, radius, spacing, typography } from '../../theme';

export default function LoginScreen() {
  const { login } = useAuth();
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'phone' | 'otp' | 'name'>('phone');
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [pendingToken, setPendingToken] = useState('');
  const [firstName, setFirstName] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const resendTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const phoneClean = phone.trim().replace(/\s/g, '');
  const phoneValid = phoneClean.length === 10;

  useEffect(() => {
    if (resendIn <= 0) {
      if (resendTimer.current) {
        clearInterval(resendTimer.current);
        resendTimer.current = null;
      }
      return;
    }
    resendTimer.current = setInterval(() => setResendIn(r => r - 1), 1000);
    return () => {
      if (resendTimer.current) clearInterval(resendTimer.current);
    };
  }, [resendIn > 0]);

  async function sendOtp() {
    if (!phoneValid) {
      showToast({ message: 'Enter a valid 10-digit number', type: 'error' });
      return;
    }
    setLoading(true);
    try {
      const res = await api.requestOtp(phoneClean);
      if (res.devCode) setDevCode(res.devCode);
      setStep('otp');
      setResendIn(60);
      showToast({ message: 'OTP sent!', type: 'success' });
    } catch (e) {
      showToast({ message: e instanceof Error ? e.message : 'Failed to send OTP', type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  async function verifyOtp() {
    if (otp.trim().length < 4) {
      showToast({ message: 'Enter the OTP', type: 'error' });
      return;
    }
    setLoading(true);
    try {
      const res = await api.verifyOtp(phoneClean, otp.trim());
      await login(res.token);
    } catch (e) {
      showToast({ message: e instanceof Error ? e.message : 'Invalid OTP', type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  async function saveName() {
    const name = firstName.trim();
    if (!name) {
      showToast({ message: 'Enter your name to continue', type: 'error' });
      return;
    }
    setLoading(true);
    try {
      api.setToken(pendingToken);
      await api.updateProfile({ first_name: name });
      await login(pendingToken);
    } catch {
      await login(pendingToken);
    } finally {
      setLoading(false);
    }
  }

  function handleChangeNumber() {
    setStep('phone');
    setOtp('');
    setResendIn(0);
  }

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.logo}>🔥</Text>
            <Text style={styles.brand}>OG</Text>
            <Text style={styles.tagline}>The original, delivered.</Text>
          </View>

          {/* Card */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              {step === 'phone' ? 'Sign in' : step === 'otp' ? 'Enter OTP' : 'What\'s your name?'}
            </Text>
            <Text style={styles.cardSub}>
              {step === 'phone'
                ? 'Enter your phone number to continue'
                : step === 'otp'
                  ? `Code sent to +91 ${phone}`
                  : 'So restaurants know who to serve 👋'}
            </Text>

            {step === 'name' ? (
              <>
                <TextInput
                  style={styles.nameInput}
                  value={firstName}
                  onChangeText={setFirstName}
                  placeholder="Your first name"
                  placeholderTextColor={colors.textMuted}
                  autoFocus
                  autoCapitalize="words"
                  returnKeyType="done"
                  onSubmitEditing={saveName}
                />
                <Pressable
                  style={[styles.btn, (!firstName.trim() || loading) && styles.btnDisabled]}
                  onPress={saveName}
                  disabled={!firstName.trim() || loading}
                >
                  <Text style={styles.btnText}>{loading ? 'Saving…' : 'Continue'}</Text>
                </Pressable>
              </>
            ) : step === 'phone' ? (
              <>
                <View style={styles.phoneRow}>
                  <View style={styles.countryCode}>
                    <Text style={styles.countryCodeText}>🇮🇳 +91</Text>
                  </View>
                  <TextInput
                    style={styles.phoneInput}
                    value={phone}
                    onChangeText={setPhone}
                    placeholder="98765 43210"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="phone-pad"
                    autoFocus
                    maxLength={10}
                  />
                </View>
                {phone.length > 0 && !phoneValid && (
                  <Text style={styles.validationHint}>Enter a 10-digit number</Text>
                )}
                <Pressable
                  style={[styles.btn, (!phoneValid || loading) && styles.btnDisabled]}
                  onPress={sendOtp}
                  disabled={!phoneValid || loading}
                >
                  <Text style={styles.btnText}>{loading ? 'Sending…' : 'Send OTP'}</Text>
                </Pressable>
              </>
            ) : (
              <>
                {devCode && (
                  <View style={styles.devCodeBanner}>
                    <Text style={styles.devCodeLabel}>Dev OTP  </Text>
                    <Text style={styles.devCodeValue}>{devCode}</Text>
                  </View>
                )}
                <TextInput
                  style={styles.otpInput}
                  value={otp}
                  onChangeText={setOtp}
                  placeholder="• • • • • •"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  autoFocus
                  maxLength={6}
                  textAlign="center"
                />
                <Pressable
                  style={[styles.btn, loading && styles.btnDisabled]}
                  onPress={verifyOtp}
                  disabled={loading}
                >
                  <Text style={styles.btnText}>{loading ? 'Verifying…' : 'Verify & Login'}</Text>
                </Pressable>

                {/* Resend row */}
                <View style={styles.resendRow}>
                  {resendIn > 0 ? (
                    <Text style={styles.resendTimer}>Resend in {resendIn}s</Text>
                  ) : (
                    <Pressable onPress={sendOtp} disabled={loading}>
                      <Text style={styles.resendLink}>Resend OTP</Text>
                    </Pressable>
                  )}
                  <Text style={styles.resendSep}>·</Text>
                  <Pressable onPress={handleChangeNumber}>
                    <Text style={styles.changeLinkText}>Change number</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>

          <Text style={styles.legal}>
            By continuing, you agree to our{' '}
            <Text style={styles.legalLink} onPress={() => Linking.openURL('https://amberkitchen.in/terms')}>
              Terms of Service
            </Text>
            {' '}and{' '}
            <Text style={styles.legalLink} onPress={() => Linking.openURL('https://amberkitchen.in/privacy')}>
              Privacy Policy
            </Text>
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, padding: spacing.xxl, justifyContent: 'center', gap: spacing.xxl },

  header: { alignItems: 'center', gap: spacing.sm },
  logo: { fontSize: 52 },
  brand: { fontSize: 34, fontWeight: '900', color: colors.primary, letterSpacing: -0.5 },
  tagline: { ...typography.base, color: colors.textSub },

  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xxl,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.lg,
  },
  cardTitle: { fontSize: 22, fontWeight: '800', color: colors.text },
  cardSub: { ...typography.sm, color: colors.textSub, marginTop: -spacing.sm },

  phoneRow: { flexDirection: 'row', gap: spacing.sm },
  countryCode: {
    backgroundColor: colors.card,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  countryCodeText: { color: colors.text, fontWeight: '600', fontSize: 15 },
  phoneInput: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: Platform.OS === 'ios' ? spacing.md : spacing.sm,
    fontSize: 16,
    color: colors.text,
    fontWeight: '600',
  },
  validationHint: { fontSize: 12, color: colors.error, marginTop: -spacing.sm },
  nameInput: {
    backgroundColor: colors.card,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: Platform.OS === 'ios' ? spacing.md : spacing.sm,
    fontSize: 16,
    color: colors.text,
    fontWeight: '600',
  },

  otpInput: {
    backgroundColor: colors.card,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingVertical: spacing.lg,
    fontSize: 24,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: 8,
  },

  btn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  btnDisabled: { opacity: 0.5 },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 16 },

  resendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: -spacing.xs,
  },
  resendTimer: { ...typography.sm, color: colors.textMuted },
  resendLink: { ...typography.sm, color: colors.primary, fontWeight: '700' },
  resendSep: { color: colors.textMuted },
  changeLinkText: { ...typography.sm, color: colors.primary, fontWeight: '700' },

  legal: { ...typography.xs, color: colors.textMuted, textAlign: 'center', lineHeight: 18 },
  legalLink: { color: colors.primary, fontWeight: '600' },

  devCodeBanner: {
    backgroundColor: '#1c1400',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: '#d97706',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  devCodeLabel: { fontSize: 11, fontWeight: '700', color: '#d97706', textTransform: 'uppercase', letterSpacing: 0.5 },
  devCodeValue: { fontSize: 22, fontWeight: '900', color: '#fbbf24', letterSpacing: 6 },
});

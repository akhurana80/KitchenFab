import React, { useState } from 'react';
import {
  KeyboardAvoidingView, Platform, Pressable, ScrollView,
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
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [loading, setLoading] = useState(false);

  async function sendOtp() {
    const cleaned = phone.trim().replace(/\s/g, '');
    if (cleaned.length < 10) {
      showToast({ message: 'Enter a valid phone number', type: 'error' });
      return;
    }
    setLoading(true);
    try {
      const res = await api.requestOtp(cleaned);
      if (__DEV__ && res.devCode) setOtp(res.devCode);
      setStep('otp');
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
      const res = await api.verifyOtp(phone.trim().replace(/\s/g, ''), otp.trim());
      await login(res.token);
    } catch (e) {
      showToast({ message: e instanceof Error ? e.message : 'Invalid OTP', type: 'error' });
    } finally {
      setLoading(false);
    }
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
            <Text style={styles.logo}>🍳</Text>
            <Text style={styles.brand}>AmberKitchen</Text>
            <Text style={styles.tagline}>Food delivery, redefined.</Text>
          </View>

          {/* Card */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              {step === 'phone' ? 'Sign in' : 'Enter OTP'}
            </Text>
            <Text style={styles.cardSub}>
              {step === 'phone'
                ? 'Enter your phone number to continue'
                : `Code sent to ${phone}`}
            </Text>

            {step === 'phone' ? (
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
                <Pressable
                  style={[styles.btn, loading && styles.btnDisabled]}
                  onPress={sendOtp}
                  disabled={loading}
                >
                  <Text style={styles.btnText}>{loading ? 'Sending…' : 'Send OTP'}</Text>
                </Pressable>
              </>
            ) : (
              <>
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
                <Pressable onPress={() => { setStep('phone'); setOtp(''); }} style={styles.changeLink}>
                  <Text style={styles.changeLinkText}>Change number</Text>
                </Pressable>
              </>
            )}
          </View>

          <Text style={styles.legal}>
            By continuing, you agree to our Terms of Service and Privacy Policy.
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
  btnDisabled: { opacity: 0.6 },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 16 },

  changeLink: { alignItems: 'center', paddingVertical: spacing.xs },
  changeLinkText: { color: colors.primary, fontWeight: '700', ...typography.sm },

  legal: { ...typography.xs, color: colors.textMuted, textAlign: 'center' },
});

import React, { useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { colors, fontWeights, letterSpacing, radius, spacing } from '../theme';
import { PressableScale } from './ui';
import { errorFeedback, successFeedback } from '../utils/haptics';

// Test-mode stand-in for a real gateway checkout page. Shown ONLY when the
// backend reports a payment as `simulated` (no live Razorpay/Paytm/PhonePe
// credentials configured), so the payment UX/flow can be validated with zero
// third-party registration. Tapping an outcome calls the same
// recordPaymentCallback() path a real webhook would hit, so nothing else in
// the app needs to change when live credentials are added later.

type Provider = 'razorpay' | 'paytm' | 'phonepe';

const BRAND: Record<Provider, { label: string; emoji: string; color: string }> = {
  razorpay: { label: 'Razorpay', emoji: '💳', color: '#3395FF' },
  paytm: { label: 'Paytm', emoji: '💙', color: '#00BAF2' },
  phonepe: { label: 'PhonePe', emoji: '💜', color: '#5F259F' },
};

function formatCurrency(paise: number) {
  return `₹${Math.round(paise / 100)}`;
}

export function PaymentSimulatorModal({
  visible,
  provider,
  amountPaise,
  transactionId,
  onDone,
}: {
  visible: boolean;
  provider: Provider;
  amountPaise: number;
  transactionId: string;
  /** Called once the tester picks an outcome (or cancels, mapped to 'failure'). */
  onDone: (outcome: 'success' | 'failure') => void;
}) {
  const [resolving, setResolving] = useState<'success' | 'failure' | null>(null);
  const brand = BRAND[provider];

  async function resolve(outcome: 'success' | 'failure') {
    if (resolving) return;
    setResolving(outcome);
    try {
      await api.simulatePayment(transactionId, outcome);
      if (outcome === 'success') successFeedback(); else errorFeedback();
    } catch {
      errorFeedback();
    } finally {
      setResolving(null);
      onDone(outcome);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={() => resolve('failure')}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.sandboxBanner}>
            <Ionicons name="flask-outline" size={13} color={colors.primary} />
            <Text style={styles.sandboxText}>SANDBOX — no real payment will be made</Text>
          </View>

          <View style={[styles.brandRow, { backgroundColor: brand.color + '22' }]}>
            <Text style={styles.brandEmoji}>{brand.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text style={[styles.brandLabel, { color: brand.color }]}>{brand.label}</Text>
              <Text style={styles.brandSub}>Test checkout</Text>
            </View>
          </View>

          <View style={styles.amountBlock}>
            <Text style={styles.amountLabel}>Amount payable</Text>
            <Text style={styles.amountValue}>{formatCurrency(amountPaise)}</Text>
          </View>

          <View style={styles.fakeField}>
            <Ionicons name="card-outline" size={16} color={colors.textMuted} />
            <Text style={styles.fakeFieldText}>•••• •••• •••• 1111  ·  UPI: test@bank</Text>
          </View>

          <Text style={styles.helper}>Choose how this test payment should resolve:</Text>

          <PressableScale
            haptic
            style={[styles.actionBtn, styles.successBtn]}
            onPress={() => resolve('success')}
            disabled={!!resolving}
          >
            {resolving === 'success' ? (
              <ActivityIndicator color={colors.onPrimary} size="small" />
            ) : (
              <>
                <Ionicons name="checkmark-circle" size={18} color={colors.onPrimary} />
                <Text style={styles.successBtnText}>Simulate Successful Payment</Text>
              </>
            )}
          </PressableScale>

          <PressableScale
            haptic
            style={[styles.actionBtn, styles.failBtn]}
            onPress={() => resolve('failure')}
            disabled={!!resolving}
          >
            {resolving === 'failure' ? (
              <ActivityIndicator color={colors.error} size="small" />
            ) : (
              <>
                <Ionicons name="close-circle-outline" size={18} color={colors.error} />
                <Text style={styles.failBtnText}>Simulate Failed Payment</Text>
              </>
            )}
          </PressableScale>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg,
    padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md,
  },
  sandboxBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center',
    backgroundColor: colors.primaryFaded, borderRadius: radius.full,
    paddingHorizontal: spacing.md, paddingVertical: 5,
  },
  sandboxText: { fontSize: 11, fontWeight: fontWeights.heavy, color: colors.primary, letterSpacing: letterSpacing.wide },
  brandRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    borderRadius: radius.md, padding: spacing.md,
  },
  brandEmoji: { fontSize: 30 },
  brandLabel: { fontSize: 17, fontWeight: fontWeights.heavy },
  brandSub: { fontSize: 12, color: colors.textMuted, marginTop: 1 },
  amountBlock: { alignItems: 'center', paddingVertical: spacing.sm },
  amountLabel: { fontSize: 12, color: colors.textMuted },
  amountValue: { fontSize: 32, fontWeight: fontWeights.black, color: colors.text, marginTop: 2 },
  fakeField: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    backgroundColor: colors.card, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
  },
  fakeFieldText: { fontSize: 13, color: colors.textSub },
  helper: { fontSize: 12.5, color: colors.textMuted, textAlign: 'center', marginTop: 2 },
  actionBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    borderRadius: radius.md, paddingVertical: spacing.md,
  },
  successBtn: { backgroundColor: colors.success },
  successBtnText: { color: colors.onPrimary, fontWeight: fontWeights.heavy, fontSize: 15 },
  failBtn: { backgroundColor: colors.errorFaded, borderWidth: 1.5, borderColor: colors.error },
  failBtnText: { color: colors.error, fontWeight: fontWeights.heavy, fontSize: 15 },
});

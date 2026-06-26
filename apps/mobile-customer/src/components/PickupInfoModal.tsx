import React, { useEffect, useRef } from 'react';
import {
  Animated, Modal, Pressable, StyleSheet, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontWeights, letterSpacing, radius, shadows, spacing } from '../theme';
import { Button } from './ui';

type Props = {
  visible: boolean;
  onConfirm: () => void;
  onDismiss: () => void;
  deliverySaving?: number; // paise saved vs delivery
};

const STEPS = [
  {
    number: '1',
    icon: '🛒',
    title: 'Place your order',
    sub: 'Pay a small 25% deposit to secure it. Kitchen waits for your signal — food is never pre-made.',
    color: colors.accentIndigo,
  },
  {
    number: '2',
    icon: '🚶',
    title: "Tap \"I'm on my way\"",
    sub: 'When you\'re ~10 minutes away. Kitchen starts cooking fresh — no charge at this step.',
    color: colors.primary,
  },
  {
    number: '3',
    icon: '📍',
    title: 'Tap "I have arrived"',
    sub: 'At the counter. Pay the remaining 75%. Collect your hot, fresh food instantly.',
    color: colors.success,
  },
];

const BENEFITS = [
  { icon: 'bicycle-outline' as const, label: 'No delivery fee' },
  { icon: 'flame-outline' as const, label: 'Always fresh' },
  { icon: 'time-outline' as const, label: 'Skip the wait' },
  { icon: 'shield-checkmark-outline' as const, label: '25% deposit' },
];

export default function PickupInfoModal({ visible, onConfirm, onDismiss, deliverySaving = 3900 }: Props) {
  const slideAnim = useRef(new Animated.Value(600)).current;
  const overlayAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(slideAnim, {
          toValue: 0, tension: 65, friction: 11, useNativeDriver: true,
        }),
        Animated.timing(overlayAnim, {
          toValue: 1, duration: 250, useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: 600, duration: 220, useNativeDriver: true,
        }),
        Animated.timing(overlayAnim, {
          toValue: 0, duration: 220, useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, slideAnim, overlayAnim]);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onDismiss} statusBarTranslucent>
      {/* Overlay */}
      <Animated.View style={[s.overlay, { opacity: overlayAnim }]}>
        <Pressable style={s.overlayTouchable} onPress={onDismiss} />
      </Animated.View>

      {/* Sheet */}
      <Animated.View style={[s.sheet, { transform: [{ translateY: slideAnim }] }]}>
        {/* Drag handle */}
        <View style={s.handle} />

        {/* Hero */}
        <View style={s.hero}>
          <View style={s.heroBadge}>
            <Text style={s.heroBadgeText}>NEW IN KITCHEN</Text>
          </View>
          <Text style={s.heroTitle}>Pickup at Counter</Text>
          <Text style={s.heroSub}>
            India's first aggregator pickup — exclusively on Kitchen
          </Text>
          <View style={s.savingsPill}>
            <Ionicons name="pricetag" size={13} color={colors.success} />
            <Text style={s.savingsPillText}>
              Save ₹{Math.round(deliverySaving / 100)} delivery fee every order
            </Text>
          </View>
        </View>

        {/* Steps */}
        <View style={s.stepsContainer}>
          {STEPS.map((step, i) => (
            <View key={i} style={s.stepRow}>
              {/* Number + connector */}
              <View style={s.stepLeft}>
                <View style={[s.stepCircle, { backgroundColor: step.color }]}>
                  <Text style={s.stepNumber}>{step.number}</Text>
                </View>
                {i < STEPS.length - 1 && <View style={s.connector} />}
              </View>
              {/* Content */}
              <View style={s.stepContent}>
                <View style={s.stepTitleRow}>
                  <Text style={s.stepIcon}>{step.icon}</Text>
                  <Text style={s.stepTitle}>{step.title}</Text>
                </View>
                <Text style={s.stepSub}>{step.sub}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Benefits */}
        <View style={s.benefitsRow}>
          {BENEFITS.map((b, i) => (
            <View key={i} style={s.benefitChip}>
              <Ionicons name={b.icon} size={14} color={colors.primary} />
              <Text style={s.benefitLabel}>{b.label}</Text>
            </View>
          ))}
        </View>

        {/* CTA */}
        <Button
          label="Got it — Start Pickup Order"
          size="lg"
          fullWidth
          leftIcon={<Ionicons name="storefront-outline" size={20} color={colors.onPrimary} />}
          style={s.cta}
          textStyle={s.ctaText}
          onPress={onConfirm}
        />

        <Button
          label="Switch back to Delivery"
          variant="ghost"
          size="sm"
          textStyle={s.dismissText}
          style={s.dismissBtn}
          onPress={onDismiss}
        />
      </Animated.View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.overlay,
  },
  overlayTouchable: { flex: 1 },

  sheet: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0,
    backgroundColor: colors.card,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.xl,
    paddingBottom: 40,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderColor: colors.border,
    ...shadows.lg,
  },

  handle: {
    width: 40, height: 4, borderRadius: radius.full,
    backgroundColor: colors.borderStrong,
    alignSelf: 'center', marginBottom: spacing.lg,
  },

  // Hero
  hero: { alignItems: 'center', marginBottom: spacing.xl, gap: spacing.sm },
  heroBadge: {
    backgroundColor: colors.primaryFaded, borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.primary,
    paddingHorizontal: spacing.md, paddingVertical: 4,
  },
  heroBadgeText: { fontSize: 10, fontWeight: fontWeights.black, color: colors.primary, letterSpacing: letterSpacing.widest },
  heroTitle: { fontSize: 26, fontWeight: fontWeights.black, color: colors.text, textAlign: 'center', letterSpacing: letterSpacing.tight },
  heroSub: { fontSize: 13, color: colors.textSub, textAlign: 'center', lineHeight: 20 },
  savingsPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: colors.successFaded,
    borderRadius: radius.full, borderWidth: 1, borderColor: colors.success,
    paddingHorizontal: spacing.md, paddingVertical: 5,
  },
  savingsPillText: { fontSize: 12, fontWeight: fontWeights.bold, color: colors.success },

  // Steps
  stepsContainer: { marginBottom: spacing.xl, paddingLeft: 4 },
  stepRow: { flexDirection: 'row', gap: spacing.lg, minHeight: 72 },
  stepLeft: { alignItems: 'center', width: 32 },
  stepCircle: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  stepNumber: { fontSize: 14, fontWeight: fontWeights.black, color: colors.onDark },
  connector: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 4 },
  stepContent: { flex: 1, paddingTop: 5, paddingBottom: spacing.xl },
  stepTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 4 },
  stepIcon: { fontSize: 18 },
  stepTitle: { fontSize: 15, fontWeight: fontWeights.heavy, color: colors.text },
  stepSub: { fontSize: 13, color: colors.textSub, lineHeight: 19 },

  // Benefits
  benefitsRow: {
    flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  benefitChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: colors.surface, borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.border,
    paddingHorizontal: spacing.md, paddingVertical: 6,
  },
  benefitLabel: { fontSize: 12, fontWeight: fontWeights.semibold, color: colors.textSub },

  // CTA
  cta: {
    backgroundColor: colors.success,
    ...shadows.glowSuccess,
  },
  ctaText: { color: colors.onPrimary },

  dismissBtn: { marginTop: spacing.md },
  dismissText: { fontSize: 13, color: colors.textMuted, fontWeight: fontWeights.semibold },
});

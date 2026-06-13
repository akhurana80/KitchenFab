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
};

const STEPS = [
  {
    number: '1',
    icon: '🪑',
    title: 'Request a table',
    sub: 'Choose party size and arrival time. No food order yet — just secure your spot. Restaurant confirms within 15 minutes.',
    color: colors.accentIndigo,
  },
  {
    number: '2',
    icon: '🍽️',
    title: 'Select your food & pay deposit',
    sub: 'Once your table is confirmed, browse the menu and choose your dishes. Pay 50% upfront to hold the booking.',
    color: colors.info,
  },
  {
    number: '3',
    icon: '📍',
    title: 'Arrive & tap "I\'m here"',
    sub: 'Let the restaurant know you\'ve arrived. Kitchen starts cooking fresh the moment you walk in.',
    color: colors.primary,
  },
  {
    number: '4',
    icon: '🧾',
    title: 'Pay the remaining bill',
    sub: 'Restaurant sends your bill when you\'re done. Pay the balance (+ any extras like drinks). Auto-charged after 15 min.',
    color: colors.success,
  },
];

const BENEFITS = [
  { icon: 'restaurant-outline' as const,        label: 'Table service'     },
  { icon: 'flash-outline' as const,             label: 'Fresh on arrival'  },
  { icon: 'card-outline' as const,              label: '50% upfront only'  },
  { icon: 'bicycle-outline' as const,           label: 'No delivery fee'   },
];

const RULES = [
  {
    icon: 'time-outline' as const,
    color: colors.info,
    title: 'Table not confirmed in 15 min?',
    body: 'Your request automatically expires and you owe nothing — no charge, full refund.',
  },
  {
    icon: 'warning-outline' as const,
    color: colors.primary,
    title: 'Didn\'t arrive within 3 hours?',
    body: '50% of your deposit is refunded to you. The remaining 50% goes to the restaurant for reserving the table.',
  },
  {
    icon: 'receipt-outline' as const,
    color: colors.success,
    title: 'Bill not paid in 15 min?',
    body: 'Your remaining balance is auto-charged to avoid keeping the table occupied. You\'ll get a push notification first.',
  },
];

export default function DineInInfoModal({ visible, onConfirm, onDismiss }: Props) {
  const slideAnim = useRef(new Animated.Value(700)).current;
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
          toValue: 700, duration: 220, useNativeDriver: true,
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
      <Animated.ScrollView
        style={[s.sheet, { transform: [{ translateY: slideAnim }] }]}
        contentContainerStyle={s.sheetContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Drag handle */}
        <View style={s.handle} />

        {/* Hero */}
        <View style={s.hero}>
          <View style={s.heroBadge}>
            <Text style={s.heroBadgeText}>NEW IN KITCHEN</Text>
          </View>
          <Text style={s.heroTitle}>Dine-In</Text>
          <Text style={s.heroSub}>
            Book a table, arrive fresh, pay when you're done — all from the app
          </Text>
          <View style={s.savingsPill}>
            <Ionicons name="restaurant" size={13} color={colors.info} />
            <Text style={s.savingsPillText}>India's first in-app dine-in booking</Text>
          </View>
        </View>

        {/* How it works */}
        <Text style={s.sectionHeading}>How it works</Text>
        <View style={s.stepsContainer}>
          {STEPS.map((step, i) => (
            <View key={i} style={s.stepRow}>
              <View style={s.stepLeft}>
                <View style={[s.stepCircle, { backgroundColor: step.color }]}>
                  <Text style={s.stepNumber}>{step.number}</Text>
                </View>
                {i < STEPS.length - 1 && <View style={s.connector} />}
              </View>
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
              <Ionicons name={b.icon} size={14} color={colors.info} />
              <Text style={s.benefitLabel}>{b.label}</Text>
            </View>
          ))}
        </View>

        {/* Rules */}
        <Text style={s.sectionHeading}>Good to know</Text>
        <View style={s.rulesContainer}>
          {RULES.map((rule, i) => (
            <View key={i} style={s.ruleCard}>
              <View style={[s.ruleIconWrap, { backgroundColor: rule.color + '22' }]}>
                <Ionicons name={rule.icon} size={18} color={rule.color} />
              </View>
              <View style={s.ruleBody}>
                <Text style={s.ruleTitle}>{rule.title}</Text>
                <Text style={s.ruleSub}>{rule.body}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* CTA */}
        <Button
          label="Got it — Book a Table"
          size="lg"
          fullWidth
          leftIcon={<Ionicons name="restaurant-outline" size={20} color={colors.onDark} />}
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
      </Animated.ScrollView>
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
    borderTopWidth: 1,
    borderColor: colors.info,
    maxHeight: '92%',
    ...shadows.lg,
  },
  sheetContent: {
    paddingHorizontal: spacing.xl,
    paddingBottom: 44,
    paddingTop: spacing.md,
  },

  handle: {
    width: 40, height: 4, borderRadius: radius.full,
    backgroundColor: colors.borderStrong,
    alignSelf: 'center', marginBottom: spacing.lg,
  },

  // Hero
  hero: { alignItems: 'center', marginBottom: spacing.xl, gap: spacing.sm },
  heroBadge: {
    backgroundColor: colors.infoFaded, borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.info,
    paddingHorizontal: spacing.md, paddingVertical: 4,
  },
  heroBadgeText: { fontSize: 10, fontWeight: fontWeights.black, color: colors.info, letterSpacing: letterSpacing.widest },
  heroTitle: { fontSize: 28, fontWeight: fontWeights.black, color: colors.text, textAlign: 'center', letterSpacing: letterSpacing.tight },
  heroSub: { fontSize: 13, color: colors.textSub, textAlign: 'center', lineHeight: 20 },
  savingsPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: colors.infoFaded,
    borderRadius: radius.full, borderWidth: 1, borderColor: colors.info,
    paddingHorizontal: spacing.md, paddingVertical: 5,
  },
  savingsPillText: { fontSize: 12, fontWeight: fontWeights.bold, color: colors.info },

  sectionHeading: {
    fontSize: 12, fontWeight: fontWeights.heavy, color: colors.textSub,
    textTransform: 'uppercase', letterSpacing: letterSpacing.wider, marginBottom: spacing.md,
  },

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

  // Rules
  rulesContainer: { gap: spacing.sm, marginBottom: spacing.xl },
  ruleCard: {
    flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start',
    backgroundColor: colors.surface, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border,
    padding: spacing.md,
  },
  ruleIconWrap: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  ruleBody: { flex: 1, gap: 3 },
  ruleTitle: { fontSize: 13, fontWeight: fontWeights.heavy, color: colors.text },
  ruleSub: { fontSize: 12, color: colors.textSub, lineHeight: 18 },

  // CTA
  cta: {
    backgroundColor: colors.info,
    shadowColor: colors.info,
    shadowOpacity: 0.4, shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  ctaText: { color: colors.onDark },

  dismissBtn: { marginTop: spacing.md },
  dismissText: { fontSize: 13, color: colors.textMuted, fontWeight: fontWeights.semibold },
});

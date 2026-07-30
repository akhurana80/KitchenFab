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
    icon: '🚶',
    title: 'Walk in & pick a table',
    sub: 'Find an empty table, note the table number on the card or stand.',
    color: colors.primaryDark,
  },
  {
    number: '2',
    icon: '📱',
    title: 'Browse menu & place order',
    sub: 'Select what you want and tap "Complete Order" — it goes straight to the kitchen.',
    color: colors.accentEmeraldBright,
  },
  {
    number: '3',
    icon: '🪑',
    title: 'Enter your table number',
    sub: 'Tell us where you\'re sitting so the team knows which table to bring your food to.',
    color: colors.accentIndigo,
  },
  {
    number: '4',
    icon: '🍽️',
    title: 'Food comes to you',
    sub: 'Sit back and relax. The restaurant brings your food to your table and charges you automatically.',
    color: colors.success,
  },
];

export default function QuickDineInInfoModal({ visible, onConfirm, onDismiss }: Props) {
  const slideAnim = useRef(new Animated.Value(700)).current;
  const overlayAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(slideAnim, { toValue: 0, tension: 65, friction: 11, useNativeDriver: true }),
        Animated.timing(overlayAnim, { toValue: 1, duration: 250, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideAnim, { toValue: 700, duration: 220, useNativeDriver: true }),
        Animated.timing(overlayAnim, { toValue: 0, duration: 220, useNativeDriver: true }),
      ]).start();
    }
  }, [visible, slideAnim, overlayAnim]);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onDismiss} statusBarTranslucent>
      <Animated.View style={[s.overlay, { opacity: overlayAnim }]}>
        <Pressable style={s.overlayTouchable} onPress={onDismiss} />
      </Animated.View>

      <Animated.ScrollView
        style={[s.sheet, { transform: [{ translateY: slideAnim }] }]}
        contentContainerStyle={s.sheetContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.handle} />

        <View style={s.hero}>
          <View style={s.heroBadge}>
            <Text style={s.heroBadgeText}>⚡ NEW</Text>
          </View>
          <Text style={s.heroTitle}>⚡ Instant Table</Text>
          <Text style={s.heroSub}>
            Walk in, order on your phone, food comes to your table — no waiting, no counter, no fuss.
          </Text>
          <View style={s.tagRow}>
            {['No delivery fee', 'No counter wait', 'Pay when served'].map(t => (
              <View key={t} style={s.tag}>
                <Text style={s.tagText}>{t}</Text>
              </View>
            ))}
          </View>
        </View>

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

        <View style={s.noteCard}>
          <Ionicons name="information-circle-outline" size={18} color={colors.primary} />
          <Text style={s.noteText}>
            Payment is charged to your saved method when the restaurant confirms your food has been served.
          </Text>
        </View>

        <Button
          label="Got it — Start Ordering"
          size="lg"
          fullWidth
          leftIcon={<Text style={s.ctaEmoji}>⚡</Text>}
          style={s.cta}
          onPress={onConfirm}
        />

        <Button
          label="Cancel"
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
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.overlay },
  overlayTouchable: { flex: 1 },
  sheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: colors.card,
    borderTopLeftRadius: 28, borderTopRightRadius: 28,
    borderTopWidth: 1.5, borderColor: colors.primary,
    maxHeight: '90%',
    ...shadows.lg,
  },
  sheetContent: { paddingHorizontal: spacing.xl, paddingBottom: 44, paddingTop: spacing.md },
  handle: {
    width: 40, height: 4, borderRadius: radius.full,
    backgroundColor: colors.borderStrong, alignSelf: 'center', marginBottom: spacing.lg,
  },
  hero: { alignItems: 'center', marginBottom: spacing.xl, gap: spacing.sm },
  heroBadge: {
    backgroundColor: colors.primaryFaded, borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.primary,
    paddingHorizontal: spacing.md, paddingVertical: 4,
  },
  heroBadgeText: { fontSize: 10, fontWeight: fontWeights.black, color: colors.primary, letterSpacing: letterSpacing.widest },
  heroTitle: { fontSize: 28, fontWeight: fontWeights.black, color: colors.text, textAlign: 'center', letterSpacing: letterSpacing.tight },
  heroSub: { fontSize: 14, color: colors.textSub, textAlign: 'center', lineHeight: 21 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center', marginTop: 4 },
  tag: {
    backgroundColor: colors.goldTint, borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.primary + '50',
    paddingHorizontal: spacing.md, paddingVertical: 4,
  },
  tagText: { fontSize: 11, fontWeight: fontWeights.bold, color: colors.primary },
  sectionHeading: {
    fontSize: 12, fontWeight: fontWeights.heavy, color: colors.textSub,
    textTransform: 'uppercase', letterSpacing: letterSpacing.wider, marginBottom: spacing.md,
  },
  stepsContainer: { marginBottom: spacing.xl, paddingLeft: 4 },
  stepRow: { flexDirection: 'row', gap: spacing.lg, minHeight: 72 },
  stepLeft: { alignItems: 'center', width: 32 },
  stepCircle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  stepNumber: { fontSize: 14, fontWeight: fontWeights.black, color: colors.onDark },
  connector: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 4 },
  stepContent: { flex: 1, paddingTop: 5, paddingBottom: spacing.xl },
  stepTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 4 },
  stepIcon: { fontSize: 18 },
  stepTitle: { fontSize: 15, fontWeight: fontWeights.heavy, color: colors.text },
  stepSub: { fontSize: 13, color: colors.textSub, lineHeight: 19 },
  noteCard: {
    flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start',
    backgroundColor: colors.goldTint, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.primary + '40',
    padding: spacing.md, marginBottom: spacing.xl,
  },
  noteText: { flex: 1, fontSize: 13, color: colors.textSub, lineHeight: 19 },
  cta: { ...shadows.glow },
  ctaEmoji: { fontSize: 18 },
  dismissBtn: { marginTop: spacing.md },
  dismissText: { fontSize: 13, color: colors.textMuted, fontWeight: fontWeights.semibold },
});

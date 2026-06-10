import React, { useEffect, useRef } from 'react';
import {
  Animated, Modal, Pressable, StyleSheet, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '../theme';

const AMBER = '#d97706';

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
    color: AMBER,
  },
  {
    number: '2',
    icon: '📱',
    title: 'Browse menu & place order',
    sub: 'Select what you want and tap "Complete Order" — it goes straight to the kitchen.',
    color: '#10B981',
  },
  {
    number: '3',
    icon: '🪑',
    title: 'Enter your table number',
    sub: 'Tell us where you\'re sitting so the team knows which table to bring your food to.',
    color: '#6366F1',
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
          <Ionicons name="information-circle-outline" size={18} color={AMBER} />
          <Text style={s.noteText}>
            Payment is charged to your saved method when the restaurant confirms your food has been served.
          </Text>
        </View>

        <Pressable style={({ pressed }) => [s.cta, pressed && s.ctaPressed]} onPress={onConfirm}>
          <Text style={s.ctaEmoji}>⚡</Text>
          <Text style={s.ctaText}>Got it — Start Ordering</Text>
        </Pressable>

        <Pressable onPress={onDismiss} style={s.dismissBtn}>
          <Text style={s.dismissText}>Cancel</Text>
        </Pressable>
      </Animated.ScrollView>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.75)' },
  overlayTouchable: { flex: 1 },
  sheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: colors.card,
    borderTopLeftRadius: 28, borderTopRightRadius: 28,
    borderTopWidth: 1.5, borderColor: AMBER,
    maxHeight: '90%',
  },
  sheetContent: { paddingHorizontal: spacing.xl, paddingBottom: 44, paddingTop: spacing.md },
  handle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: colors.border, alignSelf: 'center', marginBottom: spacing.lg,
  },
  hero: { alignItems: 'center', marginBottom: spacing.xl, gap: spacing.sm },
  heroBadge: {
    backgroundColor: AMBER + '20', borderRadius: radius.full,
    borderWidth: 1, borderColor: AMBER,
    paddingHorizontal: spacing.md, paddingVertical: 4,
  },
  heroBadgeText: { fontSize: 10, fontWeight: '900', color: AMBER, letterSpacing: 1.5 },
  heroTitle: { fontSize: 28, fontWeight: '900', color: colors.text, textAlign: 'center' },
  heroSub: { fontSize: 14, color: colors.textSub, textAlign: 'center', lineHeight: 21 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center', marginTop: 4 },
  tag: {
    backgroundColor: AMBER + '15', borderRadius: radius.full,
    borderWidth: 1, borderColor: AMBER + '50',
    paddingHorizontal: spacing.md, paddingVertical: 4,
  },
  tagText: { fontSize: 11, fontWeight: '700', color: AMBER },
  sectionHeading: {
    fontSize: 12, fontWeight: '800', color: colors.textSub,
    textTransform: 'uppercase', letterSpacing: 1, marginBottom: spacing.md,
  },
  stepsContainer: { marginBottom: spacing.xl, paddingLeft: 4 },
  stepRow: { flexDirection: 'row', gap: spacing.lg, minHeight: 72 },
  stepLeft: { alignItems: 'center', width: 32 },
  stepCircle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  stepNumber: { fontSize: 14, fontWeight: '900', color: '#fff' },
  connector: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 4 },
  stepContent: { flex: 1, paddingTop: 5, paddingBottom: spacing.xl },
  stepTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 4 },
  stepIcon: { fontSize: 18 },
  stepTitle: { fontSize: 15, fontWeight: '800', color: colors.text },
  stepSub: { fontSize: 13, color: colors.textSub, lineHeight: 19 },
  noteCard: {
    flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start',
    backgroundColor: AMBER + '10', borderRadius: radius.md,
    borderWidth: 1, borderColor: AMBER + '40',
    padding: spacing.md, marginBottom: spacing.xl,
  },
  noteText: { flex: 1, fontSize: 13, color: colors.textSub, lineHeight: 19 },
  cta: {
    backgroundColor: AMBER, borderRadius: radius.lg,
    paddingVertical: spacing.xl,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm,
    shadowColor: AMBER, shadowOpacity: 0.45, shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 }, elevation: 8,
  },
  ctaPressed: { opacity: 0.85 },
  ctaEmoji: { fontSize: 18 },
  ctaText: { fontSize: 16, fontWeight: '900', color: '#000' },
  dismissBtn: { alignItems: 'center', marginTop: spacing.lg, paddingVertical: spacing.sm },
  dismissText: { fontSize: 13, color: colors.textMuted, fontWeight: '600' },
});

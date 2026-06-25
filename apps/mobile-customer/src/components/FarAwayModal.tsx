import React, { useEffect, useRef } from 'react';
import {
  Animated, Modal, Pressable, StyleSheet, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontWeights, letterSpacing, radius, shadows, spacing } from '../theme';
import { Button } from './ui';

type Props = {
  visible: boolean;
  onDismiss: () => void;
  distanceKm?: number | null;
};

const POINTS = [
  {
    icon: 'cash-outline' as const,
    text: 'Extra distance charges may apply',
  },
  {
    icon: 'flame-outline' as const,
    text: 'Delivery may take longer than expected and affect the temperature of your food',
  },
];

/**
 * Zomato-style heads-up shown when the chosen restaurant is far from the customer
 * (delivery). Purely informational — one "Okay, got it!" to dismiss.
 */
export default function FarAwayModal({ visible, onDismiss, distanceKm }: Props) {
  const slideAnim = useRef(new Animated.Value(600)).current;
  const overlayAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(slideAnim, { toValue: 0, tension: 65, friction: 11, useNativeDriver: true }),
        Animated.timing(overlayAnim, { toValue: 1, duration: 250, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideAnim, { toValue: 600, duration: 220, useNativeDriver: true }),
        Animated.timing(overlayAnim, { toValue: 0, duration: 220, useNativeDriver: true }),
      ]).start();
    }
  }, [visible, slideAnim, overlayAnim]);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onDismiss} statusBarTranslucent>
      <Animated.View style={[s.overlay, { opacity: overlayAnim }]}>
        <Pressable style={s.overlayTouchable} onPress={onDismiss} />
      </Animated.View>

      <Animated.View style={[s.sheet, { transform: [{ translateY: slideAnim }] }]}>
        <View style={s.handle} />

        {/* Illustration banner: rider → dashed road → you */}
        <View style={s.hero}>
          <View style={s.heroIconWrap}>
            <Ionicons name="bicycle" size={26} color={colors.primary} />
          </View>
          <View style={s.dashRow}>
            <View style={s.dash} /><View style={s.dash} /><View style={s.dash} />
            <View style={s.dash} /><View style={s.dash} />
          </View>
          <View style={s.youPin}>
            <Ionicons name="location" size={20} color={colors.onPrimary} />
          </View>
        </View>

        <Text style={s.title}>Your food will come from far away</Text>
        {distanceKm != null ? (
          <Text style={s.subtitle}>This restaurant is about {Math.round(distanceKm)} km away</Text>
        ) : null}

        <View style={s.points}>
          {POINTS.map((p, i) => (
            <View key={i} style={s.pointRow}>
              <View style={s.pointIcon}>
                <Ionicons name={p.icon} size={15} color={colors.primary} />
              </View>
              <Text style={s.pointText}>{p.text}</Text>
            </View>
          ))}
        </View>

        <Button
          label="Okay, got it!"
          size="lg"
          fullWidth
          style={s.cta}
          textStyle={s.ctaText}
          onPress={onDismiss}
        />
      </Animated.View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.overlay },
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

  hero: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primaryFaded,
    borderRadius: radius.lg,
    paddingVertical: spacing.lg,
    marginBottom: spacing.lg,
  },
  heroIconWrap: {
    width: 46, height: 46, borderRadius: 23,
    backgroundColor: colors.card,
    alignItems: 'center', justifyContent: 'center',
    ...shadows.sm,
  },
  dashRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1, justifyContent: 'center' },
  dash: { width: 7, height: 2, borderRadius: 1, backgroundColor: colors.primary, opacity: 0.5 },
  youPin: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center',
  },

  title: {
    fontSize: 22, fontWeight: fontWeights.black, color: colors.text,
    letterSpacing: letterSpacing.tight, marginBottom: 4,
  },
  subtitle: { fontSize: 13, color: colors.textSub, marginBottom: spacing.lg },

  points: { gap: spacing.md, marginBottom: spacing.xl },
  pointRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  pointIcon: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: colors.primaryFaded,
    alignItems: 'center', justifyContent: 'center',
    marginTop: 1,
  },
  pointText: { flex: 1, fontSize: 14, color: colors.text, lineHeight: 20 },

  cta: { backgroundColor: colors.primary },
  ctaText: { color: colors.onPrimary },
});

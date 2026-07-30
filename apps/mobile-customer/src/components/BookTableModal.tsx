import React, { useEffect, useRef, useState } from 'react';
import {
  Animated, Modal, Pressable, StyleSheet, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { showToast } from './Toast';
import {
  colors, fontWeights, letterSpacing, radius, shadows, spacing, typography,
} from '../theme';
import { Button, PressableScale } from './ui';
import { selectionTap, successFeedback } from '../utils/haptics';
import type { TrendingRestaurant } from '../api';
import type { NavigationProp } from '@react-navigation/native';

type Props = {
  visible: boolean;
  restaurant: TrendingRestaurant | null;
  navigation: NavigationProp<any>;
  onClose: () => void;
};

const PARTY_MIN = 1;
const PARTY_MAX = 12;

type SlotOption = { label: string; minutesFromNow: number | null };
const SLOTS: SlotOption[] = [
  { label: 'Now', minutesFromNow: null },
  { label: '+30 min', minutesFromNow: 30 },
  { label: '+1 hr', minutesFromNow: 60 },
  { label: '+2 hrs', minutesFromNow: 120 },
  { label: '+3 hrs', minutesFromNow: 180 },
];

function scheduledAt(slot: SlotOption): string | undefined {
  if (slot.minutesFromNow == null) return undefined;
  const d = new Date(Date.now() + slot.minutesFromNow * 60 * 1000);
  return d.toISOString();
}

export default function BookTableModal({ visible, restaurant, navigation, onClose }: Props) {
  const slideAnim = useRef(new Animated.Value(600)).current;
  const overlayAnim = useRef(new Animated.Value(0)).current;

  const [partySize, setPartySize] = useState(2);
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [booking, setBooking] = useState(false);
  const [bookedOrderId, setBookedOrderId] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setBookedOrderId(null);
      setPartySize(2);
      setSelectedSlot(0);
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

  async function requestTable() {
    if (!restaurant) return;
    setBooking(true);
    try {
      const slot = SLOTS[selectedSlot];
      const result = await api.createOrder({
        restaurantId: restaurant.id,
        orderType: 'dine_in',
        partySize,
        scheduledAt: scheduledAt(slot),
        items: [],
      });
      setBookedOrderId(result.id);
      successFeedback();
    } catch (e) {
      showToast({ message: e instanceof Error ? e.message : 'Could not request table', type: 'error' });
    } finally {
      setBooking(false);
    }
  }

  function goToBooking() {
    if (!bookedOrderId) return;
    onClose();
    navigation.navigate('TrackExploreTab', {
      screen: 'OrderDetail',
      params: { orderId: bookedOrderId },
    });
  }

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[s.overlay, { opacity: overlayAnim }]}>
        <Pressable style={s.overlayTouch} onPress={bookedOrderId ? undefined : onClose} />
      </Animated.View>

      <Animated.View style={[s.sheet, { transform: [{ translateY: slideAnim }] }]}>
        {/* Grabber handle */}
        <View style={s.grabber} />

        {bookedOrderId ? (
          // ── Success state ──────────────────────────────────────────────────
          <View style={s.successWrap}>
            <View style={s.successIcon}>
              <Ionicons name="checkmark-circle" size={56} color={colors.success} />
            </View>
            <Text style={s.successTitle}>Table Request Sent!</Text>
            <Text style={s.successSub}>
              {restaurant?.name} will confirm within 15 minutes. Once confirmed, you'll select your food and pay a 50% deposit to secure the table.
            </Text>
            <View style={s.successPills}>
              {[
                { icon: 'people-outline' as const, text: `Party of ${partySize}` },
                { icon: 'time-outline' as const, text: SLOTS[selectedSlot].label === 'Now' ? 'Arriving now' : `Arriving ${SLOTS[selectedSlot].label}` },
              ].map((p, i) => (
                <View key={i} style={s.successPill}>
                  <Ionicons name={p.icon} size={13} color={colors.accentIndigo} />
                  <Text style={s.successPillText}>{p.text}</Text>
                </View>
              ))}
            </View>
            <Button
              label="Track My Booking"
              size="lg"
              fullWidth
              style={s.viewBtn}
              textStyle={s.indigoBtnText}
              onPress={goToBooking}
            />
            <Button
              label="Done"
              variant="ghost"
              size="sm"
              textStyle={s.doneBtnText}
              onPress={onClose}
            />
          </View>
        ) : (
          // ── Booking form ───────────────────────────────────────────────────
          <View style={s.form}>
            {/* Header */}
            <View style={s.formHeader}>
              <View style={s.restaurantBadge}>
                <Ionicons name="restaurant-outline" size={16} color={colors.accentIndigo} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.formTitle}>{restaurant?.name ?? 'Book a Table'}</Text>
                <Text style={s.formSub}>Choose party size and arrival time</Text>
              </View>
              <PressableScale onPress={onClose} style={s.closeBtn} scaleTo={0.9}>
                <Ionicons name="close" size={20} color={colors.textMuted} />
              </PressableScale>
            </View>

            {/* Party size */}
            <View style={s.sectionCard}>
              <Text style={s.sectionLabel}>Party size</Text>
              <View style={s.stepper}>
                <PressableScale
                  scaleTo={0.9}
                  style={[s.stepBtn, partySize <= PARTY_MIN && s.stepBtnDisabled]}
                  onPress={() => { selectionTap(); setPartySize(v => Math.max(PARTY_MIN, v - 1)); }}
                  disabled={partySize <= PARTY_MIN}
                >
                  <Text style={s.stepBtnText}>−</Text>
                </PressableScale>
                <View style={s.stepValueWrap}>
                  <Text style={s.stepValue}>{partySize}</Text>
                  <Text style={s.stepValueLabel}>{partySize === 1 ? 'guest' : 'guests'}</Text>
                </View>
                <PressableScale
                  scaleTo={0.9}
                  style={[s.stepBtn, partySize >= PARTY_MAX && s.stepBtnDisabled]}
                  onPress={() => { selectionTap(); setPartySize(v => Math.min(PARTY_MAX, v + 1)); }}
                  disabled={partySize >= PARTY_MAX}
                >
                  <Text style={s.stepBtnText}>+</Text>
                </PressableScale>
              </View>
            </View>

            {/* Time slot */}
            <View style={s.sectionCard}>
              <Text style={s.sectionLabel}>Arrival time</Text>
              <View style={s.slotRow}>
                {SLOTS.map((slot, i) => (
                  <PressableScale
                    key={i}
                    scaleTo={0.94}
                    style={[s.slotChip, selectedSlot === i && s.slotChipActive]}
                    onPress={() => { selectionTap(); setSelectedSlot(i); }}
                  >
                    <Text style={[s.slotChipText, selectedSlot === i && s.slotChipTextActive]}>
                      {slot.label}
                    </Text>
                  </PressableScale>
                ))}
              </View>
            </View>

            {/* Info note */}
            <View style={s.noteRow}>
              <Ionicons name="information-circle-outline" size={14} color={colors.textMuted} />
              <Text style={s.noteText}>
                No payment now. After confirmation you'll browse the menu and pay a 50% deposit.
              </Text>
            </View>

            {/* CTA */}
            <Button
              label="Request Table"
              size="lg"
              fullWidth
              loading={booking}
              leftIcon={<Ionicons name="restaurant-outline" size={18} color={colors.onDark} />}
              style={s.requestBtn}
              textStyle={s.indigoBtnText}
              onPress={requestTable}
            />
          </View>
        )}
      </Animated.View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.overlay,
  },
  overlayTouch: { flex: 1 },

  sheet: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0,
    backgroundColor: colors.surfaceElevated,
    borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
    borderTopWidth: 1, borderColor: colors.border,
    paddingBottom: 44,
    ...shadows.lg,
  },

  grabber: {
    width: 40, height: 4, borderRadius: radius.full,
    backgroundColor: colors.borderStrong,
    alignSelf: 'center', marginTop: spacing.md, marginBottom: spacing.lg,
  },

  // Form
  form: { paddingHorizontal: spacing.xl, gap: spacing.lg, paddingBottom: spacing.md },
  formHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  restaurantBadge: {
    width: 40, height: 40, borderRadius: radius.full,
    backgroundColor: colors.accentIndigoFaded,
    borderWidth: 1, borderColor: colors.accentIndigo,
    alignItems: 'center', justifyContent: 'center',
  },
  formTitle: {
    fontSize: 17, fontWeight: fontWeights.heavy, color: colors.text,
    letterSpacing: letterSpacing.snug,
  },
  formSub: { ...typography.xs, color: colors.textSub, marginTop: 2 },
  closeBtn: {
    width: 32, height: 32, borderRadius: radius.full,
    backgroundColor: colors.surface,
    alignItems: 'center', justifyContent: 'center',
  },

  sectionCard: {
    backgroundColor: colors.surface, borderRadius: radius.xl,
    borderWidth: 1, borderColor: colors.border,
    padding: spacing.lg, gap: spacing.md,
  },
  sectionLabel: {
    fontSize: 11, fontWeight: fontWeights.heavy, color: colors.textMuted,
    textTransform: 'uppercase', letterSpacing: letterSpacing.wider,
  },

  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepBtn: {
    width: 48, height: 48, borderRadius: radius.full,
    backgroundColor: colors.accentIndigoFaded,
    borderWidth: 1.5, borderColor: colors.accentIndigo,
    alignItems: 'center', justifyContent: 'center',
  },
  stepBtnDisabled: { opacity: 0.35 },
  stepBtnText: { fontSize: 22, fontWeight: fontWeights.bold, color: colors.accentIndigo, lineHeight: 26 },
  stepValueWrap: { alignItems: 'center', gap: 2 },
  stepValue: { fontSize: 40, fontWeight: fontWeights.black, color: colors.text, letterSpacing: letterSpacing.tight },
  stepValueLabel: { ...typography.xs, color: colors.textSub },

  slotRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  slotChip: {
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderRadius: radius.full, borderWidth: 1.5, borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  slotChipActive: { borderColor: colors.accentIndigo, backgroundColor: colors.accentIndigoFaded },
  slotChipText: { fontSize: 13, fontWeight: fontWeights.bold, color: colors.textSub },
  slotChipTextActive: { color: colors.accentIndigo },

  noteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  noteText: { flex: 1, ...typography.xs, color: colors.textMuted, lineHeight: 16 },

  requestBtn: {
    backgroundColor: colors.accentIndigo,
    ...shadows.glowIndigo,
  },
  indigoBtnText: { color: colors.onDark },

  // Success
  successWrap: {
    paddingHorizontal: spacing.xl, paddingBottom: spacing.md,
    alignItems: 'center', gap: spacing.lg,
  },
  successIcon: {
    width: 80, height: 80, borderRadius: radius.full,
    backgroundColor: colors.successFaded,
    borderWidth: 2, borderColor: colors.success,
    alignItems: 'center', justifyContent: 'center',
  },
  successTitle: {
    fontSize: 22, fontWeight: fontWeights.heavy, color: colors.text,
    letterSpacing: letterSpacing.snug, textAlign: 'center',
  },
  successSub: { fontSize: 14, color: colors.textSub, textAlign: 'center', lineHeight: 20 },
  successPills: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', justifyContent: 'center' },
  successPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: colors.accentIndigoFaded, borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.accentIndigo,
    paddingHorizontal: spacing.md, paddingVertical: 5,
  },
  successPillText: { fontSize: 12, fontWeight: fontWeights.bold, color: colors.accentIndigo },
  viewBtn: {
    backgroundColor: colors.accentIndigo,
    ...shadows.glowIndigo,
  },
  doneBtnText: { fontSize: 14, fontWeight: fontWeights.semibold, color: colors.textMuted },
});

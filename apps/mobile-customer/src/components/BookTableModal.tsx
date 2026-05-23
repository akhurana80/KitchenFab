import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, Modal, Pressable, StyleSheet, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../api';
import { showToast } from './Toast';
import { colors, radius, spacing, typography } from '../theme';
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
        {/* Handle */}
        <View style={s.handle} />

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
                  <Ionicons name={p.icon} size={13} color={colors.info} />
                  <Text style={s.successPillText}>{p.text}</Text>
                </View>
              ))}
            </View>
            <Pressable style={s.viewBtn} onPress={goToBooking}>
              <Text style={s.viewBtnText}>Track My Booking</Text>
            </Pressable>
            <Pressable style={s.doneBtn} onPress={onClose}>
              <Text style={s.doneBtnText}>Done</Text>
            </Pressable>
          </View>
        ) : (
          // ── Booking form ───────────────────────────────────────────────────
          <View style={s.form}>
            {/* Header */}
            <View style={s.formHeader}>
              <View style={s.restaurantBadge}>
                <Ionicons name="restaurant-outline" size={16} color={colors.info} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.formTitle}>{restaurant?.name ?? 'Book a Table'}</Text>
                <Text style={s.formSub}>Choose party size and arrival time</Text>
              </View>
              <Pressable onPress={onClose} style={s.closeBtn}>
                <Ionicons name="close" size={20} color={colors.textMuted} />
              </Pressable>
            </View>

            {/* Party size */}
            <View style={s.sectionCard}>
              <Text style={s.sectionLabel}>How many guests?</Text>
              <View style={s.stepper}>
                <Pressable
                  style={[s.stepBtn, partySize <= PARTY_MIN && s.stepBtnDisabled]}
                  onPress={() => setPartySize(v => Math.max(PARTY_MIN, v - 1))}
                  disabled={partySize <= PARTY_MIN}
                >
                  <Text style={s.stepBtnText}>−</Text>
                </Pressable>
                <View style={s.stepValueWrap}>
                  <Text style={s.stepValue}>{partySize}</Text>
                  <Text style={s.stepValueLabel}>{partySize === 1 ? 'guest' : 'guests'}</Text>
                </View>
                <Pressable
                  style={[s.stepBtn, partySize >= PARTY_MAX && s.stepBtnDisabled]}
                  onPress={() => setPartySize(v => Math.min(PARTY_MAX, v + 1))}
                  disabled={partySize >= PARTY_MAX}
                >
                  <Text style={s.stepBtnText}>+</Text>
                </Pressable>
              </View>
            </View>

            {/* Time slot */}
            <View style={s.sectionCard}>
              <Text style={s.sectionLabel}>When would you like to arrive?</Text>
              <View style={s.slotRow}>
                {SLOTS.map((slot, i) => (
                  <Pressable
                    key={i}
                    style={[s.slotChip, selectedSlot === i && s.slotChipActive]}
                    onPress={() => setSelectedSlot(i)}
                  >
                    <Text style={[s.slotChipText, selectedSlot === i && s.slotChipTextActive]}>
                      {slot.label}
                    </Text>
                  </Pressable>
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
            <Pressable
              style={[s.requestBtn, booking && { opacity: 0.65 }]}
              onPress={requestTable}
              disabled={booking}
            >
              {booking
                ? <ActivityIndicator color="#fff" size="small" />
                : <>
                    <Ionicons name="restaurant-outline" size={18} color="#fff" />
                    <Text style={s.requestBtnText}>Request Table</Text>
                  </>}
            </Pressable>
          </View>
        )}
      </Animated.View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  overlayTouch: { flex: 1 },

  sheet: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0,
    backgroundColor: colors.card,
    borderTopLeftRadius: 28, borderTopRightRadius: 28,
    borderTopWidth: 1.5, borderColor: colors.info,
    paddingBottom: 44,
  },

  handle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center', marginTop: spacing.md, marginBottom: spacing.lg,
  },

  // Form
  form: { paddingHorizontal: spacing.xl, gap: spacing.lg, paddingBottom: spacing.md },
  formHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  restaurantBadge: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: colors.infoFaded,
    borderWidth: 1, borderColor: colors.info,
    alignItems: 'center', justifyContent: 'center',
  },
  formTitle: { fontSize: 17, fontWeight: '900', color: colors.text },
  formSub: { ...typography.xs, color: colors.textSub, marginTop: 2 },
  closeBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: colors.surface,
    alignItems: 'center', justifyContent: 'center',
  },

  sectionCard: {
    backgroundColor: colors.surface, borderRadius: radius.xl,
    borderWidth: 1, borderColor: colors.border,
    padding: spacing.lg, gap: spacing.md,
  },
  sectionLabel: { fontSize: 13, fontWeight: '800', color: colors.textSub },

  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepBtn: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: colors.infoFaded,
    borderWidth: 1.5, borderColor: colors.info,
    alignItems: 'center', justifyContent: 'center',
  },
  stepBtnDisabled: { opacity: 0.35 },
  stepBtnText: { fontSize: 22, fontWeight: '700', color: colors.info, lineHeight: 26 },
  stepValueWrap: { alignItems: 'center', gap: 2 },
  stepValue: { fontSize: 40, fontWeight: '900', color: colors.text },
  stepValueLabel: { ...typography.xs, color: colors.textSub },

  slotRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  slotChip: {
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderRadius: radius.full, borderWidth: 1.5, borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  slotChipActive: { borderColor: colors.info, backgroundColor: colors.infoFaded },
  slotChipText: { fontSize: 13, fontWeight: '700', color: colors.textSub },
  slotChipTextActive: { color: colors.info },

  noteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  noteText: { flex: 1, ...typography.xs, color: colors.textMuted, lineHeight: 16 },

  requestBtn: {
    backgroundColor: colors.info, borderRadius: radius.lg,
    paddingVertical: spacing.xl,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    shadowColor: colors.info, shadowOpacity: 0.4, shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 }, elevation: 6,
  },
  requestBtnText: { fontSize: 16, fontWeight: '900', color: '#fff' },

  // Success
  successWrap: {
    paddingHorizontal: spacing.xl, paddingBottom: spacing.md,
    alignItems: 'center', gap: spacing.lg,
  },
  successIcon: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: `${colors.success}18`,
    borderWidth: 2, borderColor: colors.success,
    alignItems: 'center', justifyContent: 'center',
  },
  successTitle: { fontSize: 22, fontWeight: '900', color: colors.text, textAlign: 'center' },
  successSub: { fontSize: 14, color: colors.textSub, textAlign: 'center', lineHeight: 20 },
  successPills: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', justifyContent: 'center' },
  successPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: colors.infoFaded, borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.info,
    paddingHorizontal: spacing.md, paddingVertical: 5,
  },
  successPillText: { fontSize: 12, fontWeight: '700', color: colors.info },
  viewBtn: {
    width: '100%', backgroundColor: colors.info, borderRadius: radius.lg,
    paddingVertical: spacing.xl, alignItems: 'center',
    shadowColor: colors.info, shadowOpacity: 0.35, shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 }, elevation: 5,
  },
  viewBtnText: { fontSize: 15, fontWeight: '900', color: '#fff' },
  doneBtn: { paddingVertical: spacing.sm },
  doneBtnText: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
});

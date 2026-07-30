import React, { useEffect, useRef } from 'react';
import {
  Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useCart } from '../context/CartContext';
import {
  colors, fontWeights, letterSpacing, radius, shadows, spacing, typography,
} from '../theme';
import { Button, FadeSlideIn, FoodImage, PressableScale } from './ui';
import { lightImpact } from '../utils/haptics';

const DELIVERY_FEE = 3900;
const FREE_DELIVERY_THRESHOLD = 49900;
const PLATFORM_FEE = 900;
const PLATFORM_FEE_THRESHOLD = 19900;

function fmt(paise: number) {
  return `₹${Math.round(paise / 100)}`;
}

type Props = {
  visible: boolean;
  onClose: () => void;
  onCheckout: () => void;
};

export function CartPreviewSheet({ visible, onClose, onCheckout }: Props) {
  const { items, restaurantName, totalPaise, totalItems, incrementItem, removeItem, clear } = useCart();
  const slideAnim = useRef(new Animated.Value(700)).current;
  const overlayAnim = useRef(new Animated.Value(0)).current;

  const deliveryFee = totalPaise >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE;
  const platformFee = totalPaise >= PLATFORM_FEE_THRESHOLD ? PLATFORM_FEE : 0;
  const taxPaise = Math.round(totalPaise * 0.05);
  const grandTotal = totalPaise + deliveryFee + taxPaise + platformFee;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(slideAnim, { toValue: 0, tension: 68, friction: 12, useNativeDriver: true }),
        Animated.timing(overlayAnim, { toValue: 1, duration: 240, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideAnim, { toValue: 700, duration: 220, useNativeDriver: true }),
        Animated.timing(overlayAnim, { toValue: 0, duration: 220, useNativeDriver: true }),
      ]).start();
    }
  }, [visible, slideAnim, overlayAnim]);

  if (totalItems === 0 && !visible) return null;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {/* Overlay */}
      <Animated.View style={[s.overlay, { opacity: overlayAnim }]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>

      {/* Sheet */}
      <Animated.View style={[s.sheet, { transform: [{ translateY: slideAnim }] }]}>
        <View style={s.handle} />

        {/* Restaurant header */}
        <View style={s.restaurantRow}>
          <View style={s.restaurantIcon}>
            <Text style={{ fontSize: 20 }}>🏪</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.restaurantName} numberOfLines={1}>{restaurantName}</Text>
            <Text style={s.itemCount}>
              {totalItems} item{totalItems !== 1 ? 's' : ''} in your cart
            </Text>
          </View>
          <PressableScale onPress={onClose} hitSlop={12} style={s.closeBtn} scaleTo={0.9}>
            <Ionicons name="close" size={20} color={colors.textMuted} />
          </PressableScale>
        </View>

        {/* Items */}
        <ScrollView style={s.itemsScroll} showsVerticalScrollIndicator={false}>
          {items.map((item, index) => (
            <FadeSlideIn key={item.lineKey} delay={Math.min(index, 6) * 45} fromY={10}>
              <View style={s.itemRow}>
                <View style={[s.vegDot, { borderColor: item.isVeg ? colors.success : colors.error }]}>
                  <View style={[s.vegDotInner, { backgroundColor: item.isVeg ? colors.success : colors.error }]} />
                </View>
                <FoodImage uri={item.photoUrl} size={36} borderRadius={radius.sm} emoji="🍛" emojiSize={18} />
                <View style={s.itemMeta}>
                  <Text style={s.itemName} numberOfLines={1}>{item.name}</Text>
                  <Text style={s.itemUnit}>{fmt(item.pricePaise)} each</Text>
                </View>
                <View style={s.itemRight}>
                  <Text style={s.itemTotal}>{fmt(item.pricePaise * item.quantity)}</Text>
                  <View style={s.qtyRow}>
                    <PressableScale
                      style={s.qtyBtn}
                      scaleTo={0.85}
                      onPress={() => { lightImpact(); removeItem(item.lineKey); }}
                      hitSlop={6}
                    >
                      <Ionicons
                        name={item.quantity === 1 ? 'trash-outline' : 'remove'}
                        size={14}
                        color={item.quantity === 1 ? colors.error : colors.primary}
                      />
                    </PressableScale>
                    <Text style={s.qtyText}>{item.quantity}</Text>
                    <PressableScale
                      style={s.qtyBtn}
                      scaleTo={0.85}
                      onPress={() => incrementItem(item.lineKey)}
                      hitSlop={6}
                    >
                      <Ionicons name="add" size={14} color={colors.primary} />
                    </PressableScale>
                  </View>
                </View>
              </View>
            </FadeSlideIn>
          ))}
        </ScrollView>

        {/* Pricing summary */}
        <View style={s.pricingCard}>
          <Text style={s.summaryLabel}>Bill Summary</Text>
          <View style={s.priceRow}>
            <Text style={s.priceLabel}>Subtotal</Text>
            <Text style={s.priceValue}>{fmt(totalPaise)}</Text>
          </View>
          <View style={s.priceRow}>
            <Text style={s.priceLabel}>Delivery fee</Text>
            <Text style={[s.priceValue, deliveryFee === 0 && s.freeText]}>
              {deliveryFee === 0 ? 'FREE' : fmt(deliveryFee)}
            </Text>
          </View>
          <View style={s.priceRow}>
            <Text style={s.priceLabel}>GST (5%)</Text>
            <Text style={s.priceValue}>{fmt(taxPaise)}</Text>
          </View>
          {platformFee > 0 && (
            <View style={s.priceRow}>
              <Text style={s.priceLabel}>Platform fee</Text>
              <Text style={s.priceValue}>{fmt(platformFee)}</Text>
            </View>
          )}
          <View style={s.divider} />
          <View style={s.priceRow}>
            <Text style={s.totalLabel}>Total</Text>
            <Text style={s.totalValue}>{fmt(grandTotal)}</Text>
          </View>
        </View>

        {/* CTA */}
        <Button
          label="Proceed to Checkout"
          variant="primary"
          size="lg"
          fullWidth
          style={s.cta}
          leftIcon={(
            <View style={s.ctaBadge}>
              <Text style={s.ctaBadgeText}>{totalItems}</Text>
            </View>
          )}
          rightIcon={<Text style={s.ctaTotal}>{fmt(grandTotal)}</Text>}
          onPress={() => { onClose(); onCheckout(); }}
        />

        {/* Clear cart */}
        <Button
          label="Clear cart"
          variant="ghost"
          size="sm"
          fullWidth
          textStyle={s.clearBtnText}
          leftIcon={<Ionicons name="trash-outline" size={14} color={colors.error} />}
          onPress={() => { clear(); onClose(); }}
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
  sheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: colors.card,
    borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingHorizontal: spacing.xl,
    paddingBottom: 40,
    paddingTop: spacing.md,
    borderTopWidth: 1, borderColor: colors.borderStrong,
    maxHeight: '85%',
    ...shadows.lg,
  },
  handle: {
    width: 36, height: 5, borderRadius: radius.full,
    backgroundColor: colors.borderStrong,
    alignSelf: 'center', marginBottom: spacing.lg,
  },

  // Restaurant header
  restaurantRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    marginBottom: spacing.lg,
  },
  restaurantIcon: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: colors.primaryFaded,
    borderWidth: 1, borderColor: colors.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  restaurantName: {
    fontSize: 16, fontWeight: fontWeights.heavy, color: colors.text,
    letterSpacing: letterSpacing.snug,
  },
  itemCount: { ...typography.xs, color: colors.textSub, marginTop: 2 },
  closeBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.borderFaint,
    alignItems: 'center', justifyContent: 'center',
  },

  // Items
  itemsScroll: { maxHeight: 220, marginBottom: spacing.md },
  itemRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1, borderBottomColor: colors.borderFaint,
  },
  vegDot: {
    width: 14, height: 14, borderRadius: 3, borderWidth: 1.5,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  vegDotInner: { width: 7, height: 7, borderRadius: 3.5 },
  itemMeta: { flex: 1 },
  itemName: { fontSize: 14, fontWeight: fontWeights.semibold, color: colors.text },
  itemUnit: { ...typography.xs, color: colors.textMuted, marginTop: 2 },
  itemRight: { alignItems: 'flex-end', gap: 6 },
  itemTotal: { fontSize: 14, fontWeight: fontWeights.bold, color: colors.text },
  qtyRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    backgroundColor: colors.surface, borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.borderStrong,
    paddingHorizontal: spacing.sm, paddingVertical: 4,
  },
  qtyBtn: { width: 20, alignItems: 'center' },
  qtyText: {
    fontSize: 13, fontWeight: fontWeights.heavy, color: colors.text,
    minWidth: 16, textAlign: 'center',
  },

  // Pricing
  pricingCard: {
    backgroundColor: colors.surfaceSunken, borderRadius: radius.md,
    padding: spacing.md, gap: spacing.sm,
    marginBottom: spacing.md,
    borderWidth: 1, borderColor: colors.borderFaint,
  },
  summaryLabel: {
    ...typography.xs,
    color: colors.textMuted,
    fontWeight: fontWeights.bold,
    textTransform: 'uppercase',
    letterSpacing: letterSpacing.widest,
    marginBottom: 2,
  },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  priceLabel: { fontSize: 13, color: colors.textSub },
  priceValue: { fontSize: 13, color: colors.text, fontWeight: fontWeights.semibold },
  freeText: { color: colors.success, fontWeight: fontWeights.bold },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 2 },
  totalLabel: { fontSize: 15, fontWeight: fontWeights.heavy, color: colors.text },
  totalValue: {
    fontSize: 16, fontWeight: fontWeights.black, color: colors.primary,
    letterSpacing: letterSpacing.snug,
  },

  // CTA
  cta: {
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    ...shadows.glow,
  },
  ctaBadge: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.18)',
    alignItems: 'center', justifyContent: 'center',
  },
  ctaBadgeText: {
    color: colors.onPrimary, fontWeight: fontWeights.black, fontSize: 13,
  },
  ctaTotal: {
    fontSize: 16, fontWeight: fontWeights.black, color: colors.onPrimary,
    letterSpacing: letterSpacing.snug,
  },

  // Clear
  clearBtnText: { fontSize: 13, color: colors.error, fontWeight: fontWeights.semibold },
});

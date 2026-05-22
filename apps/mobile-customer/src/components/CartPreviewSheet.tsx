import React, { useEffect, useRef } from 'react';
import {
  Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useCart } from '../context/CartContext';
import { colors, radius, spacing, typography } from '../theme';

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
  const { items, restaurantName, totalPaise, totalItems, removeItem, clear } = useCart();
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
            <Text style={s.itemCount}>{totalItems} item{totalItems !== 1 ? 's' : ''} in your cart</Text>
          </View>
          <Pressable onPress={onClose} hitSlop={12} style={s.closeBtn}>
            <Ionicons name="close" size={20} color={colors.textMuted} />
          </Pressable>
        </View>

        {/* Items */}
        <ScrollView style={s.itemsScroll} showsVerticalScrollIndicator={false}>
          {items.map(item => (
            <View key={item.menuItemId} style={s.itemRow}>
              <View style={[s.vegDot, { borderColor: item.isVeg ? colors.success : colors.error }]}>
                <View style={[s.vegDotInner, { backgroundColor: item.isVeg ? colors.success : colors.error }]} />
              </View>
              <View style={s.itemMeta}>
                <Text style={s.itemName} numberOfLines={1}>{item.name}</Text>
                <Text style={s.itemUnit}>{fmt(item.pricePaise)} each</Text>
              </View>
              <View style={s.itemRight}>
                <Text style={s.itemTotal}>{fmt(item.pricePaise * item.quantity)}</Text>
                <View style={s.qtyRow}>
                  <Pressable
                    style={s.qtyBtn}
                    onPress={() => removeItem(item.menuItemId)}
                    hitSlop={6}
                  >
                    <Ionicons
                      name={item.quantity === 1 ? 'trash-outline' : 'remove'}
                      size={14}
                      color={item.quantity === 1 ? colors.error : colors.primary}
                    />
                  </Pressable>
                  <Text style={s.qtyText}>{item.quantity}</Text>
                  <View style={[s.qtyBtn, { opacity: 0.3 }]}>
                    <Ionicons name="add" size={14} color={colors.primary} />
                  </View>
                </View>
              </View>
            </View>
          ))}
        </ScrollView>

        {/* Pricing summary */}
        <View style={s.pricingCard}>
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
        <Pressable
          style={({ pressed }) => [s.cta, pressed && { opacity: 0.88 }]}
          onPress={() => { onClose(); onCheckout(); }}
        >
          <View style={s.ctaLeft}>
            <View style={s.ctaBadge}>
              <Text style={s.ctaBadgeText}>{totalItems}</Text>
            </View>
            <Text style={s.ctaLabel}>Proceed to Checkout</Text>
          </View>
          <Text style={s.ctaTotal}>{fmt(grandTotal)}</Text>
        </Pressable>

        {/* Clear cart */}
        <Pressable
          style={s.clearBtn}
          onPress={() => { clear(); onClose(); }}
        >
          <Ionicons name="trash-outline" size={14} color={colors.error} />
          <Text style={s.clearBtnText}>Clear cart</Text>
        </Pressable>
      </Animated.View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  sheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: colors.card,
    borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingHorizontal: spacing.xl,
    paddingBottom: 40,
    paddingTop: spacing.md,
    borderTopWidth: 1, borderColor: colors.border,
    maxHeight: '85%',
  },
  handle: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: colors.border,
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
  restaurantName: { fontSize: 16, fontWeight: '800', color: colors.text },
  itemCount: { ...typography.xs, color: colors.textSub, marginTop: 2 },
  closeBtn: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: colors.surface,
    alignItems: 'center', justifyContent: 'center',
  },

  // Items
  itemsScroll: { maxHeight: 220, marginBottom: spacing.md },
  itemRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  vegDot: {
    width: 14, height: 14, borderRadius: 3, borderWidth: 1.5,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  vegDotInner: { width: 7, height: 7, borderRadius: 3.5 },
  itemMeta: { flex: 1 },
  itemName: { fontSize: 14, fontWeight: '600', color: colors.text },
  itemUnit: { ...typography.xs, color: colors.textMuted, marginTop: 2 },
  itemRight: { alignItems: 'flex-end', gap: 6 },
  itemTotal: { fontSize: 14, fontWeight: '700', color: colors.text },
  qtyRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    backgroundColor: colors.surface, borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.border,
    paddingHorizontal: spacing.sm, paddingVertical: 4,
  },
  qtyBtn: { width: 20, alignItems: 'center' },
  qtyText: { fontSize: 13, fontWeight: '800', color: colors.text, minWidth: 16, textAlign: 'center' },

  // Pricing
  pricingCard: {
    backgroundColor: colors.surface, borderRadius: radius.md,
    padding: spacing.md, gap: spacing.sm,
    marginBottom: spacing.md,
    borderWidth: 1, borderColor: colors.border,
  },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  priceLabel: { fontSize: 13, color: colors.textSub },
  priceValue: { fontSize: 13, color: colors.text, fontWeight: '600' },
  freeText: { color: colors.success, fontWeight: '700' },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 2 },
  totalLabel: { fontSize: 15, fontWeight: '800', color: colors.text },
  totalValue: { fontSize: 16, fontWeight: '900', color: colors.primary },

  // CTA
  cta: {
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    shadowColor: colors.primary, shadowOpacity: 0.45,
    shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 8,
    marginBottom: spacing.md,
  },
  ctaLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  ctaBadge: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.2)',
    alignItems: 'center', justifyContent: 'center',
  },
  ctaBadgeText: { color: '#fff', fontWeight: '900', fontSize: 13 },
  ctaLabel: { fontSize: 15, fontWeight: '900', color: '#000' },
  ctaTotal: { fontSize: 16, fontWeight: '900', color: '#000' },

  // Clear
  clearBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: spacing.xs, paddingVertical: spacing.sm,
  },
  clearBtnText: { fontSize: 13, color: colors.error, fontWeight: '600' },
});

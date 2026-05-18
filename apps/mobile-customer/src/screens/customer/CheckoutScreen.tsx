import React, { useState } from 'react';
import {
  Alert, KeyboardAvoidingView, Linking, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { api } from '../../api';
import { useCart } from '../../context/CartContext';
import { showToast } from '../../components/Toast';
import { colors, radius, spacing, typography } from '../../theme';
import type { CheckoutScreenProps } from '../../navigation/types';

function formatCurrency(paise: number) {
  return `₹${Math.round(paise / 100)}`;
}

type Provider = 'phonepe' | 'paytm' | 'razorpay';

const DELIVERY_FEE = 2900;

const providerLabels: Record<Provider, string> = {
  phonepe: 'PhonePe',
  paytm: 'Paytm',
  razorpay: 'Razorpay',
};

const providerIcons: Record<Provider, string> = {
  phonepe: '💜',
  paytm: '💙',
  razorpay: '💳',
};

export default function CheckoutScreen({ navigation }: CheckoutScreenProps) {
  const { items, restaurantId, restaurantName, totalPaise, clear } = useCart();
  const [address, setAddress] = useState('');
  const [coupon, setCoupon] = useState('');
  const [provider, setProvider] = useState<Provider>('phonepe');
  const [loading, setLoading] = useState(false);

  const deliveryFee = totalPaise > 0 ? DELIVERY_FEE : 0;
  const grandTotal = totalPaise + deliveryFee;

  async function placeOrder() {
    if (!address.trim()) {
      showToast({ message: 'Enter your delivery address', type: 'error' });
      return;
    }
    if (items.length === 0) return;
    setLoading(true);
    try {
      const order = await api.createOrder({
        restaurantId,
        deliveryAddress: address.trim(),
        deliveryLat: 28.6139,
        deliveryLng: 77.209,
        items: items.map(l => ({ name: l.name, quantity: l.quantity, pricePaise: l.pricePaise })),
        couponCode: coupon.trim() || undefined,
        idempotencyKey: `${Date.now()}-${restaurantId}`,
      });

      const payment = await api.createPayment(provider, order.id, order.total_paise);
      const url = payment.deepLinkUrl ?? payment.intentUrl ?? payment.redirectUrl ?? payment.paymentUrl;
      if (url) {
        await Linking.openURL(url).catch(() => {});
      } else {
        showToast({ message: payment.note ?? 'Complete payment in your app', type: 'info' });
      }

      clear();
      showToast({ message: 'Order placed successfully!', type: 'success', duration: 4000 });
      navigation.getParent()?.navigate('OrdersTab', {
        screen: 'OrderDetail',
        params: { orderId: order.id },
      });
    } catch (e) {
      showToast({ message: e instanceof Error ? e.message : 'Could not place order', type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  if (items.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyIcon}>🛒</Text>
        <Text style={styles.emptyTitle}>Your cart is empty</Text>
        <Text style={styles.emptySub}>Add items from a restaurant to get started</Text>
        <Pressable style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.backBtnText}>Browse Restaurants</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

        {/* Restaurant header */}
        <View style={styles.restaurantBadge}>
          <Text style={styles.restaurantIcon}>🏪</Text>
          <Text style={styles.restaurantName} numberOfLines={1}>{restaurantName}</Text>
        </View>

        {/* Cart items */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Your Order</Text>
          {items.map(line => (
            <View key={line.menuItemId} style={styles.cartLine}>
              <View style={[styles.vegDot, { borderColor: line.isVeg ? colors.success : colors.error }]}>
                <View style={[styles.vegInner, { backgroundColor: line.isVeg ? colors.success : colors.error }]} />
              </View>
              <Text style={styles.lineName} numberOfLines={1}>{line.name}</Text>
              <Text style={styles.lineQty}>×{line.quantity}</Text>
              <Text style={styles.linePrice}>{formatCurrency(line.pricePaise * line.quantity)}</Text>
            </View>
          ))}
        </View>

        {/* Pricing */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Bill Details</Text>
          <PricingRow label="Subtotal" value={totalPaise} />
          <PricingRow label="Delivery fee" value={deliveryFee} />
          <View style={styles.divider} />
          <PricingRow label="Total" value={grandTotal} bold />
        </View>

        {/* Delivery address */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Delivery Address</Text>
          <TextInput
            style={styles.input}
            value={address}
            onChangeText={setAddress}
            placeholder="Enter your full delivery address"
            placeholderTextColor={colors.textMuted}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
          />
        </View>

        {/* Coupon */}
        <View style={styles.couponRow}>
          <TextInput
            style={styles.couponInput}
            value={coupon}
            onChangeText={setCoupon}
            placeholder="Coupon code (optional)"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="characters"
          />
          {coupon.length > 0 && (
            <View style={styles.couponApplied}>
              <Text style={styles.couponAppliedText}>Applied ✓</Text>
            </View>
          )}
        </View>

        {/* Payment provider */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Payment Method</Text>
          <View style={styles.providerRow}>
            {(['phonepe', 'paytm', 'razorpay'] as Provider[]).map(p => (
              <Pressable
                key={p}
                style={[styles.providerChip, provider === p && styles.providerChipActive]}
                onPress={() => setProvider(p)}
              >
                <Text style={styles.providerIcon}>{providerIcons[p]}</Text>
                <Text style={[styles.providerLabel, provider === p && styles.providerLabelActive]}>
                  {providerLabels[p]}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Place order CTA */}
        <Pressable
          style={[styles.ctaBtn, loading && styles.ctaBtnDisabled]}
          onPress={placeOrder}
          disabled={loading}
        >
          <Text style={styles.ctaBtnText}>
            {loading ? 'Placing order…' : `Pay ${formatCurrency(grandTotal)}`}
          </Text>
        </Pressable>

        <Text style={styles.disclaimer}>
          You will be redirected to complete payment securely.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function PricingRow({ label, value, bold }: { label: string; value: number; bold?: boolean }) {
  return (
    <View style={styles.pricingRow}>
      <Text style={[styles.pricingLabel, bold && styles.bold]}>{label}</Text>
      <Text style={[styles.pricingValue, bold && styles.pricingValueBold]}>{formatCurrency(value)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md },

  restaurantBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primaryFaded,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: colors.primary,
  },
  restaurantIcon: { fontSize: 16 },
  restaurantName: { color: colors.primary, fontWeight: '700', fontSize: 14 },

  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  sectionLabel: { fontSize: 13, fontWeight: '700', color: colors.textSub, textTransform: 'uppercase', letterSpacing: 0.5 },

  cartLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  vegDot: { width: 14, height: 14, borderRadius: 3, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  vegInner: { width: 7, height: 7, borderRadius: 3.5 },
  lineName: { flex: 1, color: colors.text, fontWeight: '600', fontSize: 14 },
  lineQty: { color: colors.textSub, fontSize: 13, fontWeight: '600' },
  linePrice: { color: colors.text, fontWeight: '700', fontSize: 14, minWidth: 56, textAlign: 'right' },

  pricingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pricingLabel: { color: colors.textSub, fontSize: 14 },
  pricingValue: { color: colors.text, fontSize: 14 },
  pricingValueBold: { color: colors.primary, fontWeight: '900', fontSize: 16 },
  bold: { fontWeight: '700', color: colors.text },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xs },

  input: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    color: colors.text,
    fontSize: 15,
    minHeight: 80,
  },

  couponRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  couponInput: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
  couponApplied: { backgroundColor: colors.successFaded, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 4 },
  couponAppliedText: { color: colors.success, fontWeight: '700', fontSize: 12 },

  providerRow: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  providerChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.surface,
  },
  providerChipActive: { borderColor: colors.primary, backgroundColor: colors.primaryFaded },
  providerIcon: { fontSize: 18 },
  providerLabel: { color: colors.textSub, fontWeight: '700', fontSize: 13 },
  providerLabelActive: { color: colors.primary },

  ctaBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    paddingVertical: spacing.xl,
    alignItems: 'center',
    shadowColor: colors.primary,
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  ctaBtnDisabled: { opacity: 0.6 },
  ctaBtnText: { color: '#fff', fontWeight: '900', fontSize: 17 },

  disclaimer: { ...typography.xs, color: colors.textMuted, textAlign: 'center' },

  empty: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xxxl },
  emptyIcon: { fontSize: 52 },
  emptyTitle: { fontSize: 20, fontWeight: '800', color: colors.text },
  emptySub: { ...typography.sm, color: colors.textSub, textAlign: 'center' },
  backBtn: { marginTop: spacing.md, borderWidth: 1.5, borderColor: colors.primary, borderRadius: radius.md, paddingVertical: spacing.md, paddingHorizontal: spacing.xxl },
  backBtnText: { color: colors.primary, fontWeight: '700', fontSize: 15 },
});

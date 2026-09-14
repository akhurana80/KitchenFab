import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as Location from 'expo-location';
import {
  AppState, KeyboardAvoidingView, Linking, Modal, Platform,
  Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../api';
import { useCart, cartLineUnitPaise } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { showToast } from '../../components/Toast';
import { errorFeedback, selectionTap, successFeedback } from '../../utils/haptics';
import { colors, fontWeights, letterSpacing, modeMeta, radius, shadows, spacing, typography } from '../../theme';
import { Badge, Button, Card, Celebration, EmptyState, FadeSlideIn, PressableScale } from '../../components/ui';
import type { CheckoutScreenProps } from '../../navigation/types';
import PickupInfoModal from '../../components/PickupInfoModal';
import DineInInfoModal from '../../components/DineInInfoModal';
import { SavedAddressesModal } from '../../components/SavedAddressesModal';
import { LegalModal, LegalSection } from '../../components/LegalModal';
import { PaymentSimulatorModal } from '../../components/PaymentSimulatorModal';
function formatCurrency(paise: number) {
  return `₹${Math.round(paise / 100)}`;
}

type PaymentMethod = 'cod' | 'cop' | 'coc' | 'phonepe' | 'paytm' | 'razorpay';

const DELIVERY_FEE = 3900;         // ₹39 — waived on orders ≥ ₹499 (matches backend)
const FREE_DELIVERY_THRESHOLD = 49900;
const PLATFORM_FEE = 900;          // ₹9 — applied on orders ≥ ₹199 (matches backend)
const PLATFORM_FEE_THRESHOLD = 19900;
const TIP_PRESETS = [0, 1000, 2000, 3000];   // No tip / ₹10 / ₹20 / ₹30
const DELIVERY_INSTRUCTION_PRESETS = ['Leave at door', 'Avoid ringing bell', 'Contactless delivery', 'Call on arrival'];

const PAYMENT_METHODS: { key: PaymentMethod; label: string; icon: string; sub: string }[] = [
  { key: 'cod',      label: 'Cash on Delivery', icon: '💵', sub: 'Pay when order arrives'      },
  { key: 'cop',      label: 'Cash on Pickup',   icon: '🏪', sub: 'Collect & pay at restaurant' },
  { key: 'coc',      label: 'Cash at Counter',  icon: '🍽️', sub: 'Pay at the counter when done' },
  { key: 'phonepe',  label: 'PhonePe',          icon: '💜', sub: 'UPI / Wallet'                },
  { key: 'paytm',    label: 'Paytm',            icon: '💙', sub: 'UPI / Wallet'                },
  { key: 'razorpay', label: 'Razorpay',         icon: '💳', sub: 'Card / Net banking'          },
];

const DELIVERY_PAYMENT_METHODS  = PAYMENT_METHODS.filter(m => m.key !== 'cop' && m.key !== 'coc');
const PICKUP_PAYMENT_METHODS    = PAYMENT_METHODS.filter(m => m.key !== 'cod' && m.key !== 'coc');
const DINEIN_PAYMENT_METHODS    = PAYMENT_METHODS.filter(m => m.key !== 'cod' && m.key !== 'cop' && m.key !== 'coc');
const QUICKDINEIN_PAYMENT_METHODS = PAYMENT_METHODS.filter(m => m.key !== 'cod' && m.key !== 'cop');

// Cash on Delivery is capped: an order whose cash-payable amount exceeds ₹500
// must be paid online (UPI / card / net banking). Keeps large sums off doorstep
// cash. Cash on Pickup ('cop') and Cash at Counter ('coc') are exempt — they are
// settled at the restaurant, not handed to a rider on the road.
const CASH_LIMIT_PAISE = 50000;
const CASH_METHODS: PaymentMethod[] = ['cod'];
const isCashMethod = (m: PaymentMethod) => CASH_METHODS.includes(m);

export default function CheckoutScreen({ navigation }: CheckoutScreenProps) {
  const { items, restaurantId, restaurantName, totalPaise, clear, appliedCoupon, clearCouponCode, orderMode, setOrderMode, restaurantSupports, packagingPaise, charges } = useCart();
  const { profile } = useAuth();
  const locationRef = useRef<{ lat: number; lng: number }>({ lat: 28.6139, lng: 77.209 });
  const resumePollRef = useRef<(() => void) | null>(null);
  // Sandbox payment simulator (no live gateway credentials configured) — lets
  // the payment UX/flow be validated with zero third-party registration.
  const [simulator, setSimulator] = useState<{ transactionId: string; provider: 'razorpay' | 'paytm' | 'phonepe'; amountPaise: number } | null>(null);
  const simulatorResolveRef = useRef<((outcome: 'success' | 'failure') => void) | null>(null);
  function showSimulator(params: { transactionId: string; provider: 'razorpay' | 'paytm' | 'phonepe'; amountPaise: number }) {
    return new Promise<'success' | 'failure'>(resolve => {
      simulatorResolveRef.current = resolve;
      setSimulator(params);
    });
  }

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active' && resumePollRef.current) {
        resumePollRef.current();
        resumePollRef.current = null;
      }
    });
    return () => sub.remove();
  }, []);
  const isPickup = orderMode === 'pickup';
  const isDineIn = orderMode === 'dine_in';
  const isQuickDineIn = orderMode === 'quick_dine_in';
  // Gate the "Change order mode" options to what the restaurant offers.
  // null = unknown (cart restored without visiting a restaurant) → allow; backend enforces.
  const modeSupported = (mode: 'delivery' | 'pickup' | 'dine_in' | 'quick_dine_in') =>
    restaurantSupports ? restaurantSupports[mode] : true;
  const [modePicker, setModePicker] = useState(false);
  const [pickupInfoVisible, setPickupInfoVisible] = useState(false);
  const [legalSection, setLegalSection] = useState<LegalSection | null>(null);
  const [dineInInfoVisible, setDineInInfoVisible] = useState(false);
  const [partySize, setPartySize] = useState(2);
  const [selectedDate, setSelectedDate] = useState<string>('asap'); // 'asap' or ISO date string
  const [selectedTime, setSelectedTime] = useState<string | null>(null); // '12:00', '12:30', etc.
  const [address, setAddress] = useState(profile?.default_address ?? '');
  const [savedAddressesVisible, setSavedAddressesVisible] = useState(false);
  const [notes, setNotes] = useState('');
  const [coupon, setCoupon] = useState(appliedCoupon);
  const [couponApplied, setCouponApplied] = useState(!!appliedCoupon);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    isPickup ? 'cop' : isDineIn ? 'phonepe' : isQuickDineIn ? 'coc' : 'cod'
  );
  const [loading, setLoading] = useState(false);
  const [confirmation, setConfirmation] = useState<{ orderId: string; isDineIn: boolean; isPickup: boolean } | null>(null);
  const [celebrationDone, setCelebrationDone] = useState(false);

  useEffect(() => {
    if (!confirmation) return;
    const t = setTimeout(() => {
      navigation.getParent()?.navigate('TrackExploreTab', {
        screen: 'OrderDetail',
        params: { orderId: confirmation.orderId },
      });
      setConfirmation(null);
    }, 2500);
    return () => clearTimeout(t);
  }, [confirmation, navigation]);

  // Tip (delivery only) + delivery instructions to the rider.
  const [tipPaise, setTipPaise] = useState(0);
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const packagingCharge = (isPickup || (!isDineIn && !isQuickDineIn)) && totalPaise > 0 ? packagingPaise : 0;
  const tipCharge = (!isPickup && !isDineIn && !isQuickDineIn) ? tipPaise : 0;
  // Admin-configured per-restaurant charges (from the menu payload); the
  // platform constants remain the fallback when the cart predates them.
  const deliveryFeeRate = charges?.deliveryFeePaise ?? DELIVERY_FEE;
  const freeDeliveryAbove = charges ? charges.freeDeliveryAbovePaise : FREE_DELIVERY_THRESHOLD;
  const platformFeeRate = charges?.platformFeePaise ?? PLATFORM_FEE;
  const platformMin = charges ? charges.platformMinPaise : PLATFORM_FEE_THRESHOLD;
  const gstFoodPct = charges?.gstFoodPercent ?? 5;
  const gstServicesPct = charges?.gstServicesPercent ?? 18;
  const deliveryFee = (isPickup || isDineIn || isQuickDineIn) ? 0
    : (totalPaise > 0 ? ((freeDeliveryAbove != null && totalPaise >= freeDeliveryAbove) ? 0 : deliveryFeeRate) : 0);
  const platformFee = (platformMin == null || totalPaise >= platformMin) ? platformFeeRate : 0;
  // Mirrors the server's GST bifurcation: gst_food % on items + packaging
  // (restaurant supply), gst_services % on platform + delivery fees. Tip untaxed.
  const taxPaise = Math.round((totalPaise + packagingCharge) * gstFoodPct / 100) + Math.round((platformFee + deliveryFee) * gstServicesPct / 100);
  const grandTotal = totalPaise + deliveryFee + taxPaise + platformFee + packagingCharge + tipCharge;

  // OG wallet: auto-apply available balance against the order total (toggleable).
  // Not offered on dine-in (deposit-based bill settled at the table).
  const [walletBalance, setWalletBalance] = useState(0);
  const [useWallet, setUseWallet] = useState(true);
  useEffect(() => {
    let alive = true;
    api.getWalletSummary()
      .then(s => { if (alive) setWalletBalance(Number(s?.wallet?.balance_paise ?? 0)); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  const walletEligible = !isDineIn && walletBalance > 0;
  const walletApplied = walletEligible && useWallet ? Math.min(walletBalance, grandTotal) : 0;
  const payableTotal = grandTotal - walletApplied;

  // Dine-in: 50% deposit. Pickup: 25% deposit now, remaining 75% at the counter.
  const depositPaise = isDineIn ? Math.round(grandTotal / 2) : isPickup ? Math.round(payableTotal * 0.25) : 0;
  const availablePaymentMethods = isDineIn ? DINEIN_PAYMENT_METHODS : isQuickDineIn ? QUICKDINEIN_PAYMENT_METHODS : isPickup ? PICKUP_PAYMENT_METHODS : DELIVERY_PAYMENT_METHODS;

  // Cash on Delivery is capped by the CASH the rider actually collects at the
  // door (payableTotal = grand total − OG wallet credit), not the order value.
  // So a ₹756 order fully covered by wallet (₹0 to pay) allows COD, and ₹300 of
  // wallet on that order (₹456 cash) also allows it — but ₹756 in cash does not.
  const cashAllowed = payableTotal <= CASH_LIMIT_PAISE;

  // If the order crosses the cash cap while a cash method is selected, move the
  // customer to the first available online method so the CTA/summary stay honest.
  useEffect(() => {
    if (!cashAllowed && isCashMethod(paymentMethod)) {
      const firstOnline = availablePaymentMethods.find(m => !isCashMethod(m.key));
      if (firstOnline) setPaymentMethod(firstOnline.key);
    }
  }, [cashAllowed, paymentMethod, availablePaymentMethods]);

  const dateSlots = useMemo(() => {
    const slots = [{ key: 'asap', label: 'Today', sub: 'ASAP' }];
    const now = new Date();
    for (let i = 0; i < 6; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() + i);
      const key = d.toISOString().split('T')[0];
      const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow'
        : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
      slots.push({ key, label, sub: i === 0 ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) });
    }
    return slots;
  }, []);

  const timeSlots = useMemo(() => {
    if (selectedDate === 'asap') return [];
    const slots: string[] = [];
    const now = new Date();
    const isToday = selectedDate === now.toISOString().split('T')[0];
    for (let h = 11; h <= 22; h++) {
      for (const m of [0, 30]) {
        if (h === 22 && m === 30) continue;
        const label = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        if (isToday) {
          const slotTime = new Date();
          slotTime.setHours(h, m, 0, 0);
          if (slotTime <= new Date(now.getTime() + 30 * 60000)) continue;
        }
        slots.push(label);
      }
    }
    return slots;
  }, [selectedDate]);

  const scheduledAt = useMemo(() => {
    if (selectedDate === 'asap' || !selectedTime) return undefined;
    const [h, m] = selectedTime.split(':').map(Number);
    const d = new Date(selectedDate);
    d.setHours(h, m, 0, 0);
    return d.toISOString();
  }, [selectedDate, selectedTime]);

  function applyCoupon() {
    if (!coupon.trim()) return;
    // Coupon validation happens server-side on order creation; here we just mark it staged
    setCouponApplied(true);
    successFeedback();
    showToast({ message: `Coupon "${coupon.trim()}" will be applied`, type: 'success' });
  }

  function clearCoupon() {
    selectionTap();
    setCoupon('');
    setCouponApplied(false);
    clearCouponCode();
  }

  async function placeOrder() {
    if (!isPickup && !isDineIn && !isQuickDineIn && !address.trim()) {
      errorFeedback();
      showToast({ message: 'Enter your delivery address', type: 'error' });
      return;
    }
    if (isDineIn && selectedDate !== 'asap' && !selectedTime) {
      errorFeedback();
      showToast({ message: 'Select a time slot to continue', type: 'error' });
      return;
    }
    // Cash cap guard — the UI blocks this, but never place a cash order over the
    // limit even if state slips through (e.g. total changed after selection).
    if (isCashMethod(paymentMethod) && !cashAllowed) {
      errorFeedback();
      showToast({ message: `Cash on Delivery is only for amounts up to ${formatCurrency(CASH_LIMIT_PAISE)}. Please choose an online payment method.`, type: 'error' });
      return;
    }
    if (items.length === 0) return;
    setLoading(true);
    try {
      if (!isPickup && !isDineIn && !isQuickDineIn) {
        const { status } = await Location.requestForegroundPermissionsAsync().catch(() => ({ status: 'denied' as const }));
        if (status === 'granted') {
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
          if (pos) locationRef.current = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        }
      }
      const order = await api.createOrder({
        restaurantId,
        orderType: orderMode,
        ...(isDineIn ? { partySize, ...(scheduledAt ? { scheduledAt } : {}) } : {}),
        ...(!isPickup && !isDineIn && !isQuickDineIn ? {
          deliveryAddress: address.trim(),
          deliveryLat: locationRef.current.lat,
          deliveryLng: locationRef.current.lng,
        } : {}),
        items: items.map(l => ({ name: l.name, quantity: l.quantity, pricePaise: l.pricePaise, modifiers: l.modifiers, menuItemId: l.menuItemId, variantId: l.variantId, optionIds: l.optionIds })),
        notes: notes.trim() || undefined,
        tipPaise: tipCharge > 0 ? tipCharge : undefined,
        deliveryInstructions: (!isPickup && !isDineIn && !isQuickDineIn && deliveryInstructions.trim()) ? deliveryInstructions.trim() : undefined,
        // Send the FULL available balance as intent; the server caps it at the
        // authoritative order total (min(balance, total)). Capping here by the
        // client's own grandTotal under-applied the wallet whenever the client
        // estimate was lower than the server's real total — leaving a phantom
        // COD remainder and a cancel-refund smaller than the order total.
        walletApplyPaise: walletEligible && useWallet ? walletBalance : undefined,
        // Recorded on the order so cancellation refunds can tell cash (nothing
        // collected up front) from online (sandbox-prepaid → full refund).
        paymentMethod,
        couponCode: couponApplied ? coupon.trim() : undefined,
        idempotencyKey: `${Date.now()}-${restaurantId}`,
      });

      // Server is authoritative on how much the wallet actually covered.
      const payableAfterWallet = order.amountPayablePaise ?? order.totalPaise;

      // Wallet covered the whole order → no gateway charge needed.
      if (!isPickup && !isDineIn && !isQuickDineIn && payableAfterWallet > 0
          && paymentMethod !== 'cod' && paymentMethod !== 'cop' && paymentMethod !== 'coc') {
        try {
          const payment = await api.createPayment(paymentMethod, order.id, payableAfterWallet);
          if (payment.simulated && payment.transactionId) {
            // No live gateway credentials configured — resolve via the in-app
            // sandbox simulator instead of a real checkout redirect.
            const outcome = await showSimulator({
              transactionId: payment.transactionId,
              provider: paymentMethod as 'razorpay' | 'paytm' | 'phonepe',
              amountPaise: order.totalPaise,
            });
            showToast(outcome === 'success'
              ? { message: 'Payment successful! (sandbox)', type: 'success' }
              : { message: 'Payment failed (sandbox). Your order is placed — pay on delivery.', type: 'info' });
          } else {
            const url = payment.deepLinkUrl ?? payment.intentUrl ?? payment.redirectUrl ?? payment.paymentUrl;
            if (url) {
              // Store poll so AppState 'active' listener can restart it when user returns
              const startPoll = () => {
                showToast({ message: 'Verifying payment…', type: 'info', duration: 30000 });
                let attempts = 0;
                const maxAttempts = 10;
                const poll = async (): Promise<void> => {
                  if (attempts >= maxAttempts) {
                    showToast({ message: 'Could not verify payment. Check your order status.', type: 'error' });
                    return;
                  }
                  attempts++;
                  try {
                    const ps = await api.paymentStatus(order.id);
                    if (ps.state === 'success') {
                      showToast({ message: 'Payment successful!', type: 'success' });
                      return;
                    } else if (ps.state === 'failure') {
                      showToast({ message: 'Payment failed. Try again from your order.', type: 'error' });
                      return;
                    }
                  } catch { /* ignore, keep polling */ }
                  await new Promise<void>(resolve => setTimeout(resolve, 3000));
                  return poll();
                };
                poll().catch(() => {});
              };
              resumePollRef.current = startPoll;
              await Linking.openURL(url).catch(() => {});
            } else {
              showToast({ message: payment.note ?? 'Complete payment in your app', type: 'info' });
            }
          }
        } catch {
          showToast({ message: 'Payment link unavailable. Your order is placed — pay on delivery.', type: 'info' });
        }
      }

      clear();
      successFeedback();

      if (isQuickDineIn) {
        navigation.replace('QuickDineInTable', { orderId: order.id, totalPaise: order.totalPaise });
        return;
      }

      setCelebrationDone(false);
      setConfirmation({ orderId: order.id, isDineIn, isPickup });
    } catch (e) {
      errorFeedback();
      showToast({ message: e instanceof Error ? e.message : 'Could not place order', type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  if (items.length === 0) {
    return (
      <View style={styles.empty}>
        <EmptyState
          icon="🛒"
          title="Your cart is empty"
          subtitle="Add items from a restaurant to get started"
          cta={{ label: 'Browse Restaurants', onPress: () => navigation.goBack() }}
        />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

        {/* Restaurant header + mode indicator inline */}
        <FadeSlideIn>
          <View style={styles.restaurantRow}>
            <View style={styles.restaurantBadge}>
              <Text style={styles.restaurantIcon}>🏪</Text>
              <Text style={styles.restaurantName} numberOfLines={1}>{restaurantName}</Text>
            </View>
            <PressableScale
              style={[styles.modePill, { borderColor: modeMeta[orderMode].color, backgroundColor: modeMeta[orderMode].faded }]}
              onPress={() => { selectionTap(); setModePicker(true); }}
            >
              <Ionicons name={modeMeta[orderMode].icon} size={13} color={modeMeta[orderMode].color} />
              <Text style={[styles.modePillText, { color: modeMeta[orderMode].color }]}>
                {modeMeta[orderMode].label}
              </Text>
              <Text style={styles.modePillChange}>Change</Text>
            </PressableScale>
          </View>
        </FadeSlideIn>

        {/* Cart items */}
        <FadeSlideIn delay={60}>
          <Card elevation="sm" style={styles.cardGap}>
            <Text style={styles.sectionLabel}>Your Order</Text>
            {items.map(line => (
              <View key={line.lineKey} style={styles.cartLine}>
                <View style={[styles.vegDot, { borderColor: line.isVeg ? colors.success : colors.error }]}>
                  <View style={[styles.vegInner, { backgroundColor: line.isVeg ? colors.success : colors.error }]} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.lineName} numberOfLines={1}>{line.name}</Text>
                  {(line.modifiers ?? []).length > 0 && (
                    <Text style={styles.lineMods} numberOfLines={2}>
                      {line.modifiers!.map(m => m.name).join(', ')}
                    </Text>
                  )}
                </View>
                <Text style={styles.lineQty}>×{line.quantity}</Text>
                <Text style={styles.linePrice}>{formatCurrency(cartLineUnitPaise(line) * line.quantity)}</Text>
              </View>
            ))}
          </Card>
        </FadeSlideIn>

        {/* Dine-In party size picker */}
        {isDineIn && (
          <FadeSlideIn delay={120}>
            <Card elevation="sm" style={styles.cardGap}>
              <Text style={styles.sectionLabel}>Party Size</Text>
              <View style={styles.partySizeRow}>
                {[1, 2, 3, 4, 5, 6, 7, 8].map(n => (
                  <PressableScale
                    key={n}
                    scaleTo={0.92}
                    style={[styles.partySizeBtn, partySize === n && styles.partySizeBtnActive]}
                    onPress={() => { selectionTap(); setPartySize(n); }}
                  >
                    <Text style={[styles.partySizeBtnText, partySize === n && styles.partySizeBtnTextActive]}>{n}</Text>
                  </PressableScale>
                ))}
              </View>
              <Text style={styles.partySizeHint}>Number of guests (including yourself)</Text>
            </Card>
          </FadeSlideIn>
        )}

        {/* Dine-In date & time slot picker */}
        {isDineIn && (
          <FadeSlideIn delay={180}>
            <Card elevation="sm" style={styles.cardGap}>
              <Text style={styles.sectionLabel}>Select Date & Time</Text>
              {/* Date chips */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.dateScrollView}
                contentContainerStyle={styles.dateRow}
              >
                {dateSlots.map(slot => (
                  <PressableScale
                    key={slot.key}
                    style={[styles.dateChip, selectedDate === slot.key && styles.dateChipActive]}
                    onPress={() => { selectionTap(); setSelectedDate(slot.key); setSelectedTime(null); }}
                  >
                    <Text style={[styles.dateChipText, selectedDate === slot.key && styles.dateChipTextActive]}>{slot.label}</Text>
                    {slot.sub ? (
                      <Text style={[styles.dateChipSub, selectedDate === slot.key && styles.dateChipSubActive]}>{slot.sub}</Text>
                    ) : null}
                  </PressableScale>
                ))}
              </ScrollView>
              {/* Time chips */}
              {selectedDate === 'asap' ? (
                <Text style={styles.asapHint}>Restaurant will seat you as soon as possible. Select a specific date above to pre-book a time.</Text>
              ) : timeSlots.length === 0 ? (
                <Text style={styles.noSlotsText}>No available slots for this date</Text>
              ) : (
                <View style={styles.timeGrid}>
                  {timeSlots.map(slot => (
                    <PressableScale
                      key={slot}
                      style={[styles.timeSlot, selectedTime === slot && styles.timeSlotActive]}
                      onPress={() => { selectionTap(); setSelectedTime(slot); }}
                    >
                      <Text style={[styles.timeSlotText, selectedTime === slot && styles.timeSlotTextActive]}>{slot}</Text>
                    </PressableScale>
                  ))}
                </View>
              )}
            </Card>
          </FadeSlideIn>
        )}

        {/* Pricing */}
        <FadeSlideIn delay={120}>
          <Card elevation="sm" style={styles.cardGap}>
            <Text style={styles.sectionLabel}>Bill Details</Text>
            <PricingRow label="Subtotal" value={totalPaise} />
            <PricingRow label="Delivery fee" value={deliveryFee} free={deliveryFee === 0 && totalPaise > 0} />
            <PricingRow label="GST (govt. taxes)" value={taxPaise} />
            {platformFee > 0 && <PricingRow label="Platform fee" value={platformFee} />}
            {packagingCharge > 0 && <PricingRow label="Packaging charge" value={packagingCharge} />}
            {tipCharge > 0 && <PricingRow label="Tip for rider" value={tipCharge} />}
            {couponApplied && <PricingRow label={`Coupon (${coupon})`} value={0} note="Applied at checkout" />}
            <View style={styles.divider} />
            <PricingRow label="Total" value={grandTotal} bold />
            {walletEligible && (
              <View style={styles.walletRow}>
                <View style={styles.walletRowLeft}>
                  <Ionicons name="wallet-outline" size={16} color={colors.success} />
                  <View>
                    <Text style={styles.walletRowLabel}>Use OG wallet</Text>
                    <Text style={styles.walletRowSub}>Balance {formatCurrency(walletBalance)}</Text>
                  </View>
                </View>
                <Switch
                  value={useWallet}
                  onValueChange={setUseWallet}
                  trackColor={{ false: colors.border, true: colors.success }}
                  thumbColor="#fff"
                />
              </View>
            )}
            {walletApplied > 0 && (
              <>
                <PricingRow label="Wallet credit" value={-walletApplied} note="Applied to this order" />
                <PricingRow label="To pay" value={payableTotal} bold />
              </>
            )}
            {grandTotal >= 1000 && (
              <View style={styles.pointsRow}>
                <Ionicons name="star" size={12} color={colors.primary} />
                <Text style={styles.pointsText}>
                  You'll earn ~{Math.floor(grandTotal / 1000)} pts on this order
                </Text>
              </View>
            )}
            {isDineIn && (
              <>
                <View style={styles.divider} />
                <PricingRow label="Deposit now (50%)" value={depositPaise} note="Paid after restaurant confirms" />
                <PricingRow label="Remaining (50%)" value={grandTotal - depositPaise} note="Paid when bill is sent" />
              </>
            )}
            {isPickup && (
              <>
                <View style={styles.divider} />
                <PricingRow label="Deposit (25%)" value={depositPaise} note="Charged after restaurant confirms" />
                <PricingRow label="Remaining (75%)" value={grandTotal - depositPaise} note="Paid at the counter" />
              </>
            )}
          </Card>
        </FadeSlideIn>

        {/* Delivery address (delivery only) */}
        {!isPickup && !isDineIn && (
          <FadeSlideIn delay={180}>
            <Card elevation="sm" style={styles.cardGap}>
              <View style={styles.addressHeaderRow}>
                <Text style={styles.sectionLabel}>Delivery Address</Text>
                <PressableScale
                  style={styles.savedAddrBtn}
                  scaleTo={0.94}
                  haptic
                  onPress={() => setSavedAddressesVisible(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Choose a saved address"
                >
                  <Ionicons name="bookmark-outline" size={14} color={colors.primary} />
                  <Text style={styles.savedAddrBtnText}>Saved</Text>
                </PressableScale>
              </View>
              <TextInput
                style={styles.input}
                value={address}
                onChangeText={setAddress}
                placeholder="Enter your full delivery address"
                placeholderTextColor={colors.textMuted}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                accessibilityLabel="Delivery address"
              />
            </Card>
          </FadeSlideIn>
        )}

        {/* Delivery instructions to rider (delivery only) */}
        {!isPickup && !isDineIn && !isQuickDineIn && (
          <FadeSlideIn delay={200}>
            <Card elevation="sm" style={styles.cardGap}>
              <Text style={styles.sectionLabel}>Delivery Instructions</Text>
              <View style={styles.chipRow}>
                {DELIVERY_INSTRUCTION_PRESETS.map(preset => {
                  const active = deliveryInstructions.trim() === preset;
                  return (
                    <Pressable
                      key={preset}
                      onPress={() => { selectionTap(); setDeliveryInstructions(active ? '' : preset); }}
                      style={[styles.choiceChip, active && styles.choiceChipActive]}
                    >
                      <Text style={[styles.choiceChipText, active && styles.choiceChipTextActive]}>{preset}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextInput
                style={[styles.input, { minHeight: 44, marginTop: 8 }]}
                value={deliveryInstructions}
                onChangeText={setDeliveryInstructions}
                placeholder="Add a note for the rider (gate code, landmark…)"
                placeholderTextColor={colors.textMuted}
                maxLength={300}
              />
            </Card>
          </FadeSlideIn>
        )}

        {/* Tip the rider (delivery only) */}
        {!isPickup && !isDineIn && !isQuickDineIn && (
          <FadeSlideIn delay={220}>
            <Card elevation="sm" style={styles.cardGap}>
              <Text style={styles.sectionLabel}>Tip your rider</Text>
              <Text style={styles.tipHint}>100% of your tip goes to the delivery partner.</Text>
              <View style={styles.chipRow}>
                {TIP_PRESETS.map(amt => {
                  const active = tipPaise === amt;
                  return (
                    <Pressable
                      key={amt}
                      onPress={() => { selectionTap(); setTipPaise(active ? 0 : amt); }}
                      style={[styles.choiceChip, active && styles.choiceChipActive]}
                    >
                      <Text style={[styles.choiceChipText, active && styles.choiceChipTextActive]}>
                        {amt === 0 ? 'No tip' : formatCurrency(amt)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Card>
          </FadeSlideIn>
        )}

        {/* Special instructions */}
        <FadeSlideIn delay={240}>
          <Card elevation="sm" style={styles.cardGap}>
            <Text style={styles.sectionLabel}>Special Instructions</Text>
            <TextInput
              style={[styles.input, { minHeight: 60 }]}
              value={notes}
              onChangeText={setNotes}
              placeholder="E.g. no onions, extra spicy, ring bell… (optional)"
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={2}
              textAlignVertical="top"
            />
          </Card>
        </FadeSlideIn>

        {/* Coupon */}
        <FadeSlideIn delay={300}>
          <Card elevation="sm" noPadding style={styles.couponCard}>
            <Ionicons name="pricetag-outline" size={16} color={couponApplied ? colors.success : colors.textMuted} />
            <TextInput
              style={styles.couponInput}
              value={coupon}
              onChangeText={t => { setCoupon(t); if (couponApplied) setCouponApplied(false); }}
              placeholder="Enter coupon code"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="characters"
              editable={!couponApplied}
            />
            {couponApplied ? (
              <PressableScale scaleTo={0.85} onPress={clearCoupon} hitSlop={8}>
                <Ionicons name="close-circle" size={20} color={colors.success} />
              </PressableScale>
            ) : (
              <PressableScale
                scaleTo={0.92}
                style={[styles.applyBtn, !coupon.trim() && { opacity: 0.4 }]}
                onPress={applyCoupon}
                disabled={!coupon.trim()}
              >
                <Text style={styles.applyBtnText}>Apply</Text>
              </PressableScale>
            )}
          </Card>
        </FadeSlideIn>

        {/* Payment method */}
        <FadeSlideIn delay={360}>
          <Card elevation="sm" style={styles.cardGap}>
            <Text style={styles.sectionLabel}>Payment Method</Text>
            {availablePaymentMethods.some(m => isCashMethod(m.key)) && !cashAllowed && (
              <View style={styles.cashLimitBanner}>
                <Ionicons name="information-circle" size={18} color={colors.warning} style={{ marginTop: 1 }} />
                <Text style={styles.cashLimitText}>
                  Cash on Delivery is only for amounts up to {formatCurrency(CASH_LIMIT_PAISE)}. This order needs more than that in cash — pay by UPI, card, or net banking (or use OG wallet to bring the cash amount down).
                </Text>
              </View>
            )}
            {availablePaymentMethods.map(m => {
              const disabled = isCashMethod(m.key) && !cashAllowed;
              return (
                <PressableScale
                  key={m.key}
                  disabled={disabled}
                  style={[
                    styles.methodRow,
                    paymentMethod === m.key && styles.methodRowActive,
                    disabled && styles.methodRowDisabled,
                  ]}
                  onPress={() => {
                    if (disabled) {
                      errorFeedback();
                      showToast({ message: `Cash on Delivery is only for amounts up to ${formatCurrency(CASH_LIMIT_PAISE)}. Apply OG wallet or choose an online option to continue.`, type: 'info' });
                      return;
                    }
                    selectionTap();
                    setPaymentMethod(m.key);
                  }}
                >
                  <Text style={[styles.methodIcon, disabled && styles.methodTextDisabled]}>{m.icon}</Text>
                  <View style={styles.methodBody}>
                    <Text style={[styles.methodLabel, paymentMethod === m.key && styles.methodLabelActive, disabled && styles.methodTextDisabled]}>{m.label}</Text>
                    <Text style={[styles.methodSub, disabled && styles.methodTextDisabled]}>
                      {disabled ? `Cash amount over ${formatCurrency(CASH_LIMIT_PAISE)}` : m.sub}
                    </Text>
                  </View>
                  {!disabled && (
                    <View style={[styles.radio, paymentMethod === m.key && styles.radioActive]}>
                      {paymentMethod === m.key && <View style={styles.radioInner} />}
                    </View>
                  )}
                </PressableScale>
              );
            })}
          </Card>
        </FadeSlideIn>

        {/* Place order CTA */}
        <FadeSlideIn delay={420}>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            loading={loading}
            style={styles.ctaBtn}
            onPress={placeOrder}
            label={
              loading ? 'Placing order…'
                : isDineIn
                ? scheduledAt
                  ? `Book ${selectedTime} Table · Deposit after confirm`
                  : `Request Table · Deposit after confirm`
                : isQuickDineIn ? `Place Instant Table Order · ${formatCurrency(payableTotal)}`
                : isPickup ? `Place Pickup Order · ${formatCurrency(payableTotal)}`
                : payableTotal === 0 ? `Place Order · Paid by wallet`
                : paymentMethod === 'cod' ? `Place Order · ${formatCurrency(payableTotal)}`
                : `Pay ${formatCurrency(payableTotal)}`
            }
          />

          <Text style={styles.terms}>
            By placing this order you agree to our{' '}
            <Text style={styles.termsLink} onPress={() => setLegalSection('terms')}>Terms of Service</Text>
            {' '}and{' '}
            <Text style={styles.termsLink} onPress={() => setLegalSection('privacy')}>Privacy Policy</Text>
          </Text>
        </FadeSlideIn>

      </ScrollView>

      {/* Mode picker sheet */}
      <Modal visible={modePicker} transparent animationType="slide" onRequestClose={() => setModePicker(false)}>
        <Pressable style={styles.pickerOverlay} onPress={() => setModePicker(false)}>
          <Pressable style={styles.pickerSheet} onPress={e => e.stopPropagation()}>
            <View style={styles.pickerHandle} />
            <Text style={styles.pickerTitle}>Change Order Mode</Text>

            {modeSupported('delivery') && (
            <PressableScale
              style={[styles.pickerOption, orderMode === 'delivery' && styles.pickerOptionActive]}
              onPress={() => {
                selectionTap();
                setOrderMode('delivery');
                setPaymentMethod('cod');
                setModePicker(false);
              }}
            >
              <View style={[styles.pickerIconWrap, orderMode === 'delivery' && styles.pickerIconWrapDelivery]}>
                <Ionicons name={modeMeta.delivery.icon} size={22} color={orderMode === 'delivery' ? colors.onPrimary : colors.textMuted} />
              </View>
              <View style={styles.pickerOptionBody}>
                <Text style={[styles.pickerOptionLabel, orderMode === 'delivery' && styles.pickerOptionLabelDelivery]}>Home Delivery</Text>
                <Text style={styles.pickerOptionSub}>30–45 min · ₹39 delivery fee</Text>
              </View>
              {orderMode === 'delivery' && <Ionicons name="checkmark-circle" size={22} color={colors.primary} />}
            </PressableScale>
            )}

            {modeSupported('pickup') && (
            <PressableScale
              style={[styles.pickerOption, isPickup && styles.pickerOptionActivePickup]}
              onPress={() => {
                selectionTap();
                setModePicker(false);
                if (!isPickup) setPickupInfoVisible(true);
              }}
            >
              <View style={[styles.pickerIconWrap, isPickup && styles.pickerIconWrapPickup]}>
                <Ionicons name={modeMeta.pickup.icon} size={22} color={isPickup ? colors.onPrimary : colors.textMuted} />
              </View>
              <View style={styles.pickerOptionBody}>
                <Text style={[styles.pickerOptionLabel, isPickup && styles.pickerOptionLabelPickup]}>Pickup at Counter</Text>
                <Text style={styles.pickerOptionSub}>No delivery fee · Always fresh</Text>
              </View>
              {isPickup && <Ionicons name="checkmark-circle" size={22} color={colors.success} />}
            </PressableScale>
            )}

            {modeSupported('dine_in') && (
            <PressableScale
              style={[styles.pickerOption, isDineIn && styles.pickerOptionActiveDineIn]}
              onPress={() => {
                selectionTap();
                setModePicker(false);
                if (!isDineIn) setDineInInfoVisible(true);
              }}
            >
              <View style={[styles.pickerIconWrap, isDineIn && styles.pickerIconWrapDineIn]}>
                <Ionicons name={modeMeta.dine_in.icon} size={22} color={isDineIn ? colors.onDark : colors.textMuted} />
              </View>
              <View style={styles.pickerOptionBody}>
                <Text style={[styles.pickerOptionLabel, isDineIn && styles.pickerOptionLabelDineIn]}>Dine-In</Text>
                <Text style={styles.pickerOptionSub}>Sit & eat · Pay deposit to hold table</Text>
              </View>
              {isDineIn && <Ionicons name="checkmark-circle" size={22} color={modeMeta.dine_in.color} />}
            </PressableScale>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Pickup info modal — shown when switching to pickup from checkout */}
      <PickupInfoModal
        visible={pickupInfoVisible}
        onConfirm={() => {
          setOrderMode('pickup');
          setPaymentMethod('cop');
          setPickupInfoVisible(false);
        }}
        onDismiss={() => {
          setPickupInfoVisible(false);
        }}
      />

      {/* Dine-in info modal — shown when switching to dine-in from checkout */}
      <DineInInfoModal
        visible={dineInInfoVisible}
        onConfirm={() => {
          setDineInInfoVisible(false);
          navigation.getParent()?.navigate('HomeTab', { screen: 'DineIn' });
        }}
        onDismiss={() => {
          setDineInInfoVisible(false);
        }}
      />

      {/* Saved addresses picker — fills the delivery address field on select */}
      <LegalModal
        visible={legalSection !== null}
        section={legalSection ?? 'terms'}
        onClose={() => setLegalSection(null)}
      />

      <SavedAddressesModal
        visible={savedAddressesVisible}
        onClose={() => setSavedAddressesVisible(false)}
        onSelect={(picked) => setAddress(picked)}
      />

      {/* Sandbox payment simulator — shown only when the gateway has no live credentials */}
      {simulator && (
        <PaymentSimulatorModal
          visible={!!simulator}
          provider={simulator.provider}
          amountPaise={simulator.amountPaise}
          transactionId={simulator.transactionId}
          onDone={(outcome) => {
            simulatorResolveRef.current?.(outcome);
            simulatorResolveRef.current = null;
            setSimulator(null);
          }}
        />
      )}

      {/* Order confirmation overlay */}
      <Modal visible={!!confirmation} transparent animationType="fade">
        <View style={styles.confirmOverlay}>
          <FadeSlideIn fromY={20} style={styles.confirmCardWrap}>
            <Card elevation="lg" style={styles.confirmCard}>
              {celebrationDone ? (
                <View style={styles.confirmIconWrap}>
                  <Ionicons name="checkmark" size={42} color={colors.onDark} />
                </View>
              ) : (
                <View style={styles.confirmCelebration}>
                  <Celebration
                    visible={!!confirmation}
                    accent={modeMeta[orderMode].color}
                    onDone={() => setCelebrationDone(true)}
                  />
                </View>
              )}
              <Text style={styles.confirmTitle}>
                {confirmation?.isDineIn ? 'Table Requested!' : 'Order Placed!'}
              </Text>
              <Text style={styles.confirmSub}>
                {confirmation?.isDineIn
                  ? 'Restaurant will confirm your table within 15 min'
                  : confirmation?.isPickup
                  ? 'Your order is confirmed — head over when ready!'
                  : 'Your order is confirmed and on its way!'}
              </Text>
              <Text style={styles.confirmRestaurant}>{restaurantName}</Text>
              <Text style={styles.confirmHint}>Taking you to order details…</Text>
            </Card>
          </FadeSlideIn>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function PricingRow({ label, value, bold, note, free }: { label: string; value: number; bold?: boolean; note?: string; free?: boolean }) {
  return (
    <View style={styles.pricingRow}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.pricingLabel, bold && styles.bold]}>{label}</Text>
        {note && <Text style={styles.pricingNote}>{note}</Text>}
      </View>
      {free ? (
        <Badge label="FREE" color={colors.success} size="sm" />
      ) : (
        <Text style={[styles.pricingValue, bold && styles.pricingValueBold, value < 0 && { color: colors.success }]}>
          {value === 0 && note ? '—' : value < 0 ? `− ${formatCurrency(-value)}` : formatCurrency(value)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md },

  addressHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  savedAddrBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 12, paddingVertical: 7, minHeight: 44 - 14, borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.primaryFaded,
  },
  savedAddrBtnText: { color: colors.primary, fontSize: 12.5, fontWeight: fontWeights.bold },

  restaurantRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
  },
  restaurantBadge: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    backgroundColor: colors.primaryFaded, borderRadius: radius.md,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderWidth: 1, borderColor: colors.primary,
  },
  restaurantIcon: { fontSize: 16 },
  restaurantName: { color: colors.primary, fontWeight: fontWeights.bold, fontSize: 14, letterSpacing: letterSpacing.snug },

  cardGap: { gap: spacing.sm },
  sectionLabel: {
    fontSize: 12, fontWeight: fontWeights.bold, color: colors.textSub,
    textTransform: 'uppercase', letterSpacing: letterSpacing.wider,
  },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  choiceChip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.full,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface,
  },
  choiceChipActive: { borderColor: colors.primary, backgroundColor: colors.primaryFaded },
  choiceChipText: { color: colors.textSub, fontSize: 13, fontWeight: fontWeights.semibold },
  choiceChipTextActive: { color: colors.primary },
  tipHint: { ...typography.xs, color: colors.textMuted, marginTop: 2 },

  cartLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  vegDot: { width: 14, height: 14, borderRadius: 3, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  vegInner: { width: 7, height: 7, borderRadius: 3.5 },
  lineName: { color: colors.text, fontWeight: fontWeights.semibold, fontSize: 14 },
  lineMods: { color: colors.textSub, fontSize: 12, marginTop: 2 },
  lineQty: { color: colors.textSub, fontSize: 13, fontWeight: fontWeights.semibold },
  linePrice: { color: colors.text, fontWeight: fontWeights.bold, fontSize: 14, minWidth: 56, textAlign: 'right' },

  pricingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  pricingLabel: { color: colors.textSub, fontSize: 14 },
  pricingNote: { ...typography.xs, color: colors.success, marginTop: 1 },
  pricingValue: { color: colors.text, fontSize: 14 },
  pricingValueBold: { color: colors.primary, fontWeight: fontWeights.black, fontSize: 16 },
  bold: { fontWeight: fontWeights.bold, color: colors.text },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
  walletRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.xs, marginTop: spacing.xs },
  walletRowLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  walletRowLabel: { color: colors.text, fontSize: 14, fontWeight: fontWeights.semibold },
  walletRowSub: { ...typography.xs, color: colors.textSub, marginTop: 1 },
  pointsRow: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: colors.primaryFaded,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.xs,
    alignSelf: 'flex-start',
  },
  pointsText: { fontSize: 12, fontWeight: fontWeights.bold, color: colors.primary },

  input: {
    backgroundColor: colors.surface, borderRadius: radius.sm,
    borderWidth: 1, borderColor: colors.border,
    padding: spacing.md, color: colors.text, fontSize: 15, minHeight: 80,
  },

  couponCard: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
  },
  couponInput: { flex: 1, color: colors.text, fontSize: 15, fontWeight: fontWeights.semibold },
  applyBtn: {
    backgroundColor: colors.primaryFaded, borderRadius: radius.sm,
    paddingHorizontal: spacing.md, paddingVertical: spacing.xs,
    borderWidth: 1, borderColor: colors.primary,
  },
  applyBtnText: { color: colors.primary, fontWeight: fontWeights.heavy, fontSize: 13 },

  methodRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    padding: spacing.md, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  methodRowActive: { borderColor: colors.primary, backgroundColor: colors.primaryFaded },
  methodRowDisabled: { opacity: 0.5, backgroundColor: colors.surface },
  methodIcon: { fontSize: 22, width: 32, textAlign: 'center' },
  methodBody: { flex: 1 },
  methodLabel: { fontSize: 14, fontWeight: fontWeights.bold, color: colors.text },
  methodLabelActive: { color: colors.primary },
  methodSub: { ...typography.xs, color: colors.textMuted, marginTop: 2 },
  methodTextDisabled: { color: colors.textMuted },
  cashLimitBanner: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm,
    padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.sm,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderWidth: 1, borderColor: 'rgba(245,158,11,0.35)',
  },
  cashLimitText: { ...typography.xs, color: colors.text, flex: 1, lineHeight: 17 },
  radio: {
    width: 20, height: 20, borderRadius: 10,
    borderWidth: 2, borderColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  radioActive: { borderColor: colors.primary },
  radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },

  ctaBtn: { ...shadows.glow },

  terms: { ...typography.xs, color: colors.textMuted, textAlign: 'center', lineHeight: 18, marginTop: spacing.md },
  termsLink: { color: colors.primary, fontWeight: fontWeights.semibold },

  modePill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    borderRadius: radius.md, borderWidth: 1,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.xs,
  },
  modePillDelivery: {
    backgroundColor: colors.primaryFaded, borderColor: colors.primary,
  },
  modePillPickup: {
    backgroundColor: colors.successFaded, borderColor: colors.success,
  },
  modePillDineIn: {
    backgroundColor: colors.infoFaded, borderColor: colors.info,
  },
  modePillText: { fontSize: 13, fontWeight: fontWeights.bold },
  modePillTextDelivery: { color: colors.primary },
  modePillTextPickup: { color: colors.success },
  modePillTextDineIn: { color: colors.info },
  modePillChange: { fontSize: 13, fontWeight: fontWeights.semibold, color: colors.textMuted },

  pickerOverlay: {
    flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end',
  },
  pickerSheet: {
    backgroundColor: colors.card, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl,
    padding: spacing.xl, paddingBottom: 36, gap: spacing.md,
    borderTopWidth: 1, borderColor: colors.border,
  },
  pickerHandle: {
    width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border,
    alignSelf: 'center', marginBottom: spacing.sm,
  },
  pickerTitle: {
    fontSize: 17, fontWeight: fontWeights.heavy, color: colors.text,
    letterSpacing: letterSpacing.snug, marginBottom: spacing.xs,
  },
  pickerOption: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    padding: spacing.md, borderRadius: radius.lg,
    borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface,
  },
  pickerOptionActive: { borderColor: colors.primary, backgroundColor: colors.primaryFaded },
  pickerOptionActivePickup: { borderColor: colors.success, backgroundColor: colors.successFaded },
  pickerOptionActiveDineIn: { borderColor: modeMeta.dine_in.color, backgroundColor: modeMeta.dine_in.faded },
  pickerIconWrap: {
    width: 46, height: 46, borderRadius: 23, backgroundColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  pickerIconWrapDelivery: { backgroundColor: colors.primary },
  pickerIconWrapPickup: { backgroundColor: colors.success },
  pickerIconWrapDineIn: { backgroundColor: modeMeta.dine_in.color },
  pickerOptionBody: { flex: 1 },
  pickerOptionLabel: { fontSize: 15, fontWeight: fontWeights.bold, color: colors.textSub },
  pickerOptionLabelDelivery: { color: colors.primary },
  pickerOptionLabelPickup: { color: colors.success },
  pickerOptionLabelDineIn: { color: modeMeta.dine_in.color },
  pickerOptionSub: { fontSize: 12, color: colors.textMuted, marginTop: 2 },

  dateScrollView: { marginHorizontal: -spacing.sm },
  dateRow: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.sm, paddingBottom: spacing.xs },
  dateChip: {
    alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border,
    backgroundColor: colors.surface, minWidth: 70,
  },
  dateChipActive: { borderColor: colors.info, backgroundColor: colors.infoFaded },
  dateChipText: { fontSize: 13, fontWeight: fontWeights.bold, color: colors.textSub },
  dateChipTextActive: { color: colors.info },
  dateChipSub: { fontSize: 10, color: colors.textMuted, marginTop: 1 },
  dateChipSubActive: { color: colors.info },
  timeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  timeSlot: {
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  timeSlotActive: { borderColor: colors.info, backgroundColor: colors.infoFaded },
  timeSlotText: { fontSize: 13, fontWeight: fontWeights.bold, color: colors.textSub },
  timeSlotTextActive: { color: colors.info },
  noSlotsText: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.md },
  asapHint: { fontSize: 11, color: colors.textMuted, marginTop: spacing.xs, lineHeight: 16 },

  partySizeRow: {
    flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs,
  },
  partySizeBtn: {
    width: 44, height: 44, borderRadius: radius.md,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface,
  },
  partySizeBtnActive: {
    borderColor: colors.info, backgroundColor: colors.infoFaded,
  },
  partySizeBtnText: { fontSize: 15, fontWeight: fontWeights.bold, color: colors.textSub },
  partySizeBtnTextActive: { color: colors.info },
  partySizeHint: { ...typography.xs, color: colors.textMuted, marginTop: spacing.xs },

  empty: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },

  confirmOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.88)',
    alignItems: 'center', justifyContent: 'center', padding: spacing.xl,
  },
  confirmCardWrap: { width: '100%', maxWidth: 320 },
  confirmCard: {
    borderRadius: radius.xl,
    padding: spacing.xxxl, alignItems: 'center', gap: spacing.md,
    width: '100%',
  },
  confirmIconWrap: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center',
    marginBottom: spacing.sm,
    ...shadows.glowSuccess,
  },
  confirmCelebration: { width: 80, height: 80, marginBottom: spacing.sm },
  confirmTitle: {
    ...typography.xxl, fontWeight: fontWeights.black, color: colors.text,
    textAlign: 'center', letterSpacing: letterSpacing.tight,
  },
  confirmSub: { fontSize: 14, color: colors.textSub, textAlign: 'center', lineHeight: 22 },
  confirmRestaurant: { fontSize: 13, fontWeight: fontWeights.bold, color: colors.primary, textAlign: 'center' },
  confirmHint: { ...typography.xs, color: colors.textMuted, marginTop: spacing.sm },
});

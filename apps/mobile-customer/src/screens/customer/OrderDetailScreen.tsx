import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert, Animated, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { api, EtaResult, OrderDetail } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { showToast } from '../../components/Toast';
import { SkeletonBox } from '../../components/Skeleton';
import { colors, fontWeights, letterSpacing, modeMeta, radius, shadows, spacing, typography } from '../../theme';
import { Button, Celebration, FadeSlideIn, PressableScale } from '../../components/ui';
import LiveTrackingMap from '../../components/LiveTrackingMap';
import { PaymentSimulatorModal } from '../../components/PaymentSimulatorModal';
import { successFeedback, warningFeedback } from '../../utils/haptics';
import type { OrderDetailScreenProps } from '../../navigation/types';

type PaymentMethod = 'phonepe' | 'paytm' | 'razorpay';

function formatCurrency(paise: number) {
  return `₹${Math.round(paise / 100)}`;
}

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  } catch { return ''; }
}

function msUntil(iso: string): number {
  return Math.max(0, new Date(iso).getTime() - Date.now());
}

function formatCountdown(ms: number): string {
  const sec = Math.ceil(ms / 1000);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function addMinutes(iso: string, minutes: number): string {
  return new Date(new Date(iso).getTime() + minutes * 60 * 1000).toISOString();
}

function titleCase(s: string) {
  return s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function isActive(status: string, orderType?: string) {
  const terminal = ['delivered', 'cancelled', 'completed'];
  // picked_up is terminal for pickup/dine-in (customer collected), but active for delivery (driver en route)
  if (!orderType || orderType !== 'delivery') terminal.push('picked_up');
  return !terminal.includes(status.toLowerCase());
}

function isPickupOrder(order: OrderDetail) {
  return order.order_type === 'pickup';
}

function isDineInOrder(order: OrderDetail) {
  return order.order_type === 'dine_in';
}

const STATUS_STEPS = [
  { key: 'pending',          label: 'Placed',     icon: 'document-text-outline'   },
  { key: 'confirmed',        label: 'Accepted',   icon: 'checkmark-circle-outline' },
  { key: 'preparing',        label: 'Preparing',  icon: 'flame-outline'            },
  { key: 'picked_up',        label: 'Picked Up',  icon: 'bicycle-outline'          },
  { key: 'out_for_delivery', label: 'En Route',   icon: 'car-outline'              },
  { key: 'delivered',        label: 'Delivered',  icon: 'home-outline'             },
] as const;

function statusIndex(status: string) {
  const s = status.toLowerCase();
  if (s === 'created')            return 0; // Placed
  if (s === 'accepted')           return 1; // Confirmed
  if (s === 'preparing')          return 2; // Preparing
  if (s === 'ready')              return 2; // Preparing done, waiting for driver
  if (s === 'picked_up')          return 3; // Picked Up
  if (s === 'out_for_delivery')   return 4; // En Route
  if (s === 'delivered')          return 5; // Delivered
  return 0;
}

export default function OrderDetailScreen({ route, navigation }: OrderDetailScreenProps) {
  const { orderId } = route.params;
  const { token } = useAuth();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [eta, setEta] = useState<EtaResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedRating, setSavedRating] = useState(0);
  const [refund, setRefund] = useState<{ amount_paise: number; status: string } | null>(null);
  const [pickupLoading, setPickupLoading] = useState(false);
  const [dineInLoading, setDineInLoading] = useState(false);
  const [, setTick] = useState(0);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Sandbox payment simulator (no live gateway credentials configured) — lets
  // the payment UX/flow be validated with zero third-party registration.
  const [simulator, setSimulator] = useState<{ transactionId: string; provider: PaymentMethod; amountPaise: number } | null>(null);
  const simulatorResolveRef = useRef<((outcome: 'success' | 'failure') => void) | null>(null);
  function showSimulator(params: { transactionId: string; provider: PaymentMethod; amountPaise: number }) {
    return new Promise<'success' | 'failure'>(resolve => {
      simulatorResolveRef.current = resolve;
      setSimulator(params);
    });
  }

  // Load persisted rating for this order
  useEffect(() => {
    SecureStore.getItemAsync(`amber_rating_${orderId}`)
      .then(v => { if (v) setSavedRating(Number(v)); })
      .catch(() => {});
  }, [orderId]);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    const [o, e] = await Promise.allSettled([
      api.getOrder(orderId),
      api.orderEta(orderId),
    ]);
    if (o.status === 'fulfilled') setOrder(o.value);
    else setError('Could not load order details.');
    if (e.status === 'fulfilled') setEta(e.value);
  }, [token, orderId]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  // Refund status — only relevant once the order is cancelled. Refunds are
  // credited instantly to the customer's OG wallet (see payment.service.ts).
  useEffect(() => {
    if (order?.status !== 'cancelled') return;
    api.paymentStatus(orderId)
      .then(ps => {
        const latest = ps.refunds?.[ps.refunds.length - 1];
        if (latest) setRefund(latest);
      })
      .catch(() => {});
  }, [order?.status, orderId]);

  useEffect(() => {
    if (!order || !isActive(order.status, order.order_type)) return;
    pollingRef.current = setInterval(load, 30000);
    return () => { if (pollingRef.current) clearInterval(pollingRef.current); };
  }, [order?.status, load]);

  useEffect(() => {
    const needsTick = order?.status === 'table_requested' ||
      order?.status === 'deposit_paid' ||
      order?.status === 'bill_sent';
    if (!needsTick) return;
    const id = setInterval(() => setTick(t => t + 1), 1000);
    return () => clearInterval(id);
  }, [order?.status]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    load().finally(() => setRefreshing(false));
  }, [load]);

  async function handleOnMyWay() {
    // Deposit (25%) was already paid at checkout, so this step just tells the
    // kitchen to start cooking — no payment here.
    Alert.alert(
      "I'm On My Way",
      "We'll tell the restaurant to start preparing your order now. You'll pay the remaining 75% at the counter.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Notify Restaurant',
          onPress: async () => {
            successFeedback();
            setPickupLoading(true);
            try {
              await api.pickupOnMyWay(orderId);
              showToast({ message: 'Restaurant notified — they are preparing your order.', type: 'success' });
              load();
            } catch (e) {
              showToast({ message: e instanceof Error ? e.message : 'Could not notify restaurant', type: 'error' });
            } finally {
              setPickupLoading(false);
            }
          },
        },
      ]
    );
  }

  async function handleArrived() {
    if (!order) return;
    const remainingPaise = order.total_paise - Math.round(order.total_paise * 0.25);
    Alert.alert(
      'I Have Arrived',
      `Show your order ID at the counter. Pay the remaining ₹${Math.round(remainingPaise / 100)} — choose your method:`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Pay Cash at Counter',
          onPress: async () => {
            successFeedback();
            setPickupLoading(true);
            try {
              await api.pickupArrived(orderId);
              showToast({ message: `Pay ₹${Math.round(remainingPaise / 100)} cash at the counter — show your order ID.`, type: 'info' });
              load();
            } catch (e) {
              showToast({ message: e instanceof Error ? e.message : 'Could not confirm arrival', type: 'error' });
            } finally {
              setPickupLoading(false);
            }
          },
        },
        {
          text: 'Pay Online',
          onPress: async () => {
            successFeedback();
            setPickupLoading(true);
            try {
              const result = await api.pickupArrived(orderId);
              Alert.alert('Pay Remaining', `₹${Math.round(result.remainingPaise / 100)} due`, [
                { text: 'PhonePe', onPress: () => initiatePickupPayment('phonepe', result.remainingPaise, orderId) },
                { text: 'Paytm', onPress: () => initiatePickupPayment('paytm', result.remainingPaise, orderId) },
                { text: 'Razorpay', onPress: () => initiatePickupPayment('razorpay', result.remainingPaise, orderId) },
              ]);
              showToast({ message: 'Order collected! Enjoy your meal.', type: 'success' });
              load();
            } catch (e) {
              showToast({ message: e instanceof Error ? e.message : 'Could not complete arrival', type: 'error' });
            } finally {
              setPickupLoading(false);
            }
          },
        },
      ]
    );
  }

  async function initiatePickupPayment(provider: PaymentMethod, amountPaise: number, oId: string) {
    try {
      const payment = await api.createPayment(provider, oId, amountPaise);
      if (payment.simulated && payment.transactionId) {
        // No live gateway credentials configured — resolve via the in-app
        // sandbox simulator instead of a real checkout redirect.
        const outcome = await showSimulator({ transactionId: payment.transactionId, provider, amountPaise });
        showToast(outcome === 'success'
          ? { message: 'Payment successful! (sandbox)', type: 'success' }
          : { message: 'Payment failed (sandbox). You can retry from here.', type: 'info' });
        return;
      }
      const url = payment.deepLinkUrl ?? payment.intentUrl ?? payment.redirectUrl ?? payment.paymentUrl;
      if (url) await Linking.openURL(url).catch(() => {});
      else showToast({ message: payment.note ?? 'Open your payment app to complete', type: 'info' });
    } catch {
      showToast({ message: 'Could not open payment. Try again.', type: 'error' });
    }
  }

  async function handleDineInPayDeposit() {
    if (!order) return;
    Alert.alert(
      'Pay Table Deposit',
      `Pay ${formatCurrency(Math.round(order.total_paise / 2))} (50%) to confirm your table.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Pay Deposit',
          onPress: async () => {
            successFeedback();
            setDineInLoading(true);
            try {
              const result = await api.dineInPayDeposit(orderId);
              Alert.alert('Choose Payment', `₹${Math.round(result.depositPaise / 100)} deposit`, [
                { text: 'PhonePe', onPress: () => initiatePickupPayment('phonepe', result.depositPaise, orderId) },
                { text: 'Paytm', onPress: () => initiatePickupPayment('paytm', result.depositPaise, orderId) },
                { text: 'Razorpay', onPress: () => initiatePickupPayment('razorpay', result.depositPaise, orderId) },
                { text: 'Later', style: 'cancel' },
              ]);
              load();
            } catch (e) {
              showToast({ message: e instanceof Error ? e.message : 'Could not initiate payment', type: 'error' });
            } finally {
              setDineInLoading(false);
            }
          },
        },
      ]
    );
  }

  async function handleDineInArrived() {
    Alert.alert(
      'I Have Arrived',
      "Let the restaurant know you're here. Kitchen will start preparing your order.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: "I'm Here!",
          onPress: async () => {
            successFeedback();
            setDineInLoading(true);
            try {
              await api.dineInArrived(orderId);
              showToast({ message: "Great! Kitchen is preparing your meal.", type: 'success' });
              load();
            } catch (e) {
              showToast({ message: e instanceof Error ? e.message : 'Could not confirm arrival', type: 'error' });
            } finally {
              setDineInLoading(false);
            }
          },
        },
      ]
    );
  }

  async function handleDineInPayBill() {
    if (!order) return;
    const remaining = order.total_paise - Math.round(order.total_paise / 2) + (order.bill_extra_paise ?? 0);
    Alert.alert(
      'Pay Your Bill',
      `Remaining balance: ${formatCurrency(remaining)}${order.bill_extra_paise ? ` (includes ₹${Math.round((order.bill_extra_paise) / 100)} extra from restaurant)` : ''}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Pay Now',
          onPress: async () => {
            successFeedback();
            setDineInLoading(true);
            try {
              const result = await api.dineInPayBill(orderId);
              Alert.alert('Choose Payment', `₹${Math.round(result.remainingPaise / 100)} remaining`, [
                { text: 'PhonePe', onPress: () => initiatePickupPayment('phonepe', result.remainingPaise, orderId) },
                { text: 'Paytm', onPress: () => initiatePickupPayment('paytm', result.remainingPaise, orderId) },
                { text: 'Razorpay', onPress: () => initiatePickupPayment('razorpay', result.remainingPaise, orderId) },
                { text: 'Later', style: 'cancel' },
              ]);
              load();
            } catch (e) {
              showToast({ message: e instanceof Error ? e.message : 'Could not initiate payment', type: 'error' });
            } finally {
              setDineInLoading(false);
            }
          },
        },
      ]
    );
  }

  function getRefundMessage(o: OrderDetail): string {
    if (isDineInOrder(o)) {
      if (o.status === 'table_requested') return 'No charge — deposit not collected yet. Full cancellation, nothing owed.';
      if (o.status === 'table_confirmed') return 'No charge — you have not paid the deposit yet.';
      if (o.status === 'deposit_paid' || o.status === 'dine_in_arrived')
        return `Your 50% deposit (${formatCurrency(Math.round(o.total_paise / 2))}) will be forfeited to the restaurant.`;
    }
    return 'A full refund will be issued for any payment made.';
  }

  async function cancelOrder() {
    if (!order) return;
    Alert.alert('Cancel Order', getRefundMessage(order), [
      { text: 'Keep Order', style: 'cancel' },
      {
        text: 'Cancel Order',
        style: 'destructive',
        onPress: async () => {
          warningFeedback();
          try {
            await api.cancelOrder(orderId, 'Cancelled by customer');
            showToast({ message: 'Order cancelled', type: 'info' });
            load();
          } catch (e) {
            showToast({ message: e instanceof Error ? e.message : 'Could not cancel', type: 'error' });
          }
        },
      },
    ]);
  }

  if (loading) {
    return (
      <View style={styles.root}>
        <View style={styles.loadingContent}>
          <SkeletonBox height={120} borderRadius={radius.lg} />
          <SkeletonBox height={80} borderRadius={radius.lg} />
          <SkeletonBox height={160} borderRadius={radius.lg} />
        </View>
      </View>
    );
  }

  if (error || !order) {
    return (
      <View style={styles.root}>
        <View style={styles.empty}>
          <Ionicons name="alert-circle-outline" size={52} color={colors.error} />
          <Text style={styles.emptyTitle}>{error ?? 'Order not found'}</Text>
          {error && (
            <Button
              label="Try Again"
              onPress={() => { setLoading(true); load().finally(() => setLoading(false)); }}
              style={styles.retryBtn}
            />
          )}
        </View>
      </View>
    );
  }

  const currentStep = statusIndex(order.status);
  const active = isActive(order.status, order.order_type);

  return (
    <>
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
    >
      {/* Order ID + status */}
      <FadeSlideIn>
      <View style={styles.headerCard}>
        {order.restaurant_name ? (
          <Text style={styles.orderRestaurant}>{order.restaurant_name}</Text>
        ) : null}
        <View style={styles.headerRow}>
          <Text style={styles.orderId}>#{order.id.slice(-8).toUpperCase()}</Text>
          {order.order_type && (() => {
            const meta = modeMeta[order.order_type];
            return (
              <View style={[styles.modeBadge, { backgroundColor: meta.faded, borderColor: meta.color }]}>
                <Ionicons name={meta.icon} size={11} color={meta.color} />
                <Text style={[styles.modeBadgeText, { color: meta.color }]}>
                  {meta.label}
                  {order.order_type === 'quick_dine_in' && order.table_number ? ` · Table ${order.table_number}` : ''}
                </Text>
              </View>
            );
          })()}
        </View>
        <Text style={styles.orderStatus}>{titleCase(order.status === 'on_the_way' ? 'On My Way' : order.status)}</Text>
        {isDineInOrder(order) ? (
          order.status === 'table_requested' && order.created_at ? (
            <Text style={styles.orderDate}>
              Awaiting confirmation by {formatTime(new Date(new Date(order.created_at).getTime() + 15 * 60 * 1000).toISOString())}
            </Text>
          ) : null
        ) : order.order_type !== 'quick_dine_in' && order.estimated_delivery_at ? (
          <Text style={styles.orderDate}>
            {`Est. ${isPickupOrder(order) ? 'ready' : 'delivery'}: ${formatTime(order.estimated_delivery_at)}`}
          </Text>
        ) : null}
      </View>
      </FadeSlideIn>

      {/* Pickup action buttons */}
      {isPickupOrder(order) && (
        <FadeSlideIn delay={60} style={{ gap: spacing.md }}>
          {order.status === 'accepted' && (
            <PressableScale
              haptic
              style={[styles.pickupActionBtn, styles.onMyWayBtn, pickupLoading && { opacity: 0.6 }]}
              onPress={handleOnMyWay}
              disabled={pickupLoading}
            >
              <Text style={styles.pickupActionIcon}>🚶</Text>
              <View style={styles.pickupActionBody}>
                <Text style={[styles.pickupActionTitle, { color: colors.onPrimary }]}>I'm On My Way</Text>
                <Text style={[styles.pickupActionSub, { color: 'rgba(0,0,0,0.65)' }]}>Notifies restaurant · 50% charged now</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.onPrimary} />
            </PressableScale>
          )}
          {['on_the_way', 'preparing', 'ready'].includes(order.status) && (
            <PressableScale
              haptic
              style={[styles.pickupActionBtn, styles.arrivedBtn, pickupLoading && { opacity: 0.6 }]}
              onPress={handleArrived}
              disabled={pickupLoading}
            >
              <Text style={styles.pickupActionIcon}>📍</Text>
              <View style={styles.pickupActionBody}>
                <Text style={styles.pickupActionTitle}>I Have Arrived</Text>
                <Text style={styles.pickupActionSub}>Collect your order · pay remaining 50% cash or online</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.onDark} />
            </PressableScale>
          )}
          {order.status === 'on_the_way' && order.on_the_way_expires_at && (
            <View style={styles.forfeitWarning}>
              <Ionicons name="warning-outline" size={16} color={colors.warning} />
              <Text style={styles.forfeitWarningText}>
                Arrive before {formatTime(order.on_the_way_expires_at)} or your deposit will be forfeited
              </Text>
            </View>
          )}
        </FadeSlideIn>
      )}

      {/* Dine-in action buttons */}
      {isDineInOrder(order) && (
        <FadeSlideIn delay={60} style={{ gap: spacing.md }}>
          {order.status === 'table_requested' && (() => {
            const ms = order.created_at ? msUntil(addMinutes(order.created_at, 15)) : -1;
            return (
              <View style={styles.dineInInfoCard}>
                <Ionicons name="time-outline" size={22} color={colors.info} />
                <View style={styles.dineInInfoBody}>
                  <Text style={styles.dineInInfoTitle}>Waiting for Table Confirmation</Text>
                  <Text style={styles.dineInInfoSub}>
                    {ms > 0
                      ? `Auto-expires in ${formatCountdown(ms)} — no charge if unconfirmed`
                      : 'Restaurant will confirm shortly'}
                  </Text>
                </View>
              </View>
            );
          })()}
          {order.status === 'table_confirmed' && order.items.length === 0 && (
            <PressableScale
              haptic
              style={[styles.dineInActionBtn, styles.selectFoodBtn]}
              onPress={() => navigation.getParent()?.navigate('HomeTab', {
                screen: 'RestaurantDetail',
                params: {
                  restaurantId: order.restaurant_id,
                  restaurantName: order.restaurant_name ?? '',
                  editOrderId: orderId,
                },
              })}
            >
              <Text style={styles.pickupActionIcon}>🍽️</Text>
              <View style={styles.pickupActionBody}>
                <Text style={styles.pickupActionTitle}>Select Your Food</Text>
                <Text style={styles.pickupActionSub}>Table confirmed · browse the menu now</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.onDark} />
            </PressableScale>
          )}
          {order.status === 'table_confirmed' && order.items.length > 0 && (
            <PressableScale
              haptic
              style={[styles.dineInActionBtn, styles.depositBtn, dineInLoading && { opacity: 0.6 }]}
              onPress={handleDineInPayDeposit}
              disabled={dineInLoading}
            >
              <Text style={styles.pickupActionIcon}>💳</Text>
              <View style={styles.pickupActionBody}>
                <Text style={styles.pickupActionTitle}>Pay 50% Deposit</Text>
                <Text style={styles.pickupActionSub}>Table confirmed · secure your booking</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.onDark} />
            </PressableScale>
          )}
          {order.status === 'deposit_paid' && (
            <>
              <PressableScale
                haptic
                style={[styles.dineInActionBtn, styles.arrivedDineInBtn, dineInLoading && { opacity: 0.6 }]}
                onPress={handleDineInArrived}
                disabled={dineInLoading}
              >
                <Text style={styles.pickupActionIcon}>📍</Text>
                <View style={styles.pickupActionBody}>
                  <Text style={styles.pickupActionTitle}>I Have Arrived</Text>
                  <Text style={styles.pickupActionSub}>Tell the restaurant you're here</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.onDark} />
              </PressableScale>
              {order.no_show_expires_at && (() => {
                const ms = msUntil(order.no_show_expires_at);
                return (
                  <View style={styles.forfeitWarning}>
                    <Ionicons name="warning-outline" size={16} color={colors.warning} />
                    <Text style={styles.forfeitWarningText}>
                      {ms > 0
                        ? `Arrive within ${formatCountdown(ms)} to avoid losing your deposit`
                        : 'Arrival window expired — deposit may be forfeited'}
                    </Text>
                  </View>
                );
              })()}
            </>
          )}
          {order.status === 'dine_in_arrived' && (
            <View style={styles.dineInInfoCard}>
              <Ionicons name="restaurant-outline" size={22} color={colors.success} />
              <View style={styles.dineInInfoBody}>
                <Text style={[styles.dineInInfoTitle, { color: colors.success }]}>Welcome! Enjoy your meal</Text>
                <Text style={styles.dineInInfoSub}>Restaurant will send your bill when you're done</Text>
              </View>
            </View>
          )}
          {order.status === 'bill_sent' && (
            <>
              <PressableScale
                haptic
                style={[styles.dineInActionBtn, styles.payBillBtn, dineInLoading && { opacity: 0.6 }]}
                onPress={handleDineInPayBill}
                disabled={dineInLoading}
              >
                <Text style={styles.pickupActionIcon}>🧾</Text>
                <View style={styles.pickupActionBody}>
                  <Text style={[styles.pickupActionTitle, { color: colors.onPrimary }]}>Pay Your Bill</Text>
                  <Text style={[styles.pickupActionSub, { color: 'rgba(0,0,0,0.65)' }]}>
                    {formatCurrency(order.total_paise - Math.round(order.total_paise / 2) + (order.bill_extra_paise ?? 0))} remaining{order.bill_extra_paise ? ' · includes extras' : ''}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={colors.onPrimary} />
              </PressableScale>
              {order.bill_sent_at && (() => {
                const ms = msUntil(addMinutes(order.bill_sent_at, 15));
                return (
                  <View style={styles.forfeitWarning}>
                    <Ionicons name="warning-outline" size={16} color={colors.warning} />
                    <Text style={styles.forfeitWarningText}>
                      {ms > 0
                        ? `Auto-charged in ${formatCountdown(ms)} if unpaid`
                        : 'Auto-charge due — please pay now'}
                    </Text>
                  </View>
                );
              })()}
            </>
          )}
        </FadeSlideIn>
      )}

      {/* ETA card — delivery orders only */}
      {active && eta && !isPickupOrder(order) && !isDineInOrder(order) && order.order_type !== 'quick_dine_in' && (
        <FadeSlideIn delay={60}>
        <View style={styles.etaCard}>
          <View style={styles.etaLeft}>
            <Text style={styles.etaMinutes}>{eta.predictedEtaMinutes}</Text>
            <Text style={styles.etaUnit}>min</Text>
          </View>
          <View style={styles.etaRight}>
            <Text style={styles.etaLabel}>Estimated delivery time</Text>
            {eta.route.distanceToDropoffKm > 0 && (
              <Text style={styles.etaSub}>{eta.route.distanceToDropoffKm.toFixed(1)} km away</Text>
            )}
          </View>
        </View>
        </FadeSlideIn>
      )}

      {/* Live tracking map — client-styled (no Map ID), driver dot streamed over Socket.IO */}
      {active && eta && !isPickupOrder(order) && !isDineInOrder(order) && order.order_type !== 'quick_dine_in' &&
       eta.route.dropoff.lat !== 0 && eta.route.dropoff.lng !== 0 && (
        <FadeSlideIn delay={90}>
          <LiveTrackingMap
            orderId={orderId}
            token={token ?? ''}
            pickup={eta.route.pickup}
            dropoff={eta.route.dropoff}
            initialDriver={
              eta.route.origin.lat !== 0 || eta.route.origin.lng !== 0 ? eta.route.origin : undefined
            }
          />
        </FadeSlideIn>
      )}

      {/* Refund status — shown once cancelled, if a payment was refunded */}
      {order.status === 'cancelled' && refund && (
        <FadeSlideIn delay={60}>
          <View style={styles.refundCard}>
            <Ionicons name="wallet-outline" size={20} color={colors.success} />
            <View style={{ flex: 1 }}>
              <Text style={styles.refundTitle}>
                {refund.status === 'completed'
                  ? `₹${Math.round(refund.amount_paise / 100)} refunded to your OG Money`
                  : 'Refund is being processed'}
              </Text>
              <Text style={styles.refundSub}>
                {refund.status === 'completed'
                  ? 'Instant credit — use it on your next order'
                  : "We'll notify you once it's complete"}
              </Text>
            </View>
            {refund.status === 'completed' && (
              <PressableScale
                haptic
                style={styles.refundLink}
                onPress={() => navigation.getParent()?.navigate('ProfileTab', { screen: 'OGMoney' })}
              >
                <Text style={styles.refundLinkText}>OG Money</Text>
              </PressableScale>
            )}
          </View>
        </FadeSlideIn>
      )}

      {/* Progress tracker */}
      {order.status !== 'cancelled' && (
        <FadeSlideIn delay={120}>
        <View style={styles.progressCard}>
          {order.order_type === 'quick_dine_in'
            ? <QuickDineInProgressBar status={order.status} tableNumber={order.table_number ?? undefined} />
            : isDineInOrder(order)
              ? <DineInProgressCard status={order.status} />
              : isPickupOrder(order)
                ? <PickupProgressBar status={order.status} />
                : <OrderProgressBar currentStep={currentStep} status={order.status} />
          }
        </View>
        </FadeSlideIn>
      )}

      {/* Queue position — pickup and dine-in */}
      {(isPickupOrder(order) || isDineInOrder(order)) && (order.orders_ahead ?? 0) > 0 && (
        <View style={styles.queueCard}>
          <Text style={styles.queueTitle}>🔢  {order.orders_ahead} order{(order.orders_ahead ?? 0) > 1 ? 's' : ''} ahead of you</Text>
          <Text style={styles.queueSub}>Your order will be prepared in sequence</Text>
        </View>
      )}

      {/* Driver info */}
      {order.driver_name && (
        <FadeSlideIn delay={180}>
        <View style={styles.driverCard}>
          <View style={styles.driverAvatar}>
            <Text style={{ fontSize: 22 }}>🛵</Text>
          </View>
          <View style={styles.driverInfo}>
            <Text style={styles.driverLabel}>Your delivery partner</Text>
            <Text style={styles.driverName}>{order.driver_name}</Text>
            {order.driver_phone && (
              <PressableScale
                haptic
                style={styles.driverContactChip}
                onPress={() => {
                  const phone = order.driver_phone!;
                  Alert.alert('Contact Driver', phone, [
                    { text: 'Call', onPress: () => Linking.openURL(`tel:${phone}`) },
                    { text: 'WhatsApp', onPress: () => Linking.openURL(`whatsapp://send?phone=${phone}`) },
                    { text: 'Cancel', style: 'cancel' },
                  ]);
                }}
              >
                <Ionicons name="call-outline" size={13} color={colors.info} />
                <Text style={styles.driverPhone}>{order.driver_phone}</Text>
                <Text style={styles.driverPhoneTap}>· tap to contact</Text>
              </PressableScale>
            )}
          </View>
        </View>
        </FadeSlideIn>
      )}

      {/* Items */}
      <FadeSlideIn delay={240}>
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>Items Ordered</Text>
        {order.items.map((item, i) => (
          <View key={i} style={styles.itemRow}>
            <Text style={styles.itemQty}>{item.quantity}×</Text>
            <Text style={styles.itemName}>{item.name}</Text>
            <Text style={styles.itemPrice}>{formatCurrency(item.price_paise * item.quantity)}</Text>
          </View>
        ))}
      </View>
      </FadeSlideIn>

      {/* Pricing */}
      <FadeSlideIn delay={300}>
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>Bill Summary</Text>
        {order.subtotal_paise != null && <PricingRow label="Subtotal" value={order.subtotal_paise} />}
        {order.delivery_fee_paise != null && (
          <PricingRow
            label="Delivery fee"
            value={order.delivery_fee_paise}
            free={order.delivery_fee_paise === 0}
          />
        )}
        {order.tax_paise != null && order.tax_paise > 0 && <PricingRow label="GST (govt. taxes)" value={order.tax_paise} />}
        {(order.platform_fee_paise ?? 0) > 0 && <PricingRow label="Platform fee" value={order.platform_fee_paise!} />}
        {(order.discount_paise ?? 0) > 0 && (
          <PricingRow
            label={order.coupon_code ? `Discount (${order.coupon_code})` : 'Discount'}
            value={-(order.discount_paise ?? 0)}
            positive
          />
        )}
        {(order.bill_extra_paise ?? 0) > 0 && (
          <PricingRow
            label={order.bill_extra_note ? `Extra charges (${order.bill_extra_note})` : 'Extra charges'}
            value={order.bill_extra_paise!}
          />
        )}
        <View style={styles.divider} />
        <PricingRow label="Total" value={order.total_paise} bold />
      </View>
      </FadeSlideIn>

      {/* Address */}
      <FadeSlideIn delay={360}>
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>
          {isDineInOrder(order) ? 'Dining Location' : isPickupOrder(order) ? 'Pickup Location' : 'Delivery Address'}
        </Text>
        {isDineInOrder(order) ? (
          <View style={styles.pickupLocationRow}>
            <Text style={{ fontSize: 20 }}>🍽️</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.address}>{order.restaurant_name}</Text>
              <Text style={[styles.address, { color: colors.textSub, fontSize: 13 }]}>
                Dine-In · {order.party_size ? `Party of ${order.party_size}` : 'Table booking'}
              </Text>
            </View>
          </View>
        ) : isPickupOrder(order) ? (
          <View style={styles.pickupLocationRow}>
            <Text style={{ fontSize: 20 }}>🏪</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.address}>{order.restaurant_name}</Text>
              <Text style={[styles.address, { color: colors.textSub, fontSize: 13 }]}>Pickup at counter · show order ID on arrival</Text>
            </View>
          </View>
        ) : (
          <Text style={styles.address}>{order.delivery_address}</Text>
        )}
      </View>
      </FadeSlideIn>

      {/* History timeline */}
      {order.history.length > 0 && (
        <FadeSlideIn delay={420}>
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Activity</Text>
          <View style={styles.timeline}>
            {[...order.history].reverse().map((h, i, arr) => {
              const isLatest = i === 0;
              const isLast = i === arr.length - 1;
              return (
                <View key={i} style={styles.historyRow}>
                  <View style={styles.historyRail}>
                    <View style={[styles.historyDot, isLatest && styles.historyDotLatest]} />
                    {!isLast && <View style={styles.historyLine} />}
                  </View>
                  <View style={styles.historyBody}>
                    <Text style={[styles.historyStatus, isLatest && styles.historyStatusLatest]}>{titleCase(h.status)}</Text>
                    {h.note ? <Text style={styles.historyNote}>{h.note}</Text> : null}
                  </View>
                </View>
              );
            })}
          </View>
        </View>
        </FadeSlideIn>
      )}

      {/* Rating card for delivered/completed orders */}
      {(order.status === 'delivered' || order.status === 'completed') && (
        <FadeSlideIn delay={480}>
          <RatingCard
            orderId={orderId}
            restaurantId={order.restaurant_id ?? ''}
            savedRating={savedRating}
            onRated={setSavedRating}
          />
        </FadeSlideIn>
      )}

      {/* Actions */}
      {active && (
        <FadeSlideIn delay={480}>
          <Button
            label="Cancel Order"
            variant="secondary"
            fullWidth
            onPress={cancelOrder}
            style={styles.cancelBtn}
            textStyle={styles.cancelBtnText}
          />
        </FadeSlideIn>
      )}
    </ScrollView>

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
    </>
  );
}

// ─── Pickup progress bar ─────────────────────────────────────────────────────

const PICKUP_STEPS = [
  { key: 'created',   label: 'Placed',    icon: 'document-text-outline'    },
  { key: 'confirmed', label: 'Accepted',  icon: 'checkmark-circle-outline' },
  { key: 'preparing', label: 'Preparing', icon: 'flame-outline'            },
  { key: 'ready',     label: 'Ready',     icon: 'bag-check-outline'        },
  { key: 'picked_up', label: 'Collected', icon: 'checkmark-done-outline'   },
] as const;

function pickupStepIndex(status: string): number {
  const s = status.toLowerCase();
  if (s === 'picked_up') return 4;
  if (s === 'ready') return 3;
  if (s === 'preparing') return 2;
  if (s === 'accepted' || s === 'on_the_way' || s === 'confirmed') return 1;
  return 0; // created, pending
}

function PickupProgressBar({ status }: { status: string }) {
  const idx = pickupStepIndex(status);
  const isDone = status === 'picked_up';
  const pct = Math.round((idx / (PICKUP_STEPS.length - 1)) * 100);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const ACCENT = modeMeta.pickup.color;

  useEffect(() => {
    if (isDone) { pulseAnim.setValue(1); return; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 2.4, duration: 1100, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1,   duration: 1100, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [idx, isDone, pulseAnim]);

  return (
    <View>
      <View style={pb.header}>
        <Text style={pb.title}>Pickup Progress</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {!isDone && <Text style={pb.refreshLabel}>↻ 30s</Text>}
          <View style={[pb.pctBadge, { borderColor: ACCENT, backgroundColor: modeMeta.pickup.faded }]}>
            <Text style={[pb.pctText, { color: ACCENT }]}>{pct}%</Text>
          </View>
        </View>
      </View>
      <View style={pb.stepsRow}>
        {PICKUP_STEPS.map((step, i) => {
          const isStepDone = i < idx;
          const isCurrent = i === idx;
          return (
            <View key={step.key} style={pb.stepItem}>
              <View style={pb.trackRow}>
                <View style={[pb.connector, i === 0 && pb.invisible, (i <= idx) && { backgroundColor: ACCENT }]} />
                <View style={pb.dotWrapper}>
                  {isCurrent && !isDone && (
                    <Animated.View style={[pb.pulseRing, { transform: [{ scale: pulseAnim }], backgroundColor: ACCENT + '30' }]} />
                  )}
                  <View style={[pb.dot,
                    isStepDone && { backgroundColor: ACCENT, borderColor: ACCENT },
                    isCurrent && { borderColor: ACCENT, borderWidth: 2.5, backgroundColor: colors.bg,
                      shadowColor: ACCENT, shadowOpacity: 0.55, shadowRadius: 8, shadowOffset: { width: 0, height: 0 }, elevation: 6 },
                  ]}>
                    {isStepDone
                      ? <Ionicons name="checkmark" size={12} color={colors.onPrimary} />
                      : <Ionicons name={step.icon as any} size={12} color={isCurrent ? ACCENT : colors.textMuted} />
                    }
                  </View>
                </View>
                <View style={[pb.connector, i === PICKUP_STEPS.length - 1 && pb.invisible, (i < idx) && { backgroundColor: ACCENT }]} />
              </View>
              <Text style={[pb.stepLabel, (isStepDone || isCurrent) && pb.stepLabelActive]} numberOfLines={2}>
                {step.label}
              </Text>
            </View>
          );
        })}
      </View>
      <View style={pb.callout}>
        <View style={[pb.calloutDot, { backgroundColor: ACCENT }]} />
        <Text style={pb.calloutText}>
          {isDone ? 'Order collected — enjoy your meal!' : PICKUP_STEPS[idx].label}
        </Text>
      </View>
    </View>
  );
}

// ─── Quick Dine-Now progress bar ─────────────────────────────────────────────

const DINE_NOW_STEPS = [
  { key: 'created',   label: 'Placed',     icon: 'document-text-outline'    },
  { key: 'accepted',  label: 'Accepted',   icon: 'checkmark-circle-outline' },
  { key: 'preparing', label: 'Preparing',  icon: 'flame-outline'            },
  { key: 'served',    label: 'Served',     icon: 'restaurant-outline'       },
] as const;

function quickDineInStepIndex(status: string): number {
  const s = status.toLowerCase();
  if (s === 'completed') return 3;
  if (s === 'ready' || s === 'preparing') return 2;
  if (s === 'accepted') return 1;
  return 0;
}

function QuickDineInProgressBar({ status, tableNumber }: { status: string; tableNumber?: string }) {
  const idx = quickDineInStepIndex(status);
  const isServed = status === 'completed';
  const pct = Math.round((idx / (DINE_NOW_STEPS.length - 1)) * 100);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const flashAnim = useRef(new Animated.Value(1)).current;
  const AMBER_DINE = modeMeta.quick_dine_in.color;
  const BLUE_SERVED = colors.info;

  useEffect(() => {
    if (isServed) { pulseAnim.setValue(1); return; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 2.4, duration: 1100, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1,   duration: 1100, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [idx, isServed, pulseAnim]);

  useEffect(() => {
    if (!isServed) { flashAnim.setValue(1); return; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(flashAnim, { toValue: 0.2, duration: 600, useNativeDriver: true }),
        Animated.timing(flashAnim, { toValue: 1,   duration: 600, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [isServed, flashAnim]);

  return (
    <View>
      <View style={pb.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={[pb.title, { color: AMBER_DINE }]}>⚡ INSTANT TABLE</Text>
          {tableNumber ? <Text style={[pb.title, { color: colors.textSub }]}>· TABLE {tableNumber}</Text> : null}
        </View>
        <View style={[pb.pctBadge, { borderColor: AMBER_DINE, backgroundColor: AMBER_DINE + '15' }]}>
          <Text style={[pb.pctText, { color: AMBER_DINE }]}>{pct}%</Text>
        </View>
      </View>
      <View style={pb.stepsRow}>
        {DINE_NOW_STEPS.map((step, i) => {
          const isStepDone = i < idx;
          const isCurrent = i === idx;
          return (
            <View key={step.key} style={pb.stepItem}>
              <View style={pb.trackRow}>
                <View style={[pb.connector, i === 0 && pb.invisible, i <= idx && { backgroundColor: AMBER_DINE }]} />
                <View style={pb.dotWrapper}>
                  {isCurrent && !isServed && (
                    <Animated.View style={[pb.pulseRing, { transform: [{ scale: pulseAnim }], backgroundColor: AMBER_DINE + '30' }]} />
                  )}
                  <View style={[pb.dot,
                    isStepDone && { backgroundColor: AMBER_DINE, borderColor: AMBER_DINE },
                    isCurrent && { borderColor: AMBER_DINE, borderWidth: 2.5, backgroundColor: colors.bg,
                      shadowColor: AMBER_DINE, shadowOpacity: 0.55, shadowRadius: 8, shadowOffset: { width: 0, height: 0 }, elevation: 6 },
                  ]}>
                    {isStepDone
                      ? <Ionicons name="checkmark" size={12} color={colors.onPrimary} />
                      : <Ionicons name={step.icon as any} size={12} color={isCurrent ? AMBER_DINE : colors.textMuted} />
                    }
                  </View>
                </View>
                <View style={[pb.connector, i === DINE_NOW_STEPS.length - 1 && pb.invisible, i < idx && { backgroundColor: AMBER_DINE }]} />
              </View>
              <Text style={[pb.stepLabel, (isStepDone || isCurrent) && pb.stepLabelActive]} numberOfLines={2}>
                {step.label}
              </Text>
            </View>
          );
        })}
      </View>
      {isServed ? (
        <Animated.View style={[{
          flexDirection: 'row', alignItems: 'center', gap: 10,
          marginTop: 14, borderRadius: 12, padding: 14,
          backgroundColor: colors.infoFaded,
          borderWidth: 1.5, borderColor: BLUE_SERVED,
          opacity: flashAnim,
        }]}>
          <Text style={{ fontSize: 24 }}>🍽️</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: fontWeights.black, color: BLUE_SERVED }}>Enjoy your meal!</Text>
            <Text style={{ fontSize: 12, color: colors.textSub, marginTop: 2 }}>
              Served & charged · sit back and savour it!
            </Text>
          </View>
        </Animated.View>
      ) : (
        <View style={pb.callout}>
          <View style={[pb.calloutDot, { backgroundColor: AMBER_DINE }]} />
          <Text style={pb.calloutText}>{DINE_NOW_STEPS[idx].label}</Text>
        </View>
      )}
    </View>
  );
}

// ─── Dine-in progress card ────────────────────────────────────────────────────

const DINE_IN_STEPS = [
  { key: 'table_requested',  label: 'Requested',  icon: 'document-text-outline'    },
  { key: 'table_confirmed',  label: 'Confirmed',  icon: 'checkmark-circle-outline' },
  { key: 'deposit_paid',     label: 'Deposit',    icon: 'card-outline'             },
  { key: 'dine_in_arrived',  label: 'Arrived',    icon: 'location-outline'         },
  { key: 'bill_sent',        label: 'Bill Sent',  icon: 'receipt-outline'          },
  { key: 'completed',        label: 'Done',       icon: 'checkmark-done-outline'   },
] as const;

function DineInProgressCard({ status }: { status: string }) {
  const currentStep = DINE_IN_STEPS.findIndex(s => s.key === status);
  const idx = currentStep >= 0 ? currentStep : 0;
  const isDone = status === 'completed';

  return (
    <View>
      <View style={pb.header}>
        <Text style={pb.title}>Dine-In Progress</Text>
        <View style={[pb.pctBadge, { borderColor: modeMeta.dine_in.color }]}>
          <Text style={[pb.pctText, { color: modeMeta.dine_in.color }]}>{Math.round((idx / (DINE_IN_STEPS.length - 1)) * 100)}%</Text>
        </View>
      </View>
      <View style={pb.stepsRow}>
        {DINE_IN_STEPS.map((step, i) => {
          const isStepDone = i < idx;
          const isCurrent = i === idx;
          const leftFilled = i <= idx;
          const rightFilled = i < idx;
          return (
            <View key={step.key} style={pb.stepItem}>
              <View style={pb.trackRow}>
                <View style={[pb.connector, i === 0 && pb.invisible, leftFilled && styles.diConnectorFilled]} />
                <View style={pb.dotWrapper}>
                  {isCurrent && !isDone && (
                    <Animated.View style={[pb.pulseRing, { backgroundColor: modeMeta.dine_in.faded }]} />
                  )}
                  <View style={[pb.dot,
                    isStepDone && styles.diDotDone,
                    isCurrent && styles.diDotCurrent,
                  ]}>
                    {isStepDone
                      ? <Ionicons name="checkmark" size={12} color={colors.onDark} />
                      : <Ionicons name={step.icon as any} size={12} color={isCurrent ? modeMeta.dine_in.color : colors.textMuted} />
                    }
                  </View>
                </View>
                <View style={[pb.connector, i === DINE_IN_STEPS.length - 1 && pb.invisible, rightFilled && styles.diConnectorFilled]} />
              </View>
              <Text style={[pb.stepLabel, (isStepDone || isCurrent) && pb.stepLabelActive]} numberOfLines={2}>
                {step.label}
              </Text>
            </View>
          );
        })}
      </View>
      <View style={pb.callout}>
        <View style={[pb.calloutDot, { backgroundColor: isDone ? colors.success : modeMeta.dine_in.color }]} />
        <Text style={pb.calloutText}>
          {isDone ? 'Meal completed — thanks for dining!' : DINE_IN_STEPS[idx].label}
        </Text>
      </View>
    </View>
  );
}

// ─── Premium horizontal progress bar ────────────────────────────────────────

function OrderProgressBar({ currentStep, status }: { currentStep: number; status?: string }) {
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const isDelivered = currentStep === STATUS_STEPS.length - 1;
  const pct = Math.round((currentStep / (STATUS_STEPS.length - 1)) * 100);

  useEffect(() => {
    if (isDelivered) { pulseAnim.setValue(1); return; }
    pulseAnim.setValue(1);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 2.4, duration: 1100, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1100, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [currentStep, isDelivered, pulseAnim]);

  return (
    <View>
      {/* Header */}
      <View style={pb.header}>
        <Text style={pb.title}>Order Progress</Text>
        <View style={pb.pctBadge}>
          <Text style={pb.pctText}>{pct}%</Text>
        </View>
      </View>

      {/* Thin total track behind steps */}
      <View style={pb.stepsRow}>
        {STATUS_STEPS.map((step, i) => {
          const isDone = i < currentStep;
          const isCurrent = i === currentStep;
          const isFirst = i === 0;
          const isLast = i === STATUS_STEPS.length - 1;
          const leftFilled = i <= currentStep;
          const rightFilled = i < currentStep;

          return (
            <View key={step.key} style={pb.stepItem}>
              {/* Track row: left-connector → dot → right-connector */}
              <View style={pb.trackRow}>
                <View style={[pb.connector, isFirst && pb.invisible, leftFilled && pb.connectorFilled]} />

                <View style={pb.dotWrapper}>
                  {isCurrent && !isDelivered && (
                    <Animated.View style={[pb.pulseRing, { transform: [{ scale: pulseAnim }] }]} />
                  )}
                  <View style={[pb.dot, isDone && pb.dotDone, isCurrent && pb.dotCurrent]}>
                    {isDone
                      ? <Ionicons name="checkmark" size={12} color={colors.onPrimary} />
                      : <Ionicons
                          name={step.icon as any}
                          size={12}
                          color={isCurrent ? colors.primary : colors.textMuted}
                        />
                    }
                  </View>
                </View>

                <View style={[pb.connector, isLast && pb.invisible, rightFilled && pb.connectorFilled]} />
              </View>

              {/* Label */}
              <Text style={[pb.stepLabel, (isDone || isCurrent) && pb.stepLabelActive]} numberOfLines={2}>
                {step.label}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Current step callout */}
      <View style={pb.callout}>
        <View style={[pb.calloutDot, isDelivered && { backgroundColor: colors.success }]} />
        <Text style={pb.calloutText}>
          {isDelivered
            ? 'Your order has been delivered'
            : status === 'ready'
              ? 'Food is ready — driver heading to pick up'
              : status === 'accepted'
                ? 'Restaurant accepted your order'
                : STATUS_STEPS[currentStep].label}
        </Text>
      </View>
    </View>
  );
}

// ─── Rating card ─────────────────────────────────────────────────────────────

function RatingCard({ orderId, restaurantId, savedRating, onRated }: {
  orderId: string;
  restaurantId: string;
  savedRating: number;
  onRated: (r: number) => void;
}) {
  const [selected, setSelected] = useState(savedRating);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(savedRating > 0);
  const [celebrate, setCelebrate] = useState(false);

  async function submitRating(star: number) {
    if (submitted) return;
    setSelected(star);
    setSubmitting(true);
    try {
      await api.createReview(restaurantId, star, comment, orderId);
      await SecureStore.setItemAsync(`amber_rating_${orderId}`, String(star));
      onRated(star);
      setSubmitted(true);
      setCelebrate(true);
      successFeedback();
      showToast({ message: 'Thanks for your feedback!', type: 'success' });
    } catch {
      showToast({ message: 'Could not save rating', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.ratingCard}>
      <Text style={styles.ratingTitle}>{submitted ? 'Your Rating' : 'How was your order?'}</Text>
      <View style={styles.starsRow}>
        {[1, 2, 3, 4, 5].map(star => (
          <Pressable key={star} onPress={() => submitRating(star)} disabled={submitted || submitting} hitSlop={6}>
            <Ionicons
              name={star <= selected ? 'star' : 'star-outline'}
              size={36}
              color={star <= selected ? colors.star : colors.textMuted}
            />
          </Pressable>
        ))}
      </View>
      {!submitted && (
        <>
          <TextInput
            style={styles.ratingInput}
            value={comment}
            onChangeText={setComment}
            placeholder="Leave a comment (optional)"
            placeholderTextColor={colors.textMuted}
          />
          {selected > 0 && (
            <Button
              label="Submit Review"
              loading={submitting}
              onPress={() => submitRating(selected)}
              style={styles.ratingSubmit}
            />
          )}
        </>
      )}
      {submitted && (
        <Text style={styles.ratingThanks}>Thank you for your feedback!</Text>
      )}
      <Celebration
        visible={celebrate}
        accent={colors.star}
        onDone={() => setCelebrate(false)}
      />
    </View>
  );
}

// ─── Pricing row ─────────────────────────────────────────────────────────────

function PricingRow({ label, value, bold, positive, free }: { label: string; value: number; bold?: boolean; positive?: boolean; free?: boolean }) {
  return (
    <View style={styles.pricingRow}>
      <Text style={[styles.pricingLabel, bold && styles.bold]}>{label}</Text>
      <Text style={[styles.pricingValue, bold && styles.pricingBold, positive && { color: colors.success }, free && { color: colors.success, fontWeight: '700' }]}>
        {free ? 'FREE' : value < 0 ? `-₹${Math.round(Math.abs(value) / 100)}` : formatCurrency(value)}
      </Text>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md },
  loadingContent: { padding: spacing.lg, gap: spacing.md },

  headerCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    gap: 4,
    ...shadows.sm,
  },
  orderRestaurant: { fontSize: 18, fontWeight: fontWeights.heavy, color: colors.primary, marginBottom: 4 },
  orderId: { fontSize: 13, color: colors.textSub, fontWeight: fontWeights.semibold },
  orderStatus: { fontSize: 24, fontWeight: fontWeights.black, color: colors.text, letterSpacing: letterSpacing.tight },
  orderDate: { ...typography.sm, color: colors.textSub, marginTop: 2 },

  etaCard: {
    backgroundColor: colors.primaryFaded,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.primary,
    padding: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  etaLeft: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  etaMinutes: { fontSize: 42, fontWeight: fontWeights.black, color: colors.primary, letterSpacing: letterSpacing.tighter },
  etaUnit: { fontSize: 18, fontWeight: fontWeights.bold, color: colors.primaryDark },
  etaRight: { flex: 1 },
  etaLabel: { fontSize: 15, fontWeight: fontWeights.bold, color: colors.text },
  etaSub: { ...typography.sm, color: colors.textSub, marginTop: 2 },

  progressCard: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    ...shadows.sm,
  },

  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
    ...shadows.sm,
  },
  sectionLabel: { fontSize: 12, fontWeight: fontWeights.bold, color: colors.textSub, textTransform: 'uppercase', letterSpacing: letterSpacing.wide },

  driverCard: {
    backgroundColor: colors.infoFaded,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.info,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  driverAvatar: {
    width: 48, height: 48, borderRadius: 24,
    backgroundColor: colors.infoFaded,
    borderWidth: 1.5, borderColor: colors.info,
    alignItems: 'center', justifyContent: 'center',
  },
  driverInfo: { flex: 1, gap: 3 },
  driverLabel: { fontSize: 11, fontWeight: fontWeights.bold, color: colors.info, textTransform: 'uppercase', letterSpacing: letterSpacing.wide },
  driverName: { fontSize: 16, fontWeight: fontWeights.heavy, color: colors.text },
  driverContactChip: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs,
    alignSelf: 'flex-start', marginTop: 2,
    paddingHorizontal: spacing.sm, paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.infoFaded,
    borderWidth: 1, borderColor: colors.info,
  },
  driverPhone: { ...typography.sm, color: colors.info, fontWeight: fontWeights.semibold },
  driverPhoneTap: { ...typography.xs, color: colors.textMuted },

  itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  itemQty: { color: colors.textSub, fontWeight: '700', fontSize: 14, width: 28 },
  itemName: { flex: 1, color: colors.text, fontSize: 14 },
  itemPrice: { color: colors.text, fontWeight: '700', fontSize: 14 },

  pricingRow: { flexDirection: 'row', justifyContent: 'space-between' },
  pricingLabel: { color: colors.textSub, fontSize: 14 },
  pricingValue: { color: colors.text, fontSize: 14 },
  pricingBold: { color: colors.primary, fontWeight: '900', fontSize: 16 },
  bold: { fontWeight: '700', color: colors.text },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 2 },

  address: { ...typography.base, color: colors.text, lineHeight: 22 },

  timeline: { marginTop: spacing.xs },
  historyRow: { flexDirection: 'row', gap: spacing.md },
  historyRail: { width: 12, alignItems: 'center' },
  historyDot: {
    width: 10, height: 10, borderRadius: 5,
    backgroundColor: colors.surface,
    borderWidth: 2, borderColor: colors.primary,
    marginTop: 4,
  },
  historyDotLatest: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
    ...shadows.glowSoft,
  },
  historyLine: { flex: 1, width: 2, borderRadius: 1, backgroundColor: colors.border, marginVertical: 2 },
  historyBody: { flex: 1, gap: 2, paddingBottom: spacing.md },
  historyStatus: { fontWeight: fontWeights.bold, color: colors.textSub, fontSize: 14 },
  historyStatusLatest: { color: colors.text, fontWeight: fontWeights.heavy },
  historyNote: { ...typography.sm, color: colors.textSub },

  cancelBtn: { borderColor: colors.error },
  cancelBtnText: { color: colors.error },

  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  modeBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm, paddingVertical: 3,
    borderWidth: 1,
  },
  modeBadgeText: { fontSize: 11, fontWeight: fontWeights.heavy },
  pickupBadge: {
    backgroundColor: colors.primaryFaded, borderRadius: radius.full,
    paddingHorizontal: spacing.sm, paddingVertical: 3,
    borderWidth: 1, borderColor: colors.primary,
  },
  pickupBadgeText: { fontSize: 11, fontWeight: fontWeights.heavy, color: colors.primary },

  pickupActionBtn: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    borderRadius: radius.lg, padding: spacing.lg,
    ...shadows.md,
  },
  onMyWayBtn: { backgroundColor: colors.primary, ...shadows.glow },
  arrivedBtn: { backgroundColor: colors.success, ...shadows.glowSuccess },
  pickupActionIcon: { fontSize: 26 },
  pickupActionBody: { flex: 1 },
  pickupActionTitle: { fontSize: 17, fontWeight: fontWeights.black, color: colors.onDark },
  pickupActionSub: { fontSize: 12, color: 'rgba(255,255,255,0.8)', marginTop: 2 },

  forfeitWarning: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    backgroundColor: colors.goldTint, borderRadius: radius.md,
    padding: spacing.md, borderWidth: 1, borderColor: colors.warning,
  },
  forfeitWarningText: { flex: 1, fontSize: 13, color: colors.goldSoft, fontWeight: fontWeights.semibold },

  pickupLocationRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },

  dineInBadge: {
    backgroundColor: colors.infoFaded, borderRadius: radius.full,
    paddingHorizontal: spacing.sm, paddingVertical: 3,
    borderWidth: 1, borderColor: colors.info,
  },
  dineInBadgeText: { fontSize: 11, fontWeight: fontWeights.heavy, color: colors.info },

  dineInInfoCard: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    backgroundColor: colors.infoFaded, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.info, padding: spacing.lg,
  },
  dineInInfoBody: { flex: 1 },
  dineInInfoTitle: { fontSize: 15, fontWeight: fontWeights.bold, color: colors.info },
  dineInInfoSub: { fontSize: 12, color: colors.textSub, marginTop: 2 },

  dineInActionBtn: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    borderRadius: radius.lg, padding: spacing.lg,
    ...shadows.md,
  },
  selectFoodBtn: { backgroundColor: colors.accentIndigo, ...shadows.glowIndigo },
  depositBtn: { backgroundColor: colors.info },
  arrivedDineInBtn: { backgroundColor: colors.success, ...shadows.glowSuccess },
  payBillBtn: { backgroundColor: colors.primary, ...shadows.glow },

  diConnectorFilled: { backgroundColor: modeMeta.dine_in.color },
  diDotDone: { backgroundColor: modeMeta.dine_in.color, borderColor: modeMeta.dine_in.color },
  diDotCurrent: {
    borderColor: modeMeta.dine_in.color, borderWidth: 2.5,
    backgroundColor: colors.bg,
    shadowColor: modeMeta.dine_in.color, shadowOpacity: 0.6,
    shadowRadius: 8, shadowOffset: { width: 0, height: 0 }, elevation: 6,
  },

  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xxxl, gap: spacing.md },
  emptyTitle: { fontSize: 18, fontWeight: fontWeights.heavy, color: colors.text },
  retryBtn: { minWidth: 160, marginTop: spacing.sm },

  ratingCard: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.primary,
    padding: spacing.lg,
    gap: spacing.md,
    alignItems: 'center',
  },
  ratingTitle: { fontSize: 16, fontWeight: fontWeights.heavy, color: colors.text },
  starsRow: { flexDirection: 'row', gap: spacing.sm },
  ratingInput: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.text,
    fontSize: 14,
  },
  ratingSubmit: { minWidth: 180 },
  ratingThanks: { ...typography.sm, color: colors.success, fontWeight: fontWeights.semibold },
  mapLinkBtn: {
    backgroundColor: colors.infoFaded,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.accentBlueBrightFaded,
  },
  mapLinkText: { color: colors.accentBlueBright, fontWeight: fontWeights.bold, fontSize: 14 },
  queueCard: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  queueTitle: { color: colors.text, fontSize: 14, fontWeight: fontWeights.bold, marginBottom: 4 },
  queueSub: { color: colors.textSub, fontSize: 12 },

  refundCard: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    backgroundColor: colors.successFaded,
    borderRadius: radius.lg, borderWidth: 1, borderColor: colors.success + '40',
    padding: spacing.md,
    marginHorizontal: spacing.md, marginBottom: spacing.sm,
  },
  refundTitle: { color: colors.text, fontSize: 14, fontWeight: fontWeights.bold },
  refundSub: { color: colors.textSub, fontSize: 12, marginTop: 2 },
  refundLink: {
    borderWidth: 1.5, borderColor: colors.success, borderRadius: radius.sm,
    paddingVertical: 6, paddingHorizontal: spacing.sm,
  },
  refundLinkText: { color: colors.success, fontWeight: fontWeights.bold, fontSize: 12 },
});

// Progress bar dedicated styles
const pb = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  title: { fontSize: 12, fontWeight: fontWeights.bold, color: colors.textSub, textTransform: 'uppercase', letterSpacing: letterSpacing.wide },
  pctBadge: {
    backgroundColor: colors.primaryFaded,
    borderRadius: radius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  pctText: { fontSize: 12, fontWeight: fontWeights.heavy, color: colors.primary },
  refreshLabel: { fontSize: 10, fontWeight: fontWeights.semibold, color: colors.textMuted },

  stepsRow: { flexDirection: 'row', alignItems: 'flex-start' },

  stepItem: { flex: 1, alignItems: 'center' },

  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    height: 32,
  },

  connector: {
    flex: 1,
    height: 3,
    backgroundColor: colors.border,
    borderRadius: 2,
  },
  connectorFilled: { backgroundColor: colors.primary },
  invisible: { opacity: 0 },

  dotWrapper: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(245,158,11,0.25)',
  },
  dot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotDone: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dotCurrent: {
    borderColor: colors.primary,
    borderWidth: 2.5,
    backgroundColor: colors.bg,
    shadowColor: colors.primary,
    shadowOpacity: 0.6,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },

  stepLabel: {
    fontSize: 10,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 13,
    fontWeight: fontWeights.medium,
  },
  stepLabelActive: {
    color: colors.text,
    fontWeight: fontWeights.bold,
  },

  callout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  calloutDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
  calloutText: {
    fontSize: 13,
    fontWeight: fontWeights.bold,
    color: colors.text,
  },
});

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { lightImpact } from '../utils/haptics';

const CART_KEY = 'amber_cart_v1';

export type CartModifier = { name: string; pricePaise: number };

export type CartLine = {
  menuItemId: string;
  lineKey: string;          // unique per (item + chosen options); == menuItemId for simple items
  name: string;
  pricePaise: number;       // unit price incl. base variant; modifiers add on top
  quantity: number;
  restaurantId: string;
  restaurantName: string;
  isVeg?: boolean;
  photoUrl?: string;
  modifiers?: CartModifier[];
  variantId?: string;        // for server-authoritative repricing
  optionIds?: string[];
};

export function cartLineUnitPaise(line: Pick<CartLine, 'pricePaise' | 'modifiers'>) {
  return line.pricePaise + (line.modifiers ?? []).reduce((s, m) => s + m.pricePaise, 0);
}

function computeLineKey(menuItemId: string, modifiers?: CartModifier[]) {
  if (!modifiers || modifiers.length === 0) return menuItemId;
  return menuItemId + '|' + modifiers.map(m => m.name).sort().join(',');
}

export type OrderMode = 'delivery' | 'pickup' | 'dine_in' | 'quick_dine_in';

// Date-effective per-restaurant charges (admin-configured), delivered on the
// menu payload so checkout display matches server pricing. null = unknown →
// checkout falls back to the platform default constants.
export type RestaurantCharges = {
  gstFoodPercent: number;
  gstServicesPercent: number;
  deliveryFeePaise: number;
  freeDeliveryAbovePaise: number | null;
  platformFeePaise: number;
  platformMinPaise: number | null;
};

// Which order types the currently-browsed restaurant offers. null = unknown
// (e.g. cart restored from storage before visiting a restaurant) → treat all as
// available and let the backend enforce.
export type OrderTypeAvailability = Record<OrderMode, boolean>;

// Bulk cart replacement — used by "reorder → checkout". Carries everything the
// Checkout screen reads from context, so it can render/price without visiting
// the menu first.
export type LoadCartPayload = {
  restaurantId: string;
  restaurantName: string;
  lines: Array<Omit<CartLine, 'lineKey' | 'restaurantId' | 'restaurantName'>>;
  supports: OrderTypeAvailability;
  charges: RestaurantCharges | null;
  packagingPaise: number;
};

type CartState = {
  items: CartLine[];
  restaurantId: string;
  restaurantName: string;
  totalItems: number;
  totalPaise: number;
  appliedCoupon: string;
  orderMode: OrderMode;
  setOrderMode: (mode: OrderMode) => void;
  restaurantSupports: OrderTypeAvailability | null;
  setRestaurantSupports: (support: OrderTypeAvailability | null) => void;
  packagingPaise: number;
  setPackagingPaise: (paise: number) => void;
  charges: RestaurantCharges | null;
  setCharges: (charges: RestaurantCharges | null) => void;
  addItem: (item: Omit<CartLine, 'quantity' | 'lineKey'>) => void;
  addCustomLine: (line: Omit<CartLine, 'quantity' | 'lineKey'> & { modifiers?: CartModifier[] }) => void;
  incrementItem: (key: string) => void;
  removeItem: (key: string) => void;
  loadCart: (payload: LoadCartPayload) => void;
  getQty: (menuItemId: string) => number;
  applyCouponCode: (code: string) => void;
  clearCouponCode: () => void;
  clear: () => void;
};

const CartContext = createContext<CartState | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartLine[]>([]);
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [orderMode, setOrderMode] = useState<OrderMode>('delivery');
  const [restaurantSupports, setRestaurantSupports] = useState<OrderTypeAvailability | null>(null);
  const [packagingPaise, setPackagingPaise] = useState(0);
  const [charges, setCharges] = useState<RestaurantCharges | null>(null);
  const [hydrated, setHydrated] = useState(false);

  // Always-current ref so addItem never has a stale closure
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // Load persisted cart on mount
  useEffect(() => {
    SecureStore.getItemAsync(CART_KEY)
      .then(raw => {
        if (raw) setItems(JSON.parse(raw));
      })
      .catch(() => {})
      .finally(() => setHydrated(true));
  }, []);

  // Persist cart on every change (after hydration to avoid overwriting on load)
  useEffect(() => {
    if (!hydrated) return;
    SecureStore.setItemAsync(CART_KEY, JSON.stringify(items)).catch(() => {});
  }, [items, hydrated]);

  const restaurantId = items[0]?.restaurantId ?? '';
  const restaurantName = items[0]?.restaurantName ?? '';

  const totalItems = useMemo(() => items.reduce((s, l) => s + l.quantity, 0), [items]);
  const totalPaise = useMemo(() => items.reduce((s, l) => s + cartLineUnitPaise(l) * l.quantity, 0), [items]);

  // Core add: keys by lineKey so different customizations are separate lines and
  // identical ones stack. Used by both addItem (simple) and addCustomLine.
  const addLine = useCallback((input: Omit<CartLine, 'quantity' | 'lineKey'>) => {
    const current = itemsRef.current;
    const line: Omit<CartLine, 'quantity'> = { ...input, lineKey: computeLineKey(input.menuItemId, input.modifiers) };

    if (current.length > 0 && current[0].restaurantId !== line.restaurantId) {
      Alert.alert(
        'Start new cart?',
        `Your cart has items from ${current[0].restaurantName}. Adding from ${line.restaurantName} will clear your current cart.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Clear & Add', style: 'destructive', onPress: () => { setItems([{ ...line, quantity: 1 }]); lightImpact(); } },
        ]
      );
      return;
    }

    setItems(prev => {
      const existing = prev.find(l => l.lineKey === line.lineKey);
      if (existing) {
        return prev.map(l => l.lineKey === line.lineKey ? { ...l, quantity: l.quantity + 1 } : l);
      }
      return [...prev, { ...line, quantity: 1 }];
    });
    lightImpact();
  }, []);

  const addItem = useCallback((item: Omit<CartLine, 'quantity' | 'lineKey'>) => addLine(item), [addLine]);
  const addCustomLine = useCallback((line: Omit<CartLine, 'quantity' | 'lineKey'>) => addLine(line), [addLine]);

  // Bump an existing line's quantity by one. Accepts a lineKey (preferred) or a
  // bare menuItemId (simple items, lineKey == menuItemId) — mirrors removeItem.
  // Pure quantity op, so it never re-runs addLine's cross-restaurant guard.
  const incrementItem = useCallback((key: string) => {
    setItems(prev => {
      const line = prev.find(l => l.lineKey === key) ?? prev.find(l => l.menuItemId === key);
      if (!line) return prev;
      return prev.map(l => l.lineKey === line.lineKey ? { ...l, quantity: l.quantity + 1 } : l);
    });
    lightImpact();
  }, []);

  // Replace the whole cart from a prepared payload (reorder → checkout). Sets
  // items, restaurant capabilities, charges and packaging atomically, and snaps
  // the order mode to the first type the restaurant actually offers. Resets any
  // stale coupon so pricing starts clean.
  const loadCart = useCallback((payload: LoadCartPayload) => {
    const lines: CartLine[] = payload.lines.map(l => ({
      ...l,
      restaurantId: payload.restaurantId,
      restaurantName: payload.restaurantName,
      lineKey: computeLineKey(l.menuItemId, l.modifiers),
    }));
    setItems(lines);
    setRestaurantSupports(payload.supports);
    setCharges(payload.charges);
    setPackagingPaise(payload.packagingPaise);
    setAppliedCoupon('');
    const order: OrderMode[] = ['delivery', 'pickup', 'dine_in', 'quick_dine_in'];
    const firstSupported = order.find(m => payload.supports[m]);
    if (firstSupported) setOrderMode(firstSupported);
  }, []);

  // Accepts a lineKey (preferred) or a bare menuItemId (simple items, lineKey == menuItemId).
  const removeItem = useCallback((key: string) => {
    setItems(prev => {
      const line = prev.find(l => l.lineKey === key) ?? prev.find(l => l.menuItemId === key);
      if (!line) return prev;
      if (line.quantity <= 1) return prev.filter(l => l.lineKey !== line.lineKey);
      return prev.map(l => l.lineKey === line.lineKey ? { ...l, quantity: l.quantity - 1 } : l);
    });
  }, []);

  // Total quantity across all lines (customizations) of a menu item.
  const getQty = useCallback((menuItemId: string) => {
    return items.filter(l => l.menuItemId === menuItemId).reduce((s, l) => s + l.quantity, 0);
  }, [items]);

  const applyCouponCode = useCallback((code: string) => setAppliedCoupon(code), []);
  const clearCouponCode = useCallback(() => setAppliedCoupon(''), []);
  const clear = useCallback(() => { setItems([]); setAppliedCoupon(''); setOrderMode('delivery'); setRestaurantSupports(null); }, []);

  return (
    <CartContext.Provider value={{
      items, restaurantId, restaurantName,
      totalItems, totalPaise, appliedCoupon,
      orderMode, setOrderMode,
      restaurantSupports, setRestaurantSupports,
      packagingPaise, setPackagingPaise,
      charges, setCharges,
      addItem, addCustomLine, incrementItem, removeItem, loadCart, getQty,
      applyCouponCode, clearCouponCode, clear,
    }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { lightImpact } from '../utils/haptics';

const CART_KEY = 'amber_cart_v1';

export type CartLine = {
  menuItemId: string;
  name: string;
  pricePaise: number;
  quantity: number;
  restaurantId: string;
  restaurantName: string;
  isVeg?: boolean;
  photoUrl?: string;
};

export type OrderMode = 'delivery' | 'pickup' | 'dine_in' | 'quick_dine_in';

// Which order types the currently-browsed restaurant offers. null = unknown
// (e.g. cart restored from storage before visiting a restaurant) → treat all as
// available and let the backend enforce.
export type OrderTypeAvailability = Record<OrderMode, boolean>;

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
  addItem: (item: Omit<CartLine, 'quantity'>) => void;
  removeItem: (menuItemId: string) => void;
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
  const totalPaise = useMemo(() => items.reduce((s, l) => s + l.pricePaise * l.quantity, 0), [items]);

  const addItem = useCallback((item: Omit<CartLine, 'quantity'>) => {
    const current = itemsRef.current;

    if (current.length > 0 && current[0].restaurantId !== item.restaurantId) {
      Alert.alert(
        'Start new cart?',
        `Your cart has items from ${current[0].restaurantName}. Adding from ${item.restaurantName} will clear your current cart.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Clear & Add',
            style: 'destructive',
            onPress: () => {
              setItems([{ ...item, quantity: 1 }]);
              lightImpact();
            },
          },
        ]
      );
      return;
    }

    setItems(prev => {
      const existing = prev.find(l => l.menuItemId === item.menuItemId);
      if (existing) {
        return prev.map(l => l.menuItemId === item.menuItemId ? { ...l, quantity: l.quantity + 1 } : l);
      }
      return [...prev, { ...item, quantity: 1 }];
    });
    lightImpact();
  }, []);

  const removeItem = useCallback((menuItemId: string) => {
    setItems(prev => {
      const line = prev.find(l => l.menuItemId === menuItemId);
      if (!line) return prev;
      if (line.quantity <= 1) return prev.filter(l => l.menuItemId !== menuItemId);
      return prev.map(l => l.menuItemId === menuItemId ? { ...l, quantity: l.quantity - 1 } : l);
    });
  }, []);

  const getQty = useCallback((menuItemId: string) => {
    return items.find(l => l.menuItemId === menuItemId)?.quantity ?? 0;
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
      addItem, removeItem, getQty,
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

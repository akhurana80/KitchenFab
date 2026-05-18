import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

export type CartLine = {
  menuItemId: string;
  name: string;
  pricePaise: number;
  quantity: number;
  restaurantId: string;
  restaurantName: string;
  isVeg?: boolean;
};

type CartState = {
  items: CartLine[];
  restaurantId: string;
  restaurantName: string;
  totalItems: number;
  totalPaise: number;
  addItem: (item: Omit<CartLine, 'quantity'>) => void;
  removeItem: (menuItemId: string) => void;
  getQty: (menuItemId: string) => number;
  clear: () => void;
};

const CartContext = createContext<CartState | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartLine[]>([]);

  const restaurantId = items[0]?.restaurantId ?? '';
  const restaurantName = items[0]?.restaurantName ?? '';

  const totalItems = useMemo(() => items.reduce((s, l) => s + l.quantity, 0), [items]);
  const totalPaise = useMemo(() => items.reduce((s, l) => s + l.pricePaise * l.quantity, 0), [items]);

  const addItem = useCallback((item: Omit<CartLine, 'quantity'>) => {
    setItems(prev => {
      if (prev.length > 0 && prev[0].restaurantId !== item.restaurantId) {
        // Different restaurant — replace cart
        return [{ ...item, quantity: 1 }];
      }
      const existing = prev.find(l => l.menuItemId === item.menuItemId);
      if (existing) {
        return prev.map(l => l.menuItemId === item.menuItemId ? { ...l, quantity: l.quantity + 1 } : l);
      }
      return [...prev, { ...item, quantity: 1 }];
    });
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

  const clear = useCallback(() => setItems([]), []);

  return (
    <CartContext.Provider value={{
      items, restaurantId, restaurantName,
      totalItems, totalPaise,
      addItem, removeItem, getQty, clear,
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

/**
 * Cart business logic tests
 * Tests the pure logic functions extracted from CartContext:
 * totalItems, totalPaise calculations, add/remove/qty rules.
 */

import type { CartLine } from '../src/context/CartContext';

// ── Pure helpers (extracted to keep tests framework-free) ─────────────────────

function totalItems(items: CartLine[]) {
  return items.reduce((s, l) => s + l.quantity, 0);
}

function totalPaise(items: CartLine[]) {
  return items.reduce((s, l) => s + l.pricePaise * l.quantity, 0);
}

function addItem(items: CartLine[], item: Omit<CartLine, 'quantity'>): CartLine[] {
  const existing = items.find(l => l.menuItemId === item.menuItemId);
  if (existing) {
    return items.map(l => l.menuItemId === item.menuItemId ? { ...l, quantity: l.quantity + 1 } : l);
  }
  return [...items, { ...item, quantity: 1 }];
}

function removeItem(items: CartLine[], menuItemId: string): CartLine[] {
  const line = items.find(l => l.menuItemId === menuItemId);
  if (!line) return items;
  if (line.quantity <= 1) return items.filter(l => l.menuItemId !== menuItemId);
  return items.map(l => l.menuItemId === menuItemId ? { ...l, quantity: l.quantity - 1 } : l);
}

function getQty(items: CartLine[], menuItemId: string): number {
  return items.find(l => l.menuItemId === menuItemId)?.quantity ?? 0;
}

function isDifferentRestaurant(items: CartLine[], restaurantId: string): boolean {
  return items.length > 0 && items[0].restaurantId !== restaurantId;
}

// ── Fixtures ──────────────────────────────────────────────────────────────────

const REST_A = { restaurantId: 'rest-a', restaurantName: 'Burger Palace' };
const REST_B = { restaurantId: 'rest-b', restaurantName: 'Pizza Hub' };

function item(id: string, name: string, price: number, rest = REST_A): Omit<CartLine, 'quantity'> {
  return { menuItemId: id, lineKey: id, name, pricePaise: price, ...rest };
}

// ── totalItems ────────────────────────────────────────────────────────────────

describe('totalItems', () => {
  test('empty cart returns 0', () => {
    expect(totalItems([])).toBe(0);
  });

  test('sums quantities across all lines', () => {
    const cart: CartLine[] = [
      { ...item('i1', 'Burger', 15000), quantity: 2 },
      { ...item('i2', 'Fries', 8000), quantity: 3 },
    ];
    expect(totalItems(cart)).toBe(5);
  });

  test('single item quantity 1', () => {
    const cart: CartLine[] = [{ ...item('i1', 'Burger', 15000), quantity: 1 }];
    expect(totalItems(cart)).toBe(1);
  });
});

// ── totalPaise ────────────────────────────────────────────────────────────────

describe('totalPaise', () => {
  test('empty cart returns 0', () => {
    expect(totalPaise([])).toBe(0);
  });

  test('calculates price × quantity per line and sums', () => {
    const cart: CartLine[] = [
      { ...item('i1', 'Burger', 15000), quantity: 2 },  // 30000
      { ...item('i2', 'Fries', 8000), quantity: 1 },    //  8000
    ];
    expect(totalPaise(cart)).toBe(38000);
  });

  test('high quantity order', () => {
    const cart: CartLine[] = [{ ...item('i1', 'Thali', 25000), quantity: 10 }];
    expect(totalPaise(cart)).toBe(250000);
  });
});

// ── addItem ───────────────────────────────────────────────────────────────────

describe('addItem', () => {
  test('adds a new item with quantity 1', () => {
    const result = addItem([], item('i1', 'Burger', 15000));
    expect(result).toHaveLength(1);
    expect(result[0].quantity).toBe(1);
    expect(result[0].name).toBe('Burger');
  });

  test('increments quantity when same item added again', () => {
    let cart = addItem([], item('i1', 'Burger', 15000));
    cart = addItem(cart, item('i1', 'Burger', 15000));
    expect(cart).toHaveLength(1);
    expect(cart[0].quantity).toBe(2);
  });

  test('adds different items as separate lines', () => {
    let cart = addItem([], item('i1', 'Burger', 15000));
    cart = addItem(cart, item('i2', 'Fries', 8000));
    expect(cart).toHaveLength(2);
  });

  test('preserves isVeg flag', () => {
    const result = addItem([], { ...item('i1', 'Paneer', 20000), isVeg: true });
    expect(result[0].isVeg).toBe(true);
  });

  test('does not mutate original array', () => {
    const original: CartLine[] = [];
    addItem(original, item('i1', 'Burger', 15000));
    expect(original).toHaveLength(0);
  });
});

// ── removeItem ────────────────────────────────────────────────────────────────

describe('removeItem', () => {
  test('decrements quantity when > 1', () => {
    const cart: CartLine[] = [{ ...item('i1', 'Burger', 15000), quantity: 3 }];
    const result = removeItem(cart, 'i1');
    expect(result[0].quantity).toBe(2);
  });

  test('removes line entirely when quantity is 1', () => {
    const cart: CartLine[] = [{ ...item('i1', 'Burger', 15000), quantity: 1 }];
    const result = removeItem(cart, 'i1');
    expect(result).toHaveLength(0);
  });

  test('no-op when item not in cart', () => {
    const cart: CartLine[] = [{ ...item('i1', 'Burger', 15000), quantity: 1 }];
    const result = removeItem(cart, 'unknown-id');
    expect(result).toHaveLength(1);
  });

  test('only removes the targeted line, leaves others intact', () => {
    const cart: CartLine[] = [
      { ...item('i1', 'Burger', 15000), quantity: 2 },
      { ...item('i2', 'Fries', 8000), quantity: 1 },
    ];
    const result = removeItem(cart, 'i2');
    expect(result).toHaveLength(1);
    expect(result[0].menuItemId).toBe('i1');
  });
});

// ── getQty ────────────────────────────────────────────────────────────────────

describe('getQty', () => {
  test('returns 0 for empty cart', () => {
    expect(getQty([], 'i1')).toBe(0);
  });

  test('returns correct quantity', () => {
    const cart: CartLine[] = [{ ...item('i1', 'Burger', 15000), quantity: 4 }];
    expect(getQty(cart, 'i1')).toBe(4);
  });

  test('returns 0 for item not in cart', () => {
    const cart: CartLine[] = [{ ...item('i1', 'Burger', 15000), quantity: 2 }];
    expect(getQty(cart, 'other-item')).toBe(0);
  });
});

// ── Multi-restaurant conflict detection ───────────────────────────────────────

describe('isDifferentRestaurant', () => {
  test('returns false for empty cart', () => {
    expect(isDifferentRestaurant([], REST_A.restaurantId)).toBe(false);
  });

  test('returns false when same restaurant', () => {
    const cart: CartLine[] = [{ ...item('i1', 'Burger', 15000, REST_A), quantity: 1 }];
    expect(isDifferentRestaurant(cart, REST_A.restaurantId)).toBe(false);
  });

  test('returns true when different restaurant', () => {
    const cart: CartLine[] = [{ ...item('i1', 'Burger', 15000, REST_A), quantity: 1 }];
    expect(isDifferentRestaurant(cart, REST_B.restaurantId)).toBe(true);
  });
});

// ── End-to-end cart scenario ──────────────────────────────────────────────────

describe('Full cart scenario', () => {
  test('build an order, check totals, then clear', () => {
    let cart: CartLine[] = [];

    // Add 2 different items from same restaurant
    cart = addItem(cart, item('i1', 'Burger', 15000, REST_A));
    cart = addItem(cart, item('i2', 'Fries', 8000, REST_A));
    cart = addItem(cart, item('i1', 'Burger', 15000, REST_A)); // increment

    expect(totalItems(cart)).toBe(3);
    expect(totalPaise(cart)).toBe(38000); // 2×15000 + 1×8000

    // Remove one burger
    cart = removeItem(cart, 'i1');
    expect(getQty(cart, 'i1')).toBe(1);
    expect(totalPaise(cart)).toBe(23000); // 1×15000 + 1×8000

    // Clear
    cart = [];
    expect(totalItems(cart)).toBe(0);
    expect(totalPaise(cart)).toBe(0);
  });
});

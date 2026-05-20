/**
 * AmberKitchen customer API client — full endpoint coverage
 * Tests every public method: correct URL, HTTP method, headers, body, and error propagation.
 */

import { api } from '../src/api';

const BASE = 'http://localhost:8080';
const TOKEN = 'test-bearer-token-abc';

// ── Helpers ───────────────────────────────────────────────────────────────────

function mockFetch(body: unknown, status = 200) {
  global.fetch = jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  } as Response);
}

function mockFetchError(msg: string) {
  global.fetch = jest.fn().mockRejectedValue(new Error(msg));
}

function lastCall() {
  return (global.fetch as jest.Mock).mock.calls[0] as [string, RequestInit];
}
function lastUrl() { return lastCall()[0]; }
function lastInit() { return lastCall()[1]; }
function lastBody() { return JSON.parse(lastInit().body as string); }
function lastHeaders() { return lastInit().headers as Record<string, string>; }

beforeEach(() => {
  api.clearToken();
});

// ── Token management ──────────────────────────────────────────────────────────

describe('Token management', () => {
  test('setToken attaches Authorization header to requests', async () => {
    api.setToken(TOKEN);
    mockFetch({ sent: true });
    await api.requestOtp('9999999999');
    expect(lastHeaders()['authorization']).toBe(`Bearer ${TOKEN}`);
  });

  test('clearToken removes Authorization header', async () => {
    api.setToken(TOKEN);
    api.clearToken();
    mockFetch({ sent: true });
    await api.requestOtp('9999999999');
    expect(lastHeaders()['authorization']).toBeUndefined();
  });

  test('setUnauthorizedHandler is called on 401 response', async () => {
    const handler = jest.fn();
    api.setUnauthorizedHandler(handler);
    mockFetch({ error: 'Missing bearer token' }, 401);
    await expect(api.trendingRestaurants()).rejects.toThrow();
    expect(handler).toHaveBeenCalledTimes(1);
    api.setUnauthorizedHandler(() => {});
  });
});

// ── Auth ──────────────────────────────────────────────────────────────────────

describe('Auth', () => {
  test('requestOtp — POST /auth/otp/request with phone', async () => {
    mockFetch({ sent: true, devCode: '123456' });
    const res = await api.requestOtp('9876543210');
    expect(lastUrl()).toBe(`${BASE}/api/v1/auth/otp/request`);
    expect(lastInit().method).toBe('POST');
    expect(lastBody()).toEqual({ phone: '9876543210' });
    expect(res.sent).toBe(true);
    expect(res.devCode).toBe('123456');
  });

  test('requestOtp — propagates error message', async () => {
    mockFetch({ error: 'Rate limit exceeded' }, 429);
    await expect(api.requestOtp('9876543210')).rejects.toThrow('Rate limit exceeded');
  });

  test('verifyOtp — POST /auth/otp/verify with role=customer', async () => {
    const token = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.x';
    mockFetch({ token, user: { id: '1', role: 'customer' } });
    const res = await api.verifyOtp('9876543210', '123456');
    expect(lastUrl()).toBe(`${BASE}/api/v1/auth/otp/verify`);
    expect(lastBody()).toEqual({ phone: '9876543210', code: '123456', role: 'customer' });
    expect(res.token).toBe(token);
  });

  test('verifyOtp — rejects on wrong OTP', async () => {
    mockFetch({ error: 'Invalid OTP' }, 400);
    await expect(api.verifyOtp('9876543210', '000000')).rejects.toThrow('Invalid OTP');
  });
});

// ── Restaurants & menu ────────────────────────────────────────────────────────

describe('Restaurants & menu', () => {
  beforeEach(() => api.setToken(TOKEN));

  test('trendingRestaurants — GET with lat/lng', async () => {
    mockFetch([]);
    await api.trendingRestaurants(28.6139, 77.209);
    expect(lastUrl()).toBe(`${BASE}/api/v1/restaurants/trending?limit=30&lat=28.6139&lng=77.209`);
    expect(lastInit().method).toBe('GET');
  });

  test('trendingRestaurants — GET without coords', async () => {
    mockFetch([]);
    await api.trendingRestaurants();
    expect(lastUrl()).toBe(`${BASE}/api/v1/restaurants/trending?limit=30`);
  });

  test('searchRestaurants — builds query string correctly', async () => {
    mockFetch([]);
    await api.searchRestaurants({ q: 'pizza', cuisine: 'Italian', minRating: 4, lat: 28.6, lng: 77.2 });
    const url = lastUrl();
    expect(url).toContain('q=pizza');
    expect(url).toContain('cuisine=Italian');
    expect(url).toContain('minRating=4');
    expect(url).toContain('lat=28.6');
    expect(url).toContain('lng=77.2');
  });

  test('searchRestaurants — omits undefined params', async () => {
    mockFetch([]);
    await api.searchRestaurants({ q: 'burger' });
    const url = lastUrl();
    expect(url).toContain('q=burger');
    expect(url).not.toContain('cuisine');
    expect(url).not.toContain('lat');
  });

  test('getRestaurantMenu — GET /restaurants/:id/menu', async () => {
    const menuItems = [{ menu_item_id: 'item1', menu_item_name: 'Burger', price_paise: 15000 }];
    mockFetch(menuItems);
    const res = await api.getRestaurantMenu('rest-123');
    expect(lastUrl()).toBe(`${BASE}/api/v1/restaurants/rest-123/menu`);
    expect(res).toEqual(menuItems);
  });

  test('marketplaceOffers — GET /marketplace/offers', async () => {
    mockFetch([{ id: 'o1', code: 'SAVE50' }]);
    const res = await api.marketplaceOffers();
    expect(lastUrl()).toBe(`${BASE}/api/v1/marketplace/offers`);
    expect(res[0].code).toBe('SAVE50');
  });
});

// ── Orders ────────────────────────────────────────────────────────────────────

describe('Orders', () => {
  beforeEach(() => api.setToken(TOKEN));

  const orderPayload = {
    restaurantId: 'rest-1',
    deliveryAddress: '123 Test St',
    deliveryLat: 28.6139,
    deliveryLng: 77.209,
    items: [{ name: 'Burger', quantity: 2, pricePaise: 15000 }],
    idempotencyKey: 'idem-key-1',
  };

  test('createOrder — POST /orders with idempotency-key header', async () => {
    mockFetch({ id: 'ord-1', status: 'created', totalPaise: 30000 });
    await api.createOrder(orderPayload);
    expect(lastUrl()).toBe(`${BASE}/api/v1/orders`);
    expect(lastInit().method).toBe('POST');
    expect(lastHeaders()['idempotency-key']).toBe('idem-key-1');
    expect(lastBody().restaurantId).toBe('rest-1');
    expect(lastBody().items).toHaveLength(1);
  });

  test('createOrder — returns camelCase OrderCreated', async () => {
    mockFetch({ id: 'ord-1', status: 'created', totalPaise: 48400, discountPaise: 5000, couponCode: 'SAVE50' });
    const res = await api.createOrder({ ...orderPayload, couponCode: 'SAVE50' });
    expect(res.id).toBe('ord-1');
    expect(res.totalPaise).toBe(48400);
    expect(res.discountPaise).toBe(5000);
  });

  test('createOrder — rejects with server error message', async () => {
    mockFetch({ error: 'Restaurant is closed' }, 422);
    await expect(api.createOrder(orderPayload)).rejects.toThrow('Restaurant is closed');
  });

  test('getOrders — GET /orders', async () => {
    mockFetch([{ id: 'ord-1', status: 'delivered', total_paise: 30000 }]);
    const res = await api.getOrders();
    expect(lastUrl()).toBe(`${BASE}/api/v1/orders`);
    expect(res[0].id).toBe('ord-1');
  });

  test('getOrder — GET /orders/:id', async () => {
    mockFetch({ id: 'ord-1', status: 'preparing', total_paise: 30000, items: [], history: [] });
    const res = await api.getOrder('ord-1');
    expect(lastUrl()).toBe(`${BASE}/api/v1/orders/ord-1`);
    expect(res.status).toBe('preparing');
  });

  test('cancelOrder — POST /orders/:id/cancel with reason', async () => {
    mockFetch({});
    await api.cancelOrder('ord-1', 'Changed my mind');
    expect(lastUrl()).toBe(`${BASE}/api/v1/orders/ord-1/cancel`);
    expect(lastBody().reason).toBe('Changed my mind');
  });

  test('reorder — POST /orders/:id/reorder, returns new OrderCreated', async () => {
    mockFetch({ id: 'ord-2', status: 'created', totalPaise: 30000 });
    const res = await api.reorder('ord-1');
    expect(lastUrl()).toBe(`${BASE}/api/v1/orders/ord-1/reorder`);
    expect(res.id).toBe('ord-2');
    expect(res.totalPaise).toBe(30000);
  });
});

// ── Payments ──────────────────────────────────────────────────────────────────

describe('Payments', () => {
  beforeEach(() => api.setToken(TOKEN));

  test('createPayment — POST /payments/create', async () => {
    mockFetch({ provider: 'phonepe', deepLinkUrl: 'phonepe://pay?ref=123' });
    const res = await api.createPayment('phonepe', 'ord-1', 48400);
    expect(lastUrl()).toBe(`${BASE}/api/v1/payments/create`);
    expect(lastBody()).toEqual({ provider: 'phonepe', orderId: 'ord-1', amountPaise: 48400 });
    expect(res.deepLinkUrl).toBe('phonepe://pay?ref=123');
  });

  test('paymentStatus — GET /payments/orders/:orderId/status', async () => {
    mockFetch({ orderId: 'ord-1', state: 'paid' });
    const res = await api.paymentStatus('ord-1');
    expect(lastUrl()).toBe(`${BASE}/api/v1/payments/orders/ord-1/status`);
    expect(res.state).toBe('paid');
  });

  test('requestRefund — POST /payments/refunds', async () => {
    mockFetch({ id: 'ref-1' });
    const res = await api.requestRefund('ord-1', 'Item not delivered');
    expect(lastUrl()).toBe(`${BASE}/api/v1/payments/refunds`);
    expect(lastBody()).toEqual({ orderId: 'ord-1', reason: 'Item not delivered' });
    expect(res.id).toBe('ref-1');
  });
});

// ── Tracking & ETA ────────────────────────────────────────────────────────────

describe('Tracking & ETA', () => {
  beforeEach(() => api.setToken(TOKEN));

  test('orderEta — GET /tracking/orders/:id/eta', async () => {
    mockFetch({
      predictedEtaMinutes: 22,
      predictedDeliveryAt: '2026-05-18T16:00:00Z',
      route: { origin: { lat: 28.6, lng: 77.2 }, pickup: { lat: 28.6, lng: 77.2 }, dropoff: { lat: 28.6, lng: 77.2 }, distanceToPickupKm: 1.2, distanceToDropoffKm: 3.5 },
    });
    const res = await api.orderEta('ord-1');
    expect(lastUrl()).toBe(`${BASE}/api/v1/tracking/orders/ord-1/eta`);
    expect(res.predictedEtaMinutes).toBe(22);
  });
});

// ── Reviews & support ────────────────────────────────────────────────────────

describe('Reviews & support', () => {
  beforeEach(() => api.setToken(TOKEN));

  test('createReview — POST /marketplace/restaurants/:id/reviews', async () => {
    mockFetch({});
    await api.createReview('rest-1', 5, 'Excellent!', 'ord-1');
    expect(lastUrl()).toBe(`${BASE}/api/v1/marketplace/restaurants/rest-1/reviews`);
    expect(lastBody()).toEqual({ rating: 5, comment: 'Excellent!', orderId: 'ord-1' });
  });

  test('createReview — orderId is optional', async () => {
    mockFetch({});
    await api.createReview('rest-1', 4, 'Good food');
    expect(lastBody()).toEqual({ rating: 4, comment: 'Good food' });
    expect(lastBody().orderId).toBeUndefined();
  });

  test('createSupportTicket — POST /marketplace/support/tickets', async () => {
    mockFetch({});
    await api.createSupportTicket('order', 'Missing item', 'My order was incomplete', 'ord-1');
    expect(lastUrl()).toBe(`${BASE}/api/v1/marketplace/support/tickets`);
    expect(lastBody()).toEqual({ category: 'order', subject: 'Missing item', message: 'My order was incomplete', orderId: 'ord-1' });
  });

  test('createSupportTicket — orderId is optional', async () => {
    mockFetch({});
    await api.createSupportTicket('general', 'Question', 'How do I cancel?');
    expect(lastBody().orderId).toBeUndefined();
  });
});

// ── Push notifications ────────────────────────────────────────────────────────

describe('Push notifications', () => {
  beforeEach(() => api.setToken(TOKEN));

  test('registerPushToken — POST /notifications/device-token', async () => {
    mockFetch({});
    await api.registerPushToken('ExponentPushToken[abc123def456ghi]');
    expect(lastUrl()).toBe(`${BASE}/api/v1/notifications/device-token`);
    expect(lastBody()).toEqual({ token: 'ExponentPushToken[abc123def456ghi]', platform: 'ios' });
  });
});

// ── Error handling ────────────────────────────────────────────────────────────

describe('Error handling', () => {
  beforeEach(() => api.setToken(TOKEN));

  test('network error — propagates as Error', async () => {
    mockFetchError('Network request failed');
    await expect(api.getOrders()).rejects.toThrow('Network request failed');
  });

  test('500 — uses HTTP status fallback when body has no error field', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => '{}',
    } as Response);
    await expect(api.getOrders()).rejects.toThrow('HTTP 500');
  });

  test('empty body — handled gracefully', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '',
    } as Response);
    const res = await api.cancelOrder('ord-1', 'test');
    expect(res).toBeNull();
  });
});

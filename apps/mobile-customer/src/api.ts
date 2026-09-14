import { Platform } from 'react-native';
import { config } from './config';

class ApiClient {
  private token = '';
  private onUnauthorized?: () => void;

  setToken(t: string) { this.token = t; }
  clearToken() { this.token = ''; }
  setUnauthorizedHandler(fn: () => void) { this.onUnauthorized = fn; }

  private headers(extra?: Record<string, string>): Record<string, string> {
    return {
      'content-type': 'application/json',
      ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
      ...extra,
    };
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`${config.apiBaseUrl}${path}`, {
      ...init,
      headers: this.headers(init.headers as Record<string, string>),
    });
    const text = await res.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch (e) {
      console.error('JSON parse error:', e, 'Response:', text.substring(0, 200));
      throw new Error(`Invalid response from server: ${text.substring(0, 100)}`);
    }
    if (res.status === 401) {
      this.onUnauthorized?.();
    }
    if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
    return body as T;
  }

  private get<T>(path: string) {
    return this.request<T>(path, { method: 'GET' });
  }
  private post<T>(path: string, body: unknown, extra?: Record<string, string>) {
    return this.request<T>(path, { method: 'POST', body: JSON.stringify(body), headers: extra });
  }
  private patch<T>(path: string, body: unknown) {
    return this.request<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
  }
  private put<T>(path: string) {
    return this.request<T>(path, { method: 'PUT' });
  }
  private del<T>(path: string) {
    return this.request<T>(path, { method: 'DELETE' });
  }

  // Auth
  requestOtp(phone: string) {
    return this.post<{ sent: boolean; devCode?: string }>('/api/v1/auth/otp/request', { phone });
  }
  verifyOtp(phone: string, code: string) {
    return this.post<{ token: string; user: { id: string; role: string; name?: string | null; first_name?: string | null } }>(
      '/api/v1/auth/otp/verify', { phone, code, role: 'customer' }
    );
  }
  requestOtpEmail(email: string) {
    return this.post<{ sent: boolean; devCode?: string }>('/api/v1/auth/otp/request', { email });
  }
  verifyOtpEmail(email: string, code: string) {
    return this.post<{ token: string; user: { id: string; role: string; name?: string | null; first_name?: string | null } }>(
      '/api/v1/auth/otp/verify', { email, code, role: 'customer' }
    );
  }
  guestLogin(body: { name?: string; phone?: string }) {
    return this.post<{ token: string; user: { id: string; role: string; is_guest?: boolean }; guest: boolean }>(
      '/api/v1/auth/guest', body
    );
  }

  // Restaurants & menu
  searchRestaurants(params: {
    q?: string; cuisine?: string; diet?: string;
    minRating?: number; sort?: string; lat?: number; lng?: number;
    minPricePaise?: number; maxPricePaise?: number;
    dietary?: string; size?: string; crust?: string; style?: string; toppings?: string;
  }) {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.cuisine) qs.set('cuisine', params.cuisine);
    if (params.diet) qs.set('diet', params.diet);
    if (params.minRating != null) qs.set('minRating', String(params.minRating));
    if (params.sort) qs.set('sort', params.sort);
    if (params.lat != null) qs.set('lat', String(params.lat));
    if (params.lng != null) qs.set('lng', String(params.lng));
    if (params.minPricePaise != null) qs.set('minPricePaise', String(params.minPricePaise));
    if (params.maxPricePaise != null) qs.set('maxPricePaise', String(params.maxPricePaise));
    if (params.dietary) qs.set('dietary', params.dietary);
    if (params.size) qs.set('size', params.size);
    if (params.crust) qs.set('crust', params.crust);
    if (params.style) qs.set('style', params.style);
    if (params.toppings) qs.set('toppings', params.toppings);
    return this.get<MenuItem[]>(`/api/v1/restaurants/search?${qs}`);
  }
  getRestaurantMenu(restaurantId: string) {
    return this.get<MenuItem[]>(`/api/v1/restaurants/${restaurantId}/menu`);
  }
  trendingRestaurants(lat?: number, lng?: number) {
    const qs = new URLSearchParams({ limit: '30' });
    if (lat != null) qs.set('lat', String(lat));
    if (lng != null) qs.set('lng', String(lng));
    return this.get<TrendingRestaurant[]>(`/api/v1/restaurants/trending?${qs}`);
  }

  // Favourite restaurants (heart list) — server-side, persists across logins.
  getFavorites(lat?: number, lng?: number) {
    const qs = new URLSearchParams();
    if (lat != null) qs.set('lat', String(lat));
    if (lng != null) qs.set('lng', String(lng));
    const suffix = qs.toString() ? `?${qs}` : '';
    return this.get<TrendingRestaurant[]>(`/api/v1/favorites${suffix}`);
  }
  addFavorite(restaurantId: string) {
    return this.put<{ favorited: boolean }>(`/api/v1/favorites/${restaurantId}`);
  }
  removeFavorite(restaurantId: string) {
    return this.del<{ favorited: boolean }>(`/api/v1/favorites/${restaurantId}`);
  }

  marketplaceOffers() {
    return this.get<Offer[]>('/api/v1/marketplace/offers');
  }

  // Orders
  createOrder(body: {
    restaurantId: string;
    orderType?: 'delivery' | 'pickup' | 'dine_in' | 'quick_dine_in';
    partySize?: number;
    scheduledAt?: string;
    deliveryAddress?: string;
    deliveryLat?: number;
    deliveryLng?: number;
    items?: Array<{ name: string; quantity: number; pricePaise: number; modifiers?: Array<{ name: string; pricePaise: number }>; menuItemId?: string; variantId?: string; optionIds?: string[] }>;
    notes?: string;
    tipPaise?: number;
    deliveryInstructions?: string;
    walletApplyPaise?: number;
    paymentMethod?: 'cod' | 'cop' | 'coc' | 'phonepe' | 'paytm' | 'razorpay';
    couponCode?: string; idempotencyKey?: string;
  }) {
    const headers: Record<string, string> = {};
    if (body.idempotencyKey) headers['idempotency-key'] = body.idempotencyKey;
    return this.post<OrderCreated>('/api/v1/orders', { ...body, items: body.items ?? [] }, Object.keys(headers).length ? headers : undefined);
  }
  selectDineInFood(orderId: string, items: Array<{ name: string; quantity: number; pricePaise: number }>) {
    return this.post<{ status: string; totalPaise: number; depositPaise: number; orderId: string }>(
      `/api/v1/orders/${orderId}/select-food`, { items }
    );
  }
  getOrders() {
    return this.get<OrderSummary[]>('/api/v1/orders');
  }
  getOrder(id: string) {
    return this.get<OrderDetail>(`/api/v1/orders/${id}`);
  }
  cancelOrder(id: string, reason: string) {
    return this.post<void>(`/api/v1/orders/${id}/cancel`, { reason });
  }
  reorder(id: string) {
    return this.post<OrderCreated>(`/api/v1/orders/${id}/reorder`, {});
  }
  // Cart-ready snapshot for the reorder → checkout flow (creates nothing).
  reorderItems(id: string) {
    return this.get<ReorderItems>(`/api/v1/orders/${id}/reorder-items`);
  }
  pickupOnMyWay(id: string) {
    return this.post<{ status: string; depositPaise: number; remainingPaise: number; orderId: string }>(
      `/api/v1/orders/${id}/on-my-way`, {}
    );
  }
  pickupArrived(id: string) {
    return this.post<{ status: string; remainingPaise: number; orderId: string }>(
      `/api/v1/orders/${id}/arrived`, {}
    );
  }
  dineInPayDeposit(id: string) {
    return this.post<{ status: string; depositPaise: number; remainingPaise: number; orderId: string }>(
      `/api/v1/orders/${id}/pay-deposit`, {}
    );
  }
  dineInArrived(id: string) {
    return this.post<{ status: string; orderId: string }>(
      `/api/v1/orders/${id}/dine-in-arrived`, {}
    );
  }
  dineInPayBill(id: string) {
    return this.post<{ status: string; remainingPaise: number; orderId: string }>(
      `/api/v1/orders/${id}/pay-bill`, {}
    );
  }
  setOrderTable(orderId: string, tableNumber: string) {
    return this.patch<{ tableNumber: string; orderId: string }>(
      `/api/v1/orders/${orderId}/table`, { tableNumber }
    );
  }

  // Payments
  createPayment(provider: string, orderId: string, amountPaise: number) {
    return this.post<PaymentStart>('/api/v1/payments/create', { provider, orderId, amountPaise });
  }
  paymentStatus(orderId: string) {
    return this.get<PaymentStatus>(`/api/v1/payments/orders/${orderId}/status`);
  }
  /** Resolve a sandbox (no live gateway credentials) payment for UX testing. */
  simulatePayment(transactionId: string, outcome: 'success' | 'failure') {
    return this.post<{ ok: boolean; status: string }>(`/api/v1/payments/${transactionId}/simulate`, { outcome });
  }
  requestRefund(orderId: string, reason: string) {
    return this.post<{ id: string }>('/api/v1/payments/refunds', { orderId, reason });
  }
  /** Add money to OG Money wallet. Returns a payment to resolve (simulatePayment in sandbox). */
  walletTopup(amountPaise: number, provider = 'razorpay') {
    return this.post<PaymentStart>('/api/v1/payments/wallet/topup', { amountPaise, provider });
  }

  // Tracking & ETA
  orderEta(orderId: string) {
    return this.get<EtaResult>(`/api/v1/tracking/orders/${orderId}/eta`);
  }
  driverLocation(orderId: string) {
    return this.get<DriverLocation | null>(`/api/v1/tracking/orders/${orderId}/location`);
  }

  // Reviews & support
  createReview(restaurantId: string, rating: number, comment: string, orderId?: string) {
    return this.post<void>(`/api/v1/marketplace/restaurants/${restaurantId}/reviews`, {
      rating, comment, ...(orderId ? { orderId } : {})
    });
  }
  createSupportTicket(category: string, subject: string, message: string, orderId?: string) {
    return this.post<void>('/api/v1/marketplace/support/tickets', {
      category, subject, message, ...(orderId ? { orderId } : {})
    });
  }

  // Profile
  getProfile() {
    return this.get<UserProfile>('/api/v1/auth/profile');
  }
  updateProfile(body: Partial<Pick<UserProfile, 'first_name' | 'last_name' | 'default_address' | 'alternate_address' | 'date_of_birth' | 'email' | 'dietary_pref' | 'veg_only_restaurants' | 'veg_days'>>) {
    return this.patch<UserProfile>('/api/v1/auth/profile', body);
  }
  // Permanent account deletion (privacy policy / Play Store requirement).
  deleteAccount() {
    return this.del<{ deleted: boolean }>('/api/v1/auth/account');
  }

  // Push notifications
  registerPushToken(pushToken: string) {
    return this.post<void>('/api/v1/notifications/device-token', { token: pushToken, platform: Platform.OS });
  }

  // Wallet
  getWalletSummary() {
    return this.get<WalletSummary>('/api/v1/wallet/summary');
  }
  getWalletTransactions() {
    return this.get<WalletTransaction[]>('/api/v1/wallet/transactions');
  }

  // Rewards
  getRewardsPoints() {
    return this.get<RewardsPoints>('/api/v1/wallet/rewards/points');
  }
  claimBirthdayBonus() {
    return this.post<{ points: number; message: string }>('/api/v1/wallet/rewards/birthday/claim', {});
  }
  claimReferralCode(code: string) {
    return this.post<{ message: string }>('/api/v1/wallet/rewards/referral/claim', { code });
  }
  submitReceipt(body: { imageBase64: string; restaurantName?: string; totalPaise?: number }) {
    return this.post<{ status: string; message: string }>('/api/v1/wallet/rewards/receipt', body);
  }
}

export const api = new ApiClient();

// ── Types ──────────────────────────────────────────────────────────────────

// Per-restaurant order-type capability flags. Undefined is treated as supported
// (backward-compatible) by callers.
export type OrderTypeSupport = {
  supports_delivery?: boolean;
  supports_pickup?: boolean;
  supports_dine_in?: boolean;
  supports_quick_dine_in?: boolean;
};

export type MenuOptionApi = {
  id: string;
  name: string;
  priceDeltaPaise: number;
  isVeg: boolean | null;
  isDefault: boolean;
  isMostOrdered: boolean;
  photoUrl: string | null;
  isAvailable: boolean;
  maxQty: number;
  sortOrder: number;
  pricesByVariant: Record<string, number>;
};

export type MenuOptionGroupApi = {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  isRequired: boolean;
  sortOrder: number;
  options: MenuOptionApi[];
};

export type MenuVariantApi = {
  id: string;
  name: string;
  basePricePaise: number;
  isDefault: boolean;
  isAvailable: boolean;
  sortOrder: number;
};

export type MenuItem = OrderTypeSupport & {
  id?: string;
  menu_item_id: string;
  menu_item_name: string;
  description?: string;
  price_paise: number;
  photo_url?: string;
  is_veg?: boolean;
  is_pure_veg?: boolean;
  packaging_charge_paise?: number;
  effective_gst_food_percent?: number;
  effective_gst_services_percent?: number;
  effective_delivery_fee_paise?: number;
  effective_free_delivery_above_paise?: number | null;
  effective_platform_fee_paise?: number;
  effective_platform_min_paise?: number | null;
  restaurant_is_active?: boolean;
  restaurant_legal_name?: string | null;
  restaurant_gst_number?: string | null;
  restaurant_fssai_license?: string | null;
  restaurant_created_at?: string;
  restaurant_lat?: string | null;
  restaurant_lng?: string | null;
  allergens?: string[];
  cuisine_type?: string;
  rating?: number;
  order_count?: number;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_address: string;
  distance_km?: number;
  variants?: MenuVariantApi[];
  optionGroups?: MenuOptionGroupApi[];
};

export type TrendingRestaurant = OrderTypeSupport & {
  id: string;
  name: string;
  address: string;
  cuisine_type?: string;
  rating?: number;
  starting_price_paise?: number;
  photo_url?: string;
  distance_km?: number;
  predicted_eta_minutes: number;
  is_pure_veg?: boolean;
};

export type Offer = {
  id: string;
  code: string;
  title: string;
  discount_type: string;
  discount_value: number;
  min_order_paise: number;
};

export type OrderCreated = {
  id: string;
  status: string;
  totalPaise: number;
  subtotalPaise?: number;
  taxPaise?: number;
  deliveryFeePaise?: number;
  discountPaise?: number;
  walletAppliedPaise?: number;
  amountPayablePaise?: number;
  estimatedDeliveryAt?: string;
};

export type OrderSummary = {
  id: string;
  status: string;
  order_type?: 'delivery' | 'pickup' | 'dine_in' | 'quick_dine_in';
  total_paise: number;
  restaurant_id?: string;
  restaurant_name?: string;
  estimated_delivery_at?: string;
  auto_cancel_at?: string;
  scheduled_at?: string;
  created_at?: string;
};

export type OrderDetail = OrderSummary & {
  order_type?: 'delivery' | 'pickup' | 'dine_in' | 'quick_dine_in';
  table_number?: string | null;
  delivery_address?: string;
  delivery_lat?: number;
  delivery_lng?: number;
  party_size?: number;
  on_the_way_at?: string;
  on_the_way_expires_at?: string;
  table_confirmed_at?: string;
  deposit_paid_at?: string;
  dine_in_arrived_at?: string;
  scheduled_at?: string;
  no_show_expires_at?: string;
  bill_sent_at?: string;
  bill_extra_paise?: number;
  bill_extra_note?: string | null;
  orders_ahead?: number;
  driver_phone?: string;
  driver_name?: string;
  subtotal_paise?: number;
  tax_paise?: number;
  /** GST split: 5% on items+packaging / 18% on platform+delivery fees. */
  gst_food_paise?: number;
  gst_services_paise?: number;
  delivery_fee_paise?: number;
  platform_fee_paise?: number;
  discount_paise?: number;
  coupon_code?: string;
  items: Array<{ name: string; quantity: number; price_paise: number }>;
  history: Array<{ status: string; note: string; created_at: string }>;
};

// Cart-ready snapshot returned by GET /orders/:id/reorder-items.
export type ReorderItems = {
  restaurantId: string;
  restaurantName: string;
  supports: { delivery: boolean; pickup: boolean; dine_in: boolean; quick_dine_in: boolean };
  packagingPaise: number;
  charges: {
    gstFoodPercent: number;
    gstServicesPercent: number;
    deliveryFeePaise: number;
    freeDeliveryAbovePaise: number | null;
    platformFeePaise: number;
    platformMinPaise: number | null;
  };
  items: Array<{
    menuItemId: string | null;
    name: string;
    quantity: number;
    pricePaise: number;
    isVeg?: boolean;
    photoUrl?: string;
    modifiers: Array<{ name: string; pricePaise: number }>;
  }>;
};

export type PaymentStart = {
  provider: string;
  status?: string;
  redirectUrl?: string;
  paymentUrl?: string;
  deepLinkUrl?: string;
  intentUrl?: string;
  transactionId?: string;
  note?: string;
  /** True when no live gateway credentials are configured — resolve via simulatePayment(). */
  simulated?: boolean;
};

export type PaymentStatus = {
  orderId: string;
  state: string;
  payment?: { id: string; provider: string; amount_paise: number; status: string };
  refunds?: Array<{ id: string; amount_paise: number; status: string }>;
};

export type EtaResult = {
  predictedEtaMinutes: number;
  predictedDeliveryAt: string;
  currentEstimatedDeliveryAt?: string;
  status?: string;
  route: {
    origin: { lat: number; lng: number };
    pickup: { lat: number; lng: number };
    dropoff: { lat: number; lng: number };
    distanceToPickupKm: number;
    distanceToDropoffKm: number;
  };
};

export type DriverLocation = {
  order_id: string;
  driver_id: string;
  lat: number;
  lng: number;
  heading?: number | null;
  speed?: number | null;
  created_at: string;
};

export type UserProfile = {
  id: string;
  phone?: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  default_address?: string;
  alternate_address?: string;
  dietary_pref?: 'all' | 'veg' | 'non_veg';
  veg_only_restaurants?: boolean;
  veg_days?: number[] | null;
  date_of_birth?: string;
  referral_code?: string;
};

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

export type WalletSummary = {
  wallet: {
    user_id: string;
    balance_paise: number;
    // Column names as returned by GET /wallet/summary (wallet_accounts table).
    total_earnings_paise?: number;
    total_payouts_paise?: number;
    updated_at: string;
  };
  earnings: { earned_paise: string; deliveries: string };
  pendingPayouts: { requested_paise: string; requests: string };
};

export type WalletTransaction = {
  id: string;
  user_id: string;
  type: string;
  amount_paise: number;
  reference_type?: string;
  reference_id?: string;
  status: string;
  note?: string;
  created_at: string;
};

export type PointHistoryItem = {
  id: string;
  points: number;
  reason: string;
  note?: string;
  created_at: string;
};

export type RewardsPoints = {
  points: number;
  tier: 'bronze' | 'silver' | 'gold' | 'platinum';
  nextTierThreshold: number | null;
  pointsToNextTier: number;
  minForTier: number;
  earnEvents: number;
  history: PointHistoryItem[];
  referralCode: string | null;
  birthdayClaimable: boolean;
};

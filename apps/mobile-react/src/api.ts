import { Platform } from "react-native";
import { config } from "./config";
import {
  AdminChargesResponse,
  AdminDashboard,
  AuthSession,
  ChargeConfigRow,
  ChargeType,
  DriverOnboardingApplication,
  DriverOrder,
  DuePayout,
  OrderSummary,
  PaymentProvider,
  PayoutCycle,
  PayoutCycleDetail,
  PayoutRow,
  RestaurantInvoice,
  RestaurantSearchResult,
  Role,
  TrendingRestaurant,
  WalletSummary
} from "./types";

type RequestOptions = {
  token?: string;
  idempotencyKey?: string;
};

export class ApiClient {
  private onRefresh?: () => Promise<string | null>;

  constructor(private readonly baseUrl = config.apiBaseUrl) {}

  setOnRefresh(fn: () => Promise<string | null>) {
    this.onRefresh = fn;
  }

  async refreshSession(refreshToken: string) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(`${this.baseUrl}/api/v1/auth/refresh`, {
        method: "POST",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refreshToken })
      });
      const text = await response.text();
      const body = text ? JSON.parse(text) : null;
      if (!response.ok) throw new Error(body?.error ?? "Refresh failed");
      return body as { token: string; refreshToken: string };
    } finally {
      clearTimeout(timer);
    }
  }

  async requestOtp(phone: string) {
    return this.post<{ sent: boolean; devCode?: string }>("/api/v1/auth/otp/request", { phone });
  }

  async verifyOtp(phone: string, code: string, role: Role) {
    return this.post<AuthSession>("/api/v1/auth/otp/verify", { phone, code, role });
  }

  async googleLogin(idToken: string, role: Role) {
    return this.post<AuthSession>("/api/v1/auth/google", { idToken, role });
  }

  async getProfile(token: string) {
    return this.get<{ id: string; phone: string | null; email: string | null; name: string | null; first_name: string | null; last_name: string | null; avatar_url: string | null }>(
      "/api/v1/auth/profile", { token }
    );
  }

  async updateProfile(token: string, data: { first_name?: string; last_name?: string; default_address?: string; date_of_birth?: string; avatar_url?: string | null }) {
    return this.patch<{ id: string; phone: string | null; email: string | null; name: string | null; avatar_url: string | null }>(
      "/api/v1/auth/profile", data, { token }
    );
  }

  async updateAadhaarDocs(token: string, data: { aadhaarFrontUrl?: string; aadhaarBackUrl?: string }) {
    return this.patch<DriverOnboardingApplication>("/api/v1/driver-onboarding/documents", data, { token });
  }

  async registerDeviceToken(token: string, pushToken: string) {
    return this.post("/api/v1/notifications/device-token", { token: pushToken, platform: Platform.OS }, { token });
  }

  async sendTestNotification(token: string) {
    return this.post("/api/v1/notifications/test", {}, { token });
  }

  async trendingRestaurants(token: string, lat: number, lng: number) {
    return this.get<TrendingRestaurant[]>(`/api/v1/restaurants/trending?lat=${lat}&lng=${lng}`, { token });
  }

  async searchRestaurants(token: string, filters: {
    q?: string;
    cuisine?: string;
    diet?: "all" | "veg" | "non_veg";
    minRating?: number;
    maxPricePaise?: number;
    sort?: "rating_desc" | "distance" | "price_asc" | "price_desc";
    lat?: number;
    lng?: number;
  }) {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== "") {
        params.set(key, String(value));
      }
    });
    return this.get<RestaurantSearchResult[]>(`/api/v1/restaurants/search?${params.toString()}`, { token });
  }

  async googlePlacesDelhiNcr(token: string, minRating = 3) {
    return this.get<{ restaurants: Array<{ name: string; address: string; rating: number; lat: number; lng: number; photoUrl: string | null }> }>(
      `/api/v1/restaurants/google-places/delhi-ncr?minRating=${minRating}`,
      { token }
    );
  }

  async googlePlacesRegion(token: string, minRating = 3) {
    return this.get<{ restaurants: Array<{ name: string; address: string; rating: number; lat: number; lng: number; photoUrl: string | null }> }>(
      `/api/v1/restaurants/google-places/region?minRating=${minRating}`,
      { token }
    );
  }

  async createRestaurantReview(token: string, restaurantId: string, rating: number, comment?: string, orderId?: string) {
    return this.post(`/api/v1/marketplace/restaurants/${restaurantId}/reviews`, { rating, comment, orderId }, { token });
  }

  async createSupportTicket(token: string, category: string, subject: string, message: string, orderId?: string) {
    return this.post("/api/v1/marketplace/support/tickets", { category, subject, message, orderId }, { token });
  }

  async createOrder(token: string, restaurantId: string, lat: number, lng: number, items?: Array<{ name: string; quantity: number; pricePaise: number }>) {
    return this.post<{ id: string; totalPaise: number; status: string; estimatedDeliveryAt: string }>(
      "/api/v1/orders",
      {
        restaurantId,
        deliveryAddress: "Mobile app delivery address",
        deliveryLat: lat,
        deliveryLng: lng,
        items: items && items.length > 0 ? items : (__DEV__ ? [{ name: "Sample Item", quantity: 1, pricePaise: 24900 }] : [])
      },
      { token, idempotencyKey: `mobile-${Date.now()}` }
    );
  }

  async getOrder(token: string, orderId: string) {
    return this.get<OrderSummary>(`/api/v1/orders/${orderId}`, { token });
  }

  async editOrder(token: string, orderId: string, deliveryAddress: string, lat: number, lng: number) {
    return this.patch(`/api/v1/orders/${orderId}`, { deliveryAddress, deliveryLat: lat, deliveryLng: lng }, { token });
  }

  async cancelOrder(token: string, orderId: string, reason: string) {
    return this.post(`/api/v1/orders/${orderId}/cancel`, { reason }, { token });
  }

  async reorder(token: string, orderId: string) {
    return this.post<{ id: string; totalPaise: number; status: string; estimatedDeliveryAt: string }>(`/api/v1/orders/${orderId}/reorder`, {}, { token });
  }

  async createPayment(token: string, provider: PaymentProvider, orderId: string, amountPaise = 24900) {
    return this.post<{ redirectUrl?: string; paymentUrl?: string; provider: PaymentProvider }>(
      "/api/v1/payments/create",
      { provider, orderId, amountPaise },
      { token }
    );
  }

  async requestRefund(token: string, orderId: string, reason: string, amountPaise?: number) {
    return this.post("/api/v1/payments/refunds", { orderId, reason, amountPaise }, { token });
  }

  async orderEta(token: string, orderId: string) {
    return this.get<{
      predictedEtaMinutes: number;
      predictedDeliveryAt: string;
      route: {
        origin: { lat: number; lng: number };
        pickup: { lat: number; lng: number };
        dropoff: { lat: number; lng: number };
        distanceToPickupKm: number;
        distanceToDropoffKm: number;
      };
    }>(`/api/v1/tracking/orders/${orderId}/eta`, { token });
  }

  async orderEtaLoop(token: string, orderId: string) {
    return this.get<Array<{
      id: string;
      predicted_eta_minutes: number;
      distance_to_pickup_km: string | null;
      distance_to_dropoff_km: string | null;
      source: string;
      created_at: string;
    }>>(`/api/v1/tracking/orders/${orderId}/eta-loop`, { token });
  }

  async sendDriverLocation(token: string, orderId: string, lat: number, lng: number) {
    return this.post(`/api/v1/tracking/orders/${orderId}/location`, { lat, lng }, { token });
  }

  async myOrders(token: string) {
    return this.get<DriverOrder[]>("/api/v1/orders", { token });
  }

  async availableDeliveryOrders(token: string) {
    return this.get<DriverOrder[]>("/api/v1/orders/available", { token });
  }

  async acceptDeliveryOrder(token: string, orderId: string) {
    return this.patch(`/api/v1/orders/${orderId}/assign`, {}, { token });
  }

  async updateOrderStatus(token: string, orderId: string, status: string) {
    return this.patch(`/api/v1/orders/${orderId}/status`, { status }, { token });
  }

  async submitDriverOnboarding(token: string, input: {
    fullName: string;
    aadhaarLast4: string;
    aadhaarFrontUrl?: string;
    aadhaarBackUrl?: string;
    selfieUrl?: string;
    bankAccountLast4?: string;
    upiId?: string;
    referredByCode?: string;
  }) {
    return this.post<DriverOnboardingApplication>("/api/v1/driver-onboarding/signup", input, { token });
  }

  async myDriverOnboarding(token: string) {
    return this.get<DriverOnboardingApplication | null>("/api/v1/driver-onboarding/mine", { token });
  }

  async runDriverBackgroundCheck(token: string) {
    return this.post<DriverOnboardingApplication>("/api/v1/driver-onboarding/background-check", { consent: true }, { token });
  }

  async driverOnboardingApplications(token: string) {
    return this.get<DriverOnboardingApplication[]>("/api/v1/driver-onboarding/admin/applications", { token });
  }

  async updateDriverApplicationApproval(token: string, id: string, status: "approved" | "rejected" | "pending", note?: string) {
    return this.patch<DriverOnboardingApplication>(`/api/v1/driver-onboarding/admin/applications/${id}/approval`, { status, note }, { token });
  }

  async driverReferrals(token: string) {
    return this.get<Array<{
      id: string;
      referral_code: string;
      status: string;
      reward_paise: number;
      referrer_phone: string | null;
      referred_phone: string | null;
      created_at: string;
    }>>("/api/v1/driver-onboarding/admin/referrals", { token });
  }

  async onboardRestaurant(token: string, input: {
    name: string;
    address: string;
    contactName: string;
    contactPhone: string;
    cuisineType: string;
    fssaiLicense?: string;
    gstNumber?: string;
    bankAccountLast4?: string;
    bankName?: string;
    ifscCode?: string;
    bankAccountNumber?: string;
  }) {
    return this.post("/api/v1/restaurants/onboarding", input, { token });
  }

  async updateRestaurantProfile(token: string, input: {
    name?: string;
    address?: string;
    contactName?: string;
    contactPhone?: string;
    cuisineType?: string;
    fssaiLicense?: string | null;
    gstNumber?: string | null;
    bankName?: string | null;
    ifscCode?: string | null;
    bankAccountNumber?: string | null;
  }) {
    return this.patch("/api/v1/restaurants/mine/profile", input, { token });
  }

  async myRestaurants(token: string) {
    return this.get<Array<{
      id: string; name: string; address: string | null; contact_phone: string | null;
      contact_name: string | null; cuisine_type: string | null;
      fssai_license: string | null; gst_number: string | null;
      bank_name: string | null; ifsc_code: string | null;
      bank_account_number: string | null; bank_account_last4: string | null;
      approval_status: string; onboarding_status: string; is_active: boolean;
      supports_delivery: boolean; supports_pickup: boolean; supports_dine_in: boolean; supports_quick_dine_in: boolean;
    }>>("/api/v1/restaurants/mine", { token });
  }

  async toggleRestaurantActive(token: string, isActive: boolean) {
    return this.patch<{ isActive: boolean }>("/api/v1/restaurants/mine/active", { isActive }, { token });
  }

  async updateRestaurantOrderTypes(token: string, input: {
    supportsDelivery?: boolean;
    supportsPickup?: boolean;
    supportsDineIn?: boolean;
    supportsQuickDineIn?: boolean;
  }) {
    return this.patch<{
      id: string; supports_delivery: boolean; supports_pickup: boolean;
      supports_dine_in: boolean; supports_quick_dine_in: boolean;
    }>("/api/v1/restaurants/mine/order-types", input, { token });
  }

  // ── Restaurant-owned drivers (Model 1) ──
  async myDrivers(token: string) {
    return this.get<Array<{ id: string; name: string | null; phone: string | null; kyc_status: string; owner_approved: boolean; active: boolean }>>(
      "/api/v1/restaurants/mine/drivers", { token });
  }
  async addDriver(token: string, phone: string, name: string) {
    return this.post<{ id: string; alreadyAdded?: boolean }>("/api/v1/restaurants/mine/drivers", { phone, name }, { token });
  }
  async approveDriver(token: string, driverId: string, approved: boolean) {
    return this.patch<{ ownerApproved: boolean }>(`/api/v1/restaurants/mine/drivers/${driverId}/approve`, { approved }, { token });
  }
  async removeDriver(token: string, driverId: string) {
    return this.del(`/api/v1/restaurants/mine/drivers/${driverId}`, { token });
  }

  async getRestaurantMenu(token: string, restaurantId: string) {
    return this.get<Array<{ id: string; name: string; description: string | null; price_paise: number; is_veg: boolean | null; is_available: boolean; cuisine_type?: string | null; photo_url?: string | null }>>(
      `/api/v1/restaurants/${restaurantId}/menu?all=true`,
      { token }
    );
  }

  async createMenuItem(token: string, restaurantId: string, item: {
    name: string;
    pricePaise: number;
    description?: string;
    photoUrl?: string;
    isVeg?: boolean;
    cuisineType?: string;
    rating?: number;
  }) {
    return this.post(`/api/v1/restaurants/${restaurantId}/menu`, { ...item, isAvailable: true }, { token });
  }

  async updateMenuItem(token: string, itemId: string, data: {
    name?: string;
    description?: string;
    pricePaise?: number;
    isVeg?: boolean;
    cuisineType?: string;
    isAvailable?: boolean;
  }) {
    return this.patch(`/api/v1/restaurants/menu/${itemId}`, data, { token });
  }

  async deleteMenuItem(token: string, itemId: string) {
    return this.del(`/api/v1/restaurants/menu/${itemId}`, { token });
  }

  async importMenuItems(token: string, restaurantId: string, items: Array<{
    name: string;
    pricePaise: number;
    description?: string;
    photoUrl?: string;
    isVeg?: boolean;
    cuisineType?: string;
    rating?: number;
    googlePlaceId?: string;
  }>) {
    return this.post(`/api/v1/restaurants/${restaurantId}/menu/import`, { items }, { token });
  }

  async restaurantOrders(token: string, restaurantId: string) {
    return this.get<Array<{
      id: string; status: string; total_paise: number;
      order_type?: 'delivery' | 'pickup' | 'dine_in' | 'quick_dine_in';
      party_size?: number; scheduled_at?: string; created_at?: string;
      table_number?: string | null;
      customer_name?: string | null; customer_phone?: string | null;
      driver_name?: string | null; driver_phone?: string | null;
    }>>(`/api/v1/restaurants/${restaurantId}/orders`, { token });
  }

  async restaurantOrdersHistory(token: string, restaurantId: string, page = 1) {
    return this.get<{
      items: Array<{
        id: string; status: string; total_paise: number;
        order_type?: 'delivery' | 'pickup' | 'dine_in' | 'quick_dine_in';
        party_size?: number; scheduled_at?: string; created_at?: string;
        table_number?: string | null;
        customer_name?: string | null; customer_phone?: string | null;
      }>;
      total: number; page: number; limit: number; totalPages: number;
    }>(`/api/v1/restaurants/${restaurantId}/orders?history=true&page=${page}&limit=50`, { token });
  }

  async decideRestaurantOrder(token: string, orderId: string, decision: "accepted" | "cancelled") {
    return this.patch(`/api/v1/restaurants/orders/${orderId}/decision`, { decision }, { token, idempotencyKey: `decide-${orderId}-${decision}` });
  }

  async tableConfirm(token: string, orderId: string) {
    return this.post(`/api/v1/orders/${orderId}/table-confirm`, {}, { token, idempotencyKey: `table-confirm-${orderId}` });
  }

  async tableDecline(token: string, orderId: string) {
    return this.post(`/api/v1/orders/${orderId}/table-decline`, {}, { token, idempotencyKey: `table-decline-${orderId}` });
  }

  async sendBill(token: string, orderId: string, extraAmountPaise = 0, extraNote?: string) {
    return this.post<{ status: string; finalBillPaise: number; depositPaise: number; remainingPaise: number; orderId: string }>(
      `/api/v1/orders/${orderId}/send-bill`, { extraAmountPaise, ...(extraNote ? { extraNote } : {}) }, { token, idempotencyKey: `send-bill-${orderId}` }
    );
  }

  async updateOrderPrep(token: string, orderId: string, prepMinutes: number) {
    return this.patch<{ estimatedDeliveryAt: string }>(
      `/api/v1/restaurants/orders/${orderId}/update-prep`, { prepMinutes }, { token }
    );
  }

  async serveAndCharge(token: string, orderId: string) {
    return this.post<{ status: string; orderId: string }>(
      `/api/v1/restaurants/orders/${orderId}/serve`, {}, { token }
    );
  }

  async restaurantEarnings(token: string, restaurantId: string) {
    return this.get<{ orders: string; gross_paise: string; estimated_payout_paise: string }>(`/api/v1/restaurants/${restaurantId}/earnings`, { token });
  }

  async restaurantFinancePayouts(token: string, restaurantId: string) {
    return this.get<{
      commissionRate: number;
      convenienceFeePaise: number;
      currentCycle: PayoutCycle;
      pastCycles: PayoutCycle[];
    }>(`/api/v1/restaurants/${restaurantId}/finance/payouts`, { token });
  }

  async restaurantFinanceInvoices(token: string, restaurantId: string) {
    return this.get<{ invoices: RestaurantInvoice[] }>(`/api/v1/restaurants/${restaurantId}/finance/invoices`, { token });
  }

  // ── Weekly restaurant payouts (admin) ──
  async duePayouts(token: string) {
    return this.get<{ due: DuePayout[] }>("/api/v1/reports/payouts/due", { token });
  }
  async payoutCycleDetail(token: string, restaurantId: string, cycleStart: string) {
    return this.get<PayoutCycleDetail>(`/api/v1/reports/payouts/cycle?restaurantId=${restaurantId}&cycleStart=${cycleStart}`, { token });
  }
  async payoutHistory(token: string, limit = 100) {
    return this.get<{ payouts: PayoutRow[] }>(`/api/v1/reports/payouts?limit=${limit}`, { token });
  }
  async runPayouts(token: string, cycles?: { restaurantId: string; cycleStart: string }[]) {
    return this.post<{ ran: number; paid: number; processing: number; failed: number; skipped: number }>("/api/v1/reports/payouts/run", cycles ? { cycles } : {}, { token });
  }
  async simulatePayout(token: string, id: string, outcome: "success" | "failure") {
    return this.post<PayoutRow>(`/api/v1/reports/payouts/${id}/simulate`, { outcome }, { token });
  }
  async retryPayout(token: string, id: string) {
    return this.post<PayoutRow>(`/api/v1/reports/payouts/${id}/retry`, {}, { token });
  }

  async adminDashboard(token: string) {
    return this.get<AdminDashboard>("/api/v1/admin/dashboard", { token });
  }

  /** GST & finance reports (admin/super_admin). */
  async adminReport<T = unknown>(token: string, name: string, params: Record<string, string | undefined> = {}) {
    const qs = Object.entries(params)
      .filter(([, v]) => v != null && v !== "")
      .map(([k, v]) => `${k}=${encodeURIComponent(v!)}`)
      .join("&");
    return this.get<T>(`/api/v1/reports/${name}${qs ? `?${qs}` : ""}`, { token });
  }

  /** Fetch a report as CSV text (Bearer auth — token never in the URL). */
  async adminReportCsv(token: string, name: string, params: Record<string, string | undefined> = {}) {
    const qs = Object.entries({ ...params, format: "csv" })
      .filter(([, v]) => v != null && v !== "")
      .map(([k, v]) => `${k}=${encodeURIComponent(v!)}`)
      .join("&");
    const r = await fetch(`${this.baseUrl}/api/v1/reports/${name}?${qs}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!r.ok) throw new Error(`CSV export failed (${r.status})`);
    return r.text();
  }

  /** Charges maintenance (per-restaurant, date-effective). */
  async adminCharges(token: string, restaurantId: string) {
    return this.get<AdminChargesResponse>(`/api/v1/admin/charges/${restaurantId}`, { token });
  }

  async adminAddChargeConfig(token: string, input: {
    restaurantId: string; chargeType: ChargeType; value: number;
    thresholdPaise?: number | null; effectiveFrom: string; effectiveTo?: string | null;
  }) {
    return this.post<ChargeConfigRow>("/api/v1/admin/charges", input, { token });
  }

  async adminDeleteChargeConfig(token: string, id: string) {
    return this.del<{ deleted: boolean }>(`/api/v1/admin/charges/${id}`, { token });
  }

  async adminRestaurants(token: string, opts: { page?: number; limit?: number; search?: string } = {}) {
    type R = {
      id: string; name: string; address: string; approval_status: string;
      rejection_reason: string | null; is_active: boolean;
      supports_delivery?: boolean; supports_pickup?: boolean;
      supports_dine_in?: boolean; supports_quick_dine_in?: boolean;
    };
    const p = new URLSearchParams();
    if (opts.page)   p.set("page",   String(opts.page));
    if (opts.limit)  p.set("limit",  String(opts.limit));
    if (opts.search) p.set("search", opts.search);
    const qs = p.toString();
    return this.get<{ items: R[]; total: number; page: number; limit: number; totalPages: number }>(
      `/api/v1/admin/restaurants${qs ? `?${qs}` : ""}`, { token }
    );
  }

  async updateRestaurantApproval(token: string, id: string, status: "approved" | "rejected" | "pending", rejectionReason?: string) {
    return this.patch(`/api/v1/admin/restaurants/${id}/approval`, { status, rejectionReason }, { token });
  }

  async offboardRestaurant(token: string, id: string) {
    return this.patch(`/api/v1/admin/restaurants/${id}/offboard`, {}, { token });
  }

  async adminAllOrders(token: string, opts: { page?: number; limit?: number; search?: string; status?: string; orderType?: string } = {}) {
    type O = { id: string; status: string; order_type: string; total_paise: number; restaurant_name: string; created_at?: string };
    const p = new URLSearchParams();
    if (opts.page)                              p.set("page",      String(opts.page));
    if (opts.limit)                             p.set("limit",     String(opts.limit));
    if (opts.search)                            p.set("search",    opts.search);
    if (opts.status    && opts.status    !== "all") p.set("status",    opts.status);
    if (opts.orderType && opts.orderType !== "all") p.set("orderType", opts.orderType);
    const qs = p.toString();
    return this.get<{ items: O[]; total: number; page: number; limit: number; totalPages: number }>(
      `/api/v1/admin/orders${qs ? `?${qs}` : ""}`, { token }
    );
  }

  async adminUsers(token: string, opts: { page?: number; limit?: number; search?: string } = {}) {
    type U = { id: string; phone: string | null; email: string | null; name: string | null; role: string; is_banned: boolean };
    const p = new URLSearchParams();
    if (opts.page)   p.set("page",   String(opts.page));
    if (opts.limit)  p.set("limit",  String(opts.limit));
    if (opts.search) p.set("search", opts.search);
    const qs = p.toString();
    return this.get<{ items: U[]; total: number; page: number; limit: number; totalPages: number }>(
      `/api/v1/admin/users${qs ? `?${qs}` : ""}`, { token }
    );
  }

  async changeUserRole(token: string, userId: string, role: string) {
    return this.patch<{ id: string; phone: string | null; email: string | null; name: string | null; role: string; is_banned: boolean }>(
      `/api/v1/admin/users/${userId}/role`,
      { role },
      { token }
    );
  }

  async banUser(token: string, userId: string, banned: boolean) {
    return this.patch<{ id: string; phone: string | null; email: string | null; name: string | null; role: string; is_banned: boolean }>(
      `/api/v1/admin/users/${userId}/ban`,
      { banned },
      { token }
    );
  }

  async adminUserOrders(token: string, userId: string) {
    type O = { id: string; status: string; total_paise: number; restaurant_name: string; created_at: string };
    const result = await this.get<{ items: O[] } | O[]>(
      `/api/v1/admin/orders?userId=${encodeURIComponent(userId)}&limit=100`,
      { token }
    );
    return Array.isArray(result) ? result : (result as { items: O[] }).items;
  }

  async paymentReports(token: string) {
    return this.get<Array<{ provider: string; status: string; transactions: number; amount_paise: number }>>("/api/v1/admin/payment-reports", { token });
  }

  async platformAnalytics(token: string) {
    return this.get<{ dailyOrders: unknown[]; topRestaurants: unknown[]; driverStats: unknown[] }>("/api/v1/admin/analytics", { token });
  }

  async supportTickets(token: string) {
    return this.get<Array<{ id: string; category: string; subject: string; status: string; created_at: string }>>("/api/v1/marketplace/support/tickets", { token });
  }

  async deliveryAdminOrders(token: string) {
    return this.get<Array<{ id: string; status: string; restaurant_name: string; last_driver_lat: string | null; last_driver_lng: string | null }>>(
      "/api/v1/delivery-admin/orders",
      { token }
    );
  }

  async deliveryDrivers(token: string) {
    return this.get<Array<{ id: string; phone: string | null; name: string | null }>>("/api/v1/delivery-admin/drivers", { token });
  }

  async assignDriver(token: string, orderId: string, driverId: string) {
    return this.patch(`/api/v1/delivery-admin/orders/${orderId}/assign-driver`, { driverId }, { token });
  }

  async driverLoadBalancing(token: string) {
    return this.get<Array<{ id: string; phone: string | null; active_orders: number; capacity_score: number }>>("/api/v1/operations/driver-load", { token });
  }

  async assignBestDriver(token: string, orderId: string) {
    return this.post(`/api/v1/operations/orders/${orderId}/assign-best-driver`, {}, { token });
  }

  async runDemandPredictionJob(token: string) {
    return this.post<{ predictions: unknown[] }>("/api/v1/operations/analytics/jobs/demand-prediction", {}, { token });
  }

  async analyticsJobs(token: string) {
    return this.get<Array<{ id: string; job_type: string; status: string; summary: unknown; created_at: string }>>(
      "/api/v1/operations/analytics/jobs",
      { token }
    );
  }

  async demandPredictions(token: string) {
    return this.get<Array<{
      id: string;
      zone_key: string;
      cuisine_type: string | null;
      hour_start: string;
      predicted_orders: number;
      confidence: string;
    }>>("/api/v1/operations/demand-predictions", { token });
  }

  async marketplaceZones(token: string) {
    return this.get<Array<{ id: string; name: string; city: string; sla_minutes: number; surge_multiplier: string }>>("/api/v1/marketplace/zones", { token });
  }

  async createZone(token: string, name: string, city: string, centerLat: number, centerLng: number, radiusKm: number, slaMinutes: number) {
    return this.post("/api/v1/marketplace/zones", { name, city, centerLat, centerLng, radiusKm, slaMinutes }, { token });
  }

  async marketplaceOffers(token: string) {
    return this.get<Array<{ id: string; code: string; title: string; discount_type: string; discount_value: number }>>("/api/v1/marketplace/offers", { token });
  }

  async createOffer(token: string, code: string, title: string, discountType: "flat" | "percent", discountValue: number, minOrderPaise: number) {
    return this.post("/api/v1/marketplace/offers", { code, title, discountType, discountValue, minOrderPaise }, { token });
  }

  async campaigns(token: string) {
    return this.get<Array<{ id: string; name: string; channel: string; budget_paise: number; status: string; ai_creative: string | null }>>(
      "/api/v1/marketplace/campaigns",
      { token }
    );
  }

  async createCampaign(token: string, name: string, channel: "push" | "email" | "whatsapp" | "ads", budgetPaise: number, aiCreative?: string) {
    return this.post("/api/v1/marketplace/campaigns", { name, channel, budgetPaise, aiCreative }, { token });
  }

  async driverIncentives(token: string) {
    return this.get<Array<{ id: string; title: string; target_deliveries: number; reward_paise: number; status: string }>>(
      "/api/v1/marketplace/driver-incentives",
      { token }
    );
  }

  async createDriverIncentive(token: string, title: string, targetDeliveries: number, rewardPaise: number, driverId?: string) {
    return this.post("/api/v1/marketplace/driver-incentives", { title, targetDeliveries, rewardPaise, driverId }, { token });
  }

  async walletSummary(token: string) {
    return this.get<WalletSummary>("/api/v1/wallet/summary", { token });
  }

  async walletTransactions(token: string) {
    return this.get<Array<{ id: string; type: string; amount_paise: number; status: string; created_at: string }>>("/api/v1/wallet/transactions", { token });
  }

  async driverEarnings(token: string) {
    return this.get<Array<{ id: string; order_id: string; amount_paise: number; status: string; created_at: string }>>("/api/v1/wallet/earnings", { token });
  }

  async requestPayout(token: string, amountPaise: number, method: "upi" | "bank", upiId?: string, bankAccountLast4?: string) {
    return this.post("/api/v1/wallet/payouts/request", { amountPaise, method, upiId, bankAccountLast4 }, { token });
  }

  async adminPayouts(token: string) {
    return this.get<Array<{ id: string; amount_paise: number; method: string; status: string; phone: string | null; role: string; created_at: string }>>(
      "/api/v1/wallet/payouts",
      { token }
    );
  }

  async updatePayoutApproval(token: string, id: string, status: "approved" | "paid" | "rejected", note?: string) {
    return this.patch(`/api/v1/wallet/payouts/${id}/approval`, { status, note }, { token });
  }

  async createAzureBlobAsset(token: string, fileName: string, contentType: string, sizeBytes: number, data?: string) {
    return this.post("/api/v1/integrations/azure/blob/assets", { fileName, contentType, sizeBytes, data }, { token });
  }

  async verifyAzureOcr(token: string, imageUrl: string) {
    return this.post("/api/v1/integrations/azure/ocr/verify", { imageUrl }, { token });
  }

  async verifyAzureFace(token: string, selfieUrl: string, documentUrl: string) {
    return this.post("/api/v1/integrations/azure/face/verify", { selfieUrl, documentUrl }, { token });
  }

  async auditLogs(token: string) {
    return this.get<Array<{ id: string; method: string; path: string; status_code: number; created_at: string }>>("/api/v1/integrations/audit-logs", { token });
  }

  async verificationChecks(token: string) {
    return this.get<Array<{ id: string; provider: string; check_type: string; status: string; created_at: string }>>("/api/v1/integrations/verification-checks", { token });
  }

  private async get<T>(path: string, options?: RequestOptions) {
    return this.request<T>(path, { method: "GET" }, options);
  }

  private async post<T>(path: string, body: unknown, options?: RequestOptions) {
    return this.request<T>(path, { method: "POST", body: JSON.stringify(body) }, options);
  }

  private async patch<T>(path: string, body: unknown, options?: RequestOptions) {
    return this.request<T>(path, { method: "PATCH", body: JSON.stringify(body) }, options);
  }

  private async del<T>(path: string, options?: RequestOptions) {
    return this.request<T>(path, { method: "DELETE" }, options);
  }

  private async request<T>(path: string, init: RequestInit, options?: RequestOptions, isRetry = false): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          ...(options?.token ? { authorization: `Bearer ${options.token}` } : {}),
          ...(options?.idempotencyKey ? { "idempotency-key": options.idempotencyKey } : {})
        }
      });

      if (response.status === 401 && !isRetry && this.onRefresh) {
        const newToken = await this.onRefresh();
        if (newToken) {
          return this.request<T>(path, init, { ...options, token: newToken }, true);
        }
      }

      const text = await response.text();
      let body = null;
      try {
        body = text ? JSON.parse(text) : null;
      } catch (e) {
        console.error('JSON parse error:', e, 'Response:', text.substring(0, 200));
        throw new Error(`Invalid response from server: ${text.substring(0, 100)}`);
      }
      if (!response.ok) {
        throw new Error(body?.error ?? `Request failed: ${response.status}`);
      }
      return body as T;
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(`Request timed out: ${path}`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }
}

export const api = new ApiClient();

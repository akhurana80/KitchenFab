import { config } from './config';
import type {
  AdminChargesResponse, AdminDashboard, ChargeConfigRow, ChargeType,
  DriverOnboardingApplication, DriverOrder, DuePayout, PayoutCycleDetail, PayoutRow,
  OrderSummary, PaymentProvider, PayoutCycle, Restaurant, RestaurantInvoice, RestaurantOrder,
  MenuItem, Role, WalletSummary,
} from './types';

type RequestOptions = { token?: string; idempotencyKey?: string };

export class ApiClient {
  private onRefresh?: () => Promise<string | null>;

  constructor(private readonly baseUrl = config.apiBaseUrl) {}

  setOnRefresh(fn: () => Promise<string | null>) { this.onRefresh = fn; }

  async refreshSession(refreshToken: string) {
    const r = await fetch(`${this.baseUrl}/api/v1/auth/refresh`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    const body = await r.json();
    if (!r.ok) throw new Error(body?.error ?? 'Refresh failed');
    return body as { token: string; refreshToken: string };
  }

  requestOtp(phone: string) {
    return this.post<{ sent: boolean; devCode?: string }>('/api/v1/auth/otp/request', { phone });
  }
  verifyOtp(phone: string, code: string, role: Role) {
    return this.post<{ token: string; refreshToken?: string; user: { role?: string } }>('/api/v1/auth/otp/verify', { phone, code, role });
  }
  getProfile(token: string) {
    return this.get<{ id: string; phone: string | null; email: string | null; name: string | null; first_name: string | null; last_name: string | null; avatar_url: string | null }>('/api/v1/auth/profile', { token });
  }
  updateProfile(token: string, data: { first_name?: string; last_name?: string; default_address?: string; avatar_url?: string | null }) {
    return this.patch<{ id: string; name: string | null; avatar_url: string | null }>('/api/v1/auth/profile', data, { token });
  }

  // Restaurant
  myRestaurants(token: string) {
    return this.get<Restaurant[]>('/api/v1/restaurants/mine', { token });
  }
  // ── Restaurant-owned drivers (Model 1) ──
  myDrivers(token: string) {
    return this.get<Array<{ id: string; name: string | null; phone: string | null; kyc_status: string; owner_approved: boolean; active: boolean }>>('/api/v1/restaurants/mine/drivers', { token });
  }
  addDriver(token: string, phone: string, name: string) {
    return this.post<{ id: string; alreadyAdded?: boolean }>('/api/v1/restaurants/mine/drivers', { phone, name }, { token });
  }
  approveDriver(token: string, driverId: string, approved: boolean) {
    return this.patch<{ ownerApproved: boolean }>(`/api/v1/restaurants/mine/drivers/${driverId}/approve`, { approved }, { token });
  }
  removeDriver(token: string, driverId: string) {
    return this.del<{ removed: boolean }>(`/api/v1/restaurants/mine/drivers/${driverId}`, { token });
  }
  toggleRestaurantActive(token: string, isActive: boolean) {
    return this.patch<{ isActive: boolean }>('/api/v1/restaurants/mine/active', { isActive }, { token });
  }
  onboardRestaurant(token: string, input: { name: string; address: string; contactName: string; contactPhone: string; cuisineType: string; fssaiLicense?: string; gstNumber?: string; bankAccountLast4?: string; bankName?: string; ifscCode?: string; bankAccountNumber?: string }) {
    return this.post('/api/v1/restaurants/onboarding', input, { token });
  }
  updateRestaurantProfile(token: string, input: {
    name?: string; address?: string; contactName?: string; contactPhone?: string; cuisineType?: string;
    fssaiLicense?: string | null; gstNumber?: string | null;
    bankName?: string | null; ifscCode?: string | null; bankAccountNumber?: string | null;
  }) {
    return this.patch<Restaurant>('/api/v1/restaurants/mine/profile', input, { token });
  }
  restaurantOrders(token: string, restaurantId: string) {
    return this.get<RestaurantOrder[]>(`/api/v1/restaurants/${restaurantId}/orders`, { token });
  }
  restaurantOrdersHistory(token: string, restaurantId: string, page = 1) {
    return this.get<{ items: RestaurantOrder[]; total: number; page: number; totalPages: number }>(`/api/v1/restaurants/${restaurantId}/orders?history=true&page=${page}&limit=50`, { token });
  }
  decideOrder(token: string, orderId: string, decision: 'accepted' | 'cancelled') {
    return this.patch(`/api/v1/restaurants/orders/${orderId}/decision`, { decision }, { token, idempotencyKey: `decide-${orderId}-${decision}` });
  }
  tableConfirm(token: string, orderId: string) {
    return this.post(`/api/v1/orders/${orderId}/table-confirm`, {}, { token, idempotencyKey: `table-confirm-${orderId}` });
  }
  tableDecline(token: string, orderId: string) {
    return this.post(`/api/v1/orders/${orderId}/table-decline`, {}, { token, idempotencyKey: `table-decline-${orderId}` });
  }
  sendBill(token: string, orderId: string, extraAmountPaise = 0, extraNote?: string) {
    return this.post<{ status: string; finalBillPaise: number }>(`/api/v1/orders/${orderId}/send-bill`, { extraAmountPaise, ...(extraNote ? { extraNote } : {}) }, { token, idempotencyKey: `send-bill-${orderId}` });
  }
  updateOrderPrep(token: string, orderId: string, prepMinutes: number) {
    return this.patch(`/api/v1/restaurants/orders/${orderId}/update-prep`, { prepMinutes }, { token });
  }
  serveAndCharge(token: string, orderId: string) {
    return this.post<{ status: string }>(`/api/v1/restaurants/orders/${orderId}/serve`, {}, { token });
  }
  restaurantEarnings(token: string, restaurantId: string) {
    return this.get<{ orders: string; gross_paise: string; estimated_payout_paise: string }>(`/api/v1/restaurants/${restaurantId}/earnings`, { token });
  }
  restaurantFinancePayouts(token: string, restaurantId: string) {
    return this.get<{
      commissionRate: number;
      convenienceFeePaise: number;
      currentCycle: PayoutCycle;
      pastCycles: PayoutCycle[];
    }>(`/api/v1/restaurants/${restaurantId}/finance/payouts`, { token });
  }
  restaurantFinanceInvoices(token: string, restaurantId: string) {
    return this.get<{ invoices: RestaurantInvoice[] }>(`/api/v1/restaurants/${restaurantId}/finance/invoices`, { token });
  }
  /** Direct-download URLs (opened in a new tab; auth rides as ?token=). */
  financeReportUrl(token: string, restaurantId: string, cycleStart: string) {
    return `${this.baseUrl}/api/v1/restaurants/${restaurantId}/finance/payouts/report?start=${cycleStart}&token=${encodeURIComponent(token)}`;
  }
  financeInvoiceUrl(token: string, restaurantId: string, period: string) {
    return `${this.baseUrl}/api/v1/restaurants/${restaurantId}/finance/invoices/${period}/download?token=${encodeURIComponent(token)}`;
  }
  getOrder(token: string, orderId: string) {
    return this.get<OrderSummary>(`/api/v1/orders/${orderId}`, { token });
  }

  // Menu
  getRestaurantMenu(token: string, restaurantId: string) {
    return this.get<MenuItem[]>(`/api/v1/restaurants/${restaurantId}/menu?all=true`, { token });
  }
  createMenuItem(token: string, restaurantId: string, item: { name: string; pricePaise: number; description?: string; photoUrl?: string; isVeg?: boolean; cuisineType?: string }) {
    return this.post(`/api/v1/restaurants/${restaurantId}/menu`, { ...item, isAvailable: true }, { token });
  }
  updateMenuItem(token: string, itemId: string, data: { name?: string; description?: string; pricePaise?: number; isVeg?: boolean; cuisineType?: string; isAvailable?: boolean; photoUrl?: string }) {
    return this.patch(`/api/v1/restaurants/menu/${itemId}`, data, { token });
  }
  deleteMenuItem(token: string, itemId: string) {
    return this.del(`/api/v1/restaurants/menu/${itemId}`, { token });
  }
  importMenuItems(token: string, restaurantId: string, items: Array<{ name: string; pricePaise: number; description?: string; photoUrl?: string; isVeg?: boolean; cuisineType?: string }>) {
    return this.post(`/api/v1/restaurants/${restaurantId}/menu/import`, { items }, { token });
  }

  // ── Menu customization (variants, option groups, options, size prices) ──
  addVariant(token: string, itemId: string, body: { name: string; basePricePaise: number; isDefault?: boolean; sortOrder?: number }) {
    return this.post(`/api/v1/restaurants/menu/${itemId}/variants`, body, { token });
  }
  deleteVariant(token: string, variantId: string) {
    return this.del(`/api/v1/restaurants/menu/variants/${variantId}`, { token });
  }
  addOptionGroup(token: string, itemId: string, body: { name: string; minSelect?: number; maxSelect?: number; isRequired?: boolean; sortOrder?: number }) {
    return this.post(`/api/v1/restaurants/menu/${itemId}/option-groups`, body, { token });
  }
  deleteOptionGroup(token: string, groupId: string) {
    return this.del(`/api/v1/restaurants/menu/option-groups/${groupId}`, { token });
  }
  addOption(token: string, groupId: string, body: { name: string; priceDeltaPaise?: number; isVeg?: boolean | null; isMostOrdered?: boolean; maxQty?: number; sortOrder?: number }) {
    return this.post(`/api/v1/restaurants/menu/option-groups/${groupId}/options`, body, { token });
  }
  deleteOption(token: string, optionId: string) {
    return this.del(`/api/v1/restaurants/menu/options/${optionId}`, { token });
  }
  setOptionPrices(token: string, optionId: string, prices: Array<{ variantId: string; priceDeltaPaise: number }>) {
    return this.put(`/api/v1/restaurants/menu/options/${optionId}/prices`, { prices }, { token });
  }
  setItemAttributes(token: string, itemId: string, attrs: { dietary?: string[]; sizeLabel?: string | null; crust?: string | null; style?: string | null; toppings?: string[] }) {
    return this.patch(`/api/v1/restaurants/menu/${itemId}/attributes`, attrs, { token });
  }

  // Driver
  myOrders(token: string) { return this.get<DriverOrder[]>('/api/v1/orders', { token }); }
  availableDeliveryOrders(token: string) { return this.get<DriverOrder[]>('/api/v1/orders/available', { token }); }
  acceptDeliveryOrder(token: string, orderId: string) { return this.patch(`/api/v1/orders/${orderId}/assign`, {}, { token }); }
  updateOrderStatus(token: string, orderId: string, status: string) { return this.patch(`/api/v1/orders/${orderId}/status`, { status }, { token }); }
  sendDriverLocation(token: string, orderId: string, lat: number, lng: number) { return this.post(`/api/v1/tracking/orders/${orderId}/location`, { lat, lng }, { token }); }
  driverLocation(token: string, orderId: string) { return this.get<{ lat: number; lng: number; heading?: number | null; speed?: number | null; created_at: string } | null>(`/api/v1/tracking/orders/${orderId}/location`, { token }); }
  walletSummary(token: string) { return this.get<WalletSummary>('/api/v1/wallet/summary', { token }); }
  walletTransactions(token: string) { return this.get<Array<{ id: string; type: string; amount_paise: number; status: string; created_at: string }>>('/api/v1/wallet/transactions', { token }); }
  driverEarnings(token: string) { return this.get<Array<{ id: string; order_id: string; amount_paise: number; status: string; created_at: string }>>('/api/v1/wallet/earnings', { token }); }
  requestPayout(token: string, amountPaise: number, method: 'upi' | 'bank', upiId?: string, bankAccountLast4?: string) {
    return this.post('/api/v1/wallet/payouts/request', { amountPaise, method, upiId, bankAccountLast4 }, { token });
  }
  driverIncentives(token: string) {
    return this.get<Array<{ id: string; title: string; target_deliveries: number; reward_paise: number; status: string }>>('/api/v1/marketplace/driver-incentives', { token });
  }
  submitDriverOnboarding(token: string, input: { fullName: string; aadhaarLast4: string; aadhaarFrontUrl?: string; aadhaarBackUrl?: string; selfieUrl?: string; bankAccountLast4?: string; upiId?: string; referredByCode?: string }) {
    return this.post<DriverOnboardingApplication>('/api/v1/driver-onboarding/signup', input, { token });
  }
  myDriverOnboarding(token: string) { return this.get<DriverOnboardingApplication | null>('/api/v1/driver-onboarding/mine', { token }); }
  runDriverBackgroundCheck(token: string) { return this.post<DriverOnboardingApplication>('/api/v1/driver-onboarding/background-check', { consent: true }, { token }); }
  updateAadhaarDocs(token: string, data: { aadhaarFrontUrl?: string; aadhaarBackUrl?: string }) {
    return this.patch<DriverOnboardingApplication>('/api/v1/driver-onboarding/documents', data, { token });
  }
  createAzureBlobAsset(token: string, fileName: string, contentType: string, sizeBytes: number, data?: string) {
    return this.post<{ url: string }>('/api/v1/integrations/azure/blob/assets', { fileName, contentType, sizeBytes, data }, { token });
  }
  verifyAzureOcr(token: string, imageUrl: string) { return this.post('/api/v1/integrations/azure/ocr/verify', { imageUrl }, { token }); }
  verifyAzureFace(token: string, selfieUrl: string, documentUrl: string) { return this.post('/api/v1/integrations/azure/face/verify', { selfieUrl, documentUrl }, { token }); }

  // Admin
  adminDashboard(token: string) { return this.get<AdminDashboard>('/api/v1/admin/dashboard', { token }); }
  adminRestaurants(token: string, opts: { page?: number; limit?: number; search?: string } = {}) {
    const p = new URLSearchParams();
    if (opts.page)   p.set('page',   String(opts.page));
    if (opts.limit)  p.set('limit',  String(opts.limit));
    if (opts.search) p.set('search', opts.search);
    const qs = p.toString();
    return this.get<{ items: Array<{ id: string; name: string; address: string; approval_status: string; rejection_reason: string | null; is_active: boolean; cuisine_type?: string | null; owner_phone?: string | null; owner_email?: string | null; supports_delivery?: boolean; supports_pickup?: boolean; supports_dine_in?: boolean; supports_quick_dine_in?: boolean }>; total: number; page: number; totalPages: number }>(`/api/v1/admin/restaurants${qs ? `?${qs}` : ''}`, { token });
  }
  updateRestaurantApproval(token: string, id: string, status: 'approved' | 'rejected' | 'pending', rejectionReason?: string) {
    return this.patch(`/api/v1/admin/restaurants/${id}/approval`, { status, rejectionReason }, { token });
  }
  /** Admin toggles order types on any restaurant (mirrors the mobile Manage panel). */
  adminUpdateRestaurantOrderTypes(token: string, id: string, input: {
    supportsDelivery?: boolean; supportsPickup?: boolean; supportsDineIn?: boolean; supportsQuickDineIn?: boolean;
  }) {
    return this.patch<{ id: string; supports_delivery: boolean; supports_pickup: boolean; supports_dine_in: boolean; supports_quick_dine_in: boolean }>(`/api/v1/admin/restaurants/${id}/order-types`, input, { token });
  }
  adminCharges(token: string, restaurantId: string) {
    return this.get<AdminChargesResponse>(`/api/v1/admin/charges/${restaurantId}`, { token });
  }
  adminAddChargeConfig(token: string, input: {
    restaurantId: string; chargeType: ChargeType; value: number;
    thresholdPaise?: number | null; effectiveFrom: string; effectiveTo?: string | null;
  }) {
    return this.post<ChargeConfigRow>('/api/v1/admin/charges', input, { token });
  }
  adminDeleteChargeConfig(token: string, id: string) {
    return this.del<{ deleted: boolean }>(`/api/v1/admin/charges/${id}`, { token });
  }
  offboardRestaurant(token: string, id: string) { return this.patch(`/api/v1/admin/restaurants/${id}/offboard`, {}, { token }); }
  adminAllOrders(token: string, opts: { page?: number; limit?: number; search?: string; status?: string; orderType?: string } = {}) {
    const p = new URLSearchParams();
    if (opts.page)      p.set('page',      String(opts.page));
    if (opts.limit)     p.set('limit',     String(opts.limit));
    if (opts.search)    p.set('search',    opts.search);
    if (opts.status    && opts.status    !== 'all') p.set('status',    opts.status);
    if (opts.orderType && opts.orderType !== 'all') p.set('orderType', opts.orderType);
    const qs = p.toString();
    return this.get<{ items: Array<{ id: string; status: string; order_type: string; total_paise: number; restaurant_name: string; created_at?: string; customer_name?: string | null; customer_phone?: string | null }>; total: number; page: number; totalPages: number }>(`/api/v1/admin/orders${qs ? `?${qs}` : ''}`, { token });
  }
  adminUsers(token: string, opts: { page?: number; limit?: number; search?: string } = {}) {
    const p = new URLSearchParams();
    if (opts.page)   p.set('page',   String(opts.page));
    if (opts.limit)  p.set('limit',  String(opts.limit));
    if (opts.search) p.set('search', opts.search);
    const qs = p.toString();
    return this.get<{ items: Array<{ id: string; phone: string | null; email: string | null; name: string | null; role: string; is_banned: boolean }>; total: number; page: number; totalPages: number }>(`/api/v1/admin/users${qs ? `?${qs}` : ''}`, { token });
  }
  changeUserRole(token: string, userId: string, role: string) { return this.patch(`/api/v1/admin/users/${userId}/role`, { role }, { token }); }
  banUser(token: string, userId: string, banned: boolean) { return this.patch(`/api/v1/admin/users/${userId}/ban`, { banned }, { token }); }
  adminUserOrders(token: string, userId: string) {
    return this.get<{ items: Array<{ id: string; status: string; total_paise: number; restaurant_name: string; created_at: string }> }>(`/api/v1/admin/orders?userId=${encodeURIComponent(userId)}&limit=100`, { token });
  }
  adminPayouts(token: string) {
    return this.get<Array<{ id: string; amount_paise: number; method: string; status: string; phone: string | null; role: string; created_at: string }>>('/api/v1/wallet/payouts', { token });
  }
  updatePayoutApproval(token: string, id: string, status: 'approved' | 'paid' | 'rejected', note?: string) {
    return this.patch(`/api/v1/wallet/payouts/${id}/approval`, { status, note }, { token });
  }
  paymentReports(token: string) {
    return this.get<Array<{ provider: string; status: string; transactions: number; amount_paise: number }>>('/api/v1/admin/payment-reports', { token });
  }

  // ── Admin GST & finance reports ──
  report<T = unknown>(token: string, name: string, params: Record<string, string | undefined> = {}) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
    const suffix = qs.toString() ? `?${qs}` : '';
    return this.get<T>(`/api/v1/reports/${name}${suffix}`, { token });
  }
  /** Download a report as CSV via Bearer auth (token never in the URL). */
  async downloadReportCsv(token: string, name: string, params: Record<string, string | undefined>, filename: string) {
    const qs = new URLSearchParams({ format: 'csv' });
    for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
    const r = await fetch(`${this.baseUrl}/api/v1/reports/${name}?${qs}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    if (!r.ok) throw new Error(`Download failed (${r.status})`);
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${filename}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  }
  recordCashDeposit(token: string, driverId: string, amountPaise: number, note?: string) {
    return this.post('/api/v1/reports/cash-deposits', { driverId, amountPaise, note }, { token });
  }
  // ── Weekly restaurant payouts (OG bank → restaurant bank) ──
  duePayouts(token: string) {
    return this.get<{ due: DuePayout[] }>('/api/v1/reports/payouts/due', { token });
  }
  payoutCycleDetail(token: string, restaurantId: string, cycleStart: string) {
    return this.get<PayoutCycleDetail>(`/api/v1/reports/payouts/cycle?restaurantId=${restaurantId}&cycleStart=${cycleStart}`, { token });
  }
  payoutHistory(token: string, limit = 100) {
    return this.get<{ payouts: PayoutRow[] }>(`/api/v1/reports/payouts?limit=${limit}`, { token });
  }
  runPayouts(token: string, cycles?: { restaurantId: string; cycleStart: string }[]) {
    return this.post<{ ran: number; paid: number; processing: number; failed: number; skipped: number; results: Array<{ restaurantId: string; cycleStart: string; status: string; reason?: string }> }>('/api/v1/reports/payouts/run', cycles ? { cycles } : {}, { token });
  }
  simulatePayout(token: string, id: string, outcome: 'success' | 'failure') {
    return this.post<PayoutRow>(`/api/v1/reports/payouts/${id}/simulate`, { outcome }, { token });
  }
  retryPayout(token: string, id: string) {
    return this.post<PayoutRow>(`/api/v1/reports/payouts/${id}/retry`, {}, { token });
  }
  driverOnboardingApplications(token: string) { return this.get<DriverOnboardingApplication[]>('/api/v1/driver-onboarding/admin/applications', { token }); }
  updateDriverApplicationApproval(token: string, id: string, status: 'approved' | 'rejected' | 'pending', note?: string) {
    return this.patch<DriverOnboardingApplication>(`/api/v1/driver-onboarding/admin/applications/${id}/approval`, { status, note }, { token });
  }
  supportTickets(token: string) {
    return this.get<Array<{ id: string; category: string; subject: string; status: string; created_at: string }>>('/api/v1/marketplace/support/tickets', { token });
  }
  auditLogs(token: string) {
    return this.get<Array<{ id: string; method: string; path: string; status_code: number; created_at: string }>>('/api/v1/integrations/audit-logs', { token });
  }
  // Delivery Admin
  deliveryAdminOrders(token: string) {
    return this.get<Array<{ id: string; status: string; restaurant_name: string; customer_name: string | null; customer_phone: string | null; delivery_address: string }>>('/api/v1/delivery-admin/orders', { token });
  }
  deliveryDrivers(token: string) { return this.get<Array<{ id: string; phone: string | null; name: string | null }>>('/api/v1/delivery-admin/drivers', { token }); }
  assignDriver(token: string, orderId: string, driverId: string) { return this.patch(`/api/v1/delivery-admin/orders/${orderId}/assign-driver`, { driverId }, { token }); }
  driverLoadBalancing(token: string) {
    return this.get<Array<{ id: string; phone: string | null; active_orders: number; capacity_score: number }>>('/api/v1/operations/driver-load', { token });
  }
  assignBestDriver(token: string, orderId: string) { return this.post(`/api/v1/operations/orders/${orderId}/assign-best-driver`, {}, { token }); }
  marketplaceZones(token: string) { return this.get<Array<{ id: string; name: string; city: string; sla_minutes: number; surge_multiplier: string }>>('/api/v1/marketplace/zones', { token }); }
  marketplaceOffers(token: string) { return this.get<Array<{ id: string; code: string; title: string; discount_type: string; discount_value: number }>>('/api/v1/marketplace/offers', { token }); }
  campaigns(token: string) { return this.get<Array<{ id: string; name: string; channel: string; budget_paise: number; status: string }>>('/api/v1/marketplace/campaigns', { token }); }

  private get<T>(path: string, opts?: RequestOptions) { return this.req<T>(path, { method: 'GET' }, opts); }
  private post<T>(path: string, body: unknown, opts?: RequestOptions) { return this.req<T>(path, { method: 'POST', body: JSON.stringify(body) }, opts); }
  private patch<T>(path: string, body: unknown, opts?: RequestOptions) { return this.req<T>(path, { method: 'PATCH', body: JSON.stringify(body) }, opts); }
  private del<T>(path: string, opts?: RequestOptions) { return this.req<T>(path, { method: 'DELETE' }, opts); }
  private put<T>(path: string, body: unknown, opts?: RequestOptions) { return this.req<T>(path, { method: 'PUT', body: JSON.stringify(body) }, opts); }

  private async req<T>(path: string, init: RequestInit, opts?: RequestOptions, isRetry = false): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const r = await fetch(`${this.baseUrl}${path}`, {
        ...init, signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          ...(opts?.token ? { authorization: `Bearer ${opts.token}` } : {}),
          ...(opts?.idempotencyKey ? { 'idempotency-key': opts.idempotencyKey } : {}),
        },
      });
      if (r.status === 401 && !isRetry && this.onRefresh) {
        const newToken = await this.onRefresh();
        if (newToken) return this.req<T>(path, init, { ...opts, token: newToken }, true);
      }
      const text = await r.text();
      const body = text ? JSON.parse(text) : null;
      if (!r.ok) throw new Error(body?.error ?? `Request failed: ${r.status}`);
      return body as T;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw new Error(`Request timed out`);
      throw err;
    } finally { clearTimeout(timer); }
  }
}

export const api = new ApiClient();

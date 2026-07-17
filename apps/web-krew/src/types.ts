export type Role = 'customer' | 'driver' | 'restaurant' | 'admin' | 'super_admin' | 'delivery_admin';
export type PaymentProvider = 'paytm' | 'phonepe' | 'razorpay';

export type OrderSummary = {
  id: string;
  status: string;
  order_type?: 'delivery' | 'pickup' | 'dine_in' | 'quick_dine_in';
  total_paise: number;
  final_paise?: number;
  discount_paise?: number;
  delivery_address: string;
  delivery_lat: string;
  delivery_lng: string;
  estimated_delivery_at: string | null;
  driver_phone: string | null;
  driver_name: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  table_number?: string | null;
  restaurant_id?: string;
  customer_id?: string;
  party_size?: number | null;
  scheduled_at?: string | null;
  notes?: string | null;
  delivery_instructions?: string | null;
  tip_paise?: number | null;
  packaging_paise?: number | null;
  created_at?: string;
  items: Array<{ name: string; quantity: number; price_paise: number; modifiers?: Array<{ name: string; pricePaise?: number }> | null }>;
  history: Array<{ status: string; note: string | null; created_at: string }>;
};

export type ChargeType = 'gst_food' | 'gst_services' | 'packaging' | 'delivery_fee' | 'platform_fee';

export type ResolvedCharges = {
  gstFoodPercent: number;
  gstServicesPercent: number;
  packagingPaise: number;
  deliveryFeePaise: number;
  deliveryFreeAbovePaise: number | null;
  platformFeePaise: number;
  platformMinPaise: number | null;
};

export type ChargeConfigRow = {
  id: string;
  charge_type: ChargeType;
  value_numeric: string;
  threshold_paise: number | null;
  effective_from: string;
  effective_to: string | null;
  created_at: string;
  created_by_name?: string | null;
  created_by_phone?: string | null;
};

export type AdminChargesResponse = {
  restaurant: { id: string; name: string };
  effective: ResolvedCharges;
  configs: ChargeConfigRow[];
  defaults: ResolvedCharges;
};

export type PayoutCycle = {
  cycleStart: string;
  cycleEnd: string;
  payoutDate: string;
  label: string;
  orders: number;
  grossPaise: number;
  itemsPaise: number;
  packagingPaise: number;
  commissionPaise: number;
  convenienceFeePaise: number;
  gstOnChargesPaise: number;
  netPayoutPaise: number;
  status: 'current' | 'processing' | 'paid';
  payoutStatus?: PayoutStatus;   // real status once a payout row exists
  payoutRef?: string | null;     // UTR once paid
};

export type PayoutStatus = 'pending' | 'processing' | 'paid' | 'failed';

/** A weekly cycle that OG owes a restaurant, ready to be paid out. */
export type DuePayout = {
  restaurantId: string;
  restaurantName: string;
  cycle: PayoutCycle;
  bankName: string | null;
  ifscCode: string | null;
  accountLast4: string | null;
  hasBankDetails: boolean;
  existingPayoutId: string | null;
  existingStatus: PayoutStatus | null;
  blocked: boolean;
};

/** One completed order inside a payout cycle (admin review list). */
export type PayoutCycleOrder = {
  id: string;
  createdAt: string;
  orderType: string;
  status: string;
  itemsPaise: number;
  packagingPaise: number;
  grossPaise: number;
};

/** Full review payload for one restaurant's one weekly cycle. */
export type PayoutCycleDetail = {
  restaurantId: string;
  restaurantName: string;
  cycle: PayoutCycle;
  bankName: string | null;
  ifscCode: string | null;
  accountLast4: string | null;
  hasBankDetails: boolean;
  existingStatus: PayoutStatus | null;
  orders: PayoutCycleOrder[];
  ordersGrossPaise: number;
};

/** A persisted payout record (history + result of a run). */
export type PayoutRow = {
  id: string;
  restaurantId: string;
  restaurantName: string;
  cycleStart: string;
  cycleEnd: string;
  payoutDate: string;
  ordersCount: number;
  grossPaise: number;
  commissionPaise: number;
  convenienceFeePaise: number;
  gstOnChargesPaise: number;
  netPaise: number;
  bankName: string | null;
  ifscCode: string | null;
  accountLast4: string | null;
  status: PayoutStatus;
  provider: 'sandbox' | 'razorpayx';
  providerRef: string | null;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
};

export type RestaurantInvoice = {
  invoiceNo: string;
  period: string;
  periodStart: string;
  periodEnd: string;
  orders: number;
  commissionPaise: number;
  convenienceFeePaise: number;
  taxablePaise: number;
  sgstPaise: number;
  cgstPaise: number;
  roundOffPaise: number;
  totalPaise: number;
};

export type DriverOrder = {
  id: string;
  status: string;
  total_paise: number;
  delivery_address: string;
  delivery_lat: string;
  delivery_lng: string;
  restaurant_name: string;
  restaurant_address: string;
  restaurant_lat: string | null;
  restaurant_lng: string | null;
};

export type DriverOnboardingApplication = {
  id: string;
  full_name: string;
  phone: string | null;
  aadhaar_last4: string | null;
  aadhaar_front_url: string | null;
  aadhaar_back_url: string | null;
  selfie_url: string | null;
  ocr_status: string;
  selfie_status: string;
  background_check_status: string;
  bank_account_last4: string | null;
  upi_id: string | null;
  referral_code: string | null;
  approval_status: string;
  admin_note: string | null;
};

export type AdminDashboard = {
  users: number;
  ordersByStatus: Array<{ status: string; count: number }>;
  revenuePaise: number;
  payments: Array<{ provider: string; status: string; count: number }>;
  recentOrders: Array<{ id: string; status: string; total_paise: number; restaurant_name: string; created_at: string; customer_name: string | null; customer_phone: string | null; order_type?: string | null }>;
};

export type WalletSummary = {
  wallet: { balance_paise: number; total_earnings_paise: number; total_payouts_paise: number };
  earnings: { earned_paise: string; deliveries: string };
  pendingPayouts: { requested_paise: string; requests: string };
};

export type RestaurantOrder = {
  id: string;
  status: string;
  total_paise: number;
  order_type?: 'delivery' | 'pickup' | 'dine_in' | 'quick_dine_in';
  party_size?: number;
  scheduled_at?: string;
  created_at?: string;
  table_number?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  driver_name?: string | null;
  driver_phone?: string | null;
};

export type MenuItem = {
  id: string;
  name: string;
  description: string | null;
  price_paise: number;
  is_veg: boolean | null;
  is_available: boolean;
  cuisine_type?: string | null;
  photo_url?: string | null;
};

export type Restaurant = {
  id: string;
  name: string;
  address?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  cuisine_type?: string | null;
  fssai_license?: string | null;
  gst_number?: string | null;
  bank_name?: string | null;
  ifsc_code?: string | null;
  bank_account_number?: string | null;
  bank_account_last4?: string | null;
  approval_status: string;
  onboarding_status: string;
  is_active: boolean;
};

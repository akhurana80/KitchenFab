const fs = require("fs");

const MOBILE_CUSTOMER_AVAILABLE = [
  "apps/mobile-customer/src/api.ts",
  "apps/mobile-customer/App.tsx"
].every(p => fs.existsSync(p));

const files = {
  web: "apps/angular-ui/src/services/api.service.ts",
  reactNative: "apps/mobile-react/src/api.ts",
  mobileCustomer: "apps/mobile-customer/src/api.ts",
  mobileCustomerUi: "apps/mobile-customer/App.tsx"
};

const requiredStructure = [
  "backend/src/server.ts",
  "database/schema.sql",
  "apps/angular-ui/package.json",
  "apps/angular-ui/src/services/api.service.ts",
  "apps/mobile-react/package.json",
  "apps/mobile-react/App.tsx",
  "apps/mobile-react/src/api.ts",
  "apps/mobile-react/app.json",
  "apps/mobile-react/eas.json",
  "apps/mobile-customer/package.json",
  "apps/mobile-customer/App.tsx",
  "apps/mobile-customer/src/api.ts",
  "apps/mobile-customer/app.json",
  "docs/mobile-app.md"
];

const customerFeatures = [
  ["OTP login", "requestOtp"],
  ["OTP verification", "verifyOtp"],
  ["Google login", { web: "googleLogin", reactNative: "googleLogin", mobileCustomer: null }],
  ["Restaurant search and filters", "searchRestaurants"],
  ["Trending restaurants", "trendingRestaurants"],
  ["Offers", "marketplaceOffers"],
  ["Create order", "createOrder"],
  ["Order history", { web: null, reactNative: null, mobileCustomer: "getOrders" }],
  ["Get order", "getOrder"],
  ["Edit order before confirmation", { web: "editOrderBeforeConfirmation", reactNative: "editOrder", mobileCustomer: null }],
  ["Cancel order", "cancelOrder"],
  ["Reorder", "reorder"],
  ["Payments PhonePe/Paytm/Razorpay", "createPayment"],
  ["Refunds", "requestRefund"],
  ["Order ETA", "orderEta"],
  ["ETA loop", { web: "orderEtaLoop", reactNative: "orderEtaLoop", mobileCustomer: null }],
  ["Push registration", { web: "registerDeviceToken", reactNative: "registerDeviceToken", mobileCustomer: "registerPushToken" }],
  ["Restaurant review", { web: "createRestaurantReview", reactNative: "createRestaurantReview", mobileCustomer: "createReview" }],
  ["Support ticket", "createSupportTicket"]
];

const fullOperationsFeatures = [
  ["Test push", "sendTestNotification"],
  ["Available delivery orders", "availableDeliveryOrders"],
  ["Accept delivery order", "acceptDeliveryOrder"],
  ["Update order status", "updateOrderStatus"],
  ["Driver live location", "sendDriverLocation"],
  ["Driver onboarding", "submitDriverOnboarding"],
  ["Driver onboarding mine", "myDriverOnboarding"],
  ["Driver background check", "runDriverBackgroundCheck"],
  ["Driver onboarding admin list", "driverOnboardingApplications"],
  ["Driver onboarding approval", "updateDriverApplicationApproval"],
  ["Driver referrals", "driverReferrals"],
  ["Admin dashboard", "adminDashboard"],
  ["Admin restaurants", "adminRestaurants"],
  ["Restaurant approval", "updateRestaurantApproval"],
  ["Admin users", "adminUsers"],
  ["Admin all orders", "adminAllOrders"],
  ["Payment reports", "paymentReports"],
  ["Platform analytics", "platformAnalytics"],
  ["AI demand prediction job", "runDemandPredictionJob"],
  ["Analytics jobs", "analyticsJobs"],
  ["Demand predictions", "demandPredictions"],
  ["Restaurant onboarding", "onboardRestaurant"],
  ["My restaurants", "myRestaurants"],
  ["Google Places Delhi NCR", { web: "googlePlacesDelhiNcrRestaurants", reactNative: "googlePlacesDelhiNcr" }],
  ["Menu item with photo", "createMenuItem"],
  ["Menu import with photos", "importMenuItems"],
  ["Restaurant orders", "restaurantOrders"],
  ["Restaurant order decision", "decideRestaurantOrder"],
  ["Restaurant earnings", "restaurantEarnings"],
  ["Delivery admin orders", "deliveryAdminOrders"],
  ["Delivery drivers", "deliveryDrivers"],
  ["Assign driver", "assignDriver"],
  ["Driver load balancing", "driverLoadBalancing"],
  ["Best-driver assignment", "assignBestDriver"],
  ["Wallet summary", "walletSummary"],
  ["Wallet transactions", "walletTransactions"],
  ["Driver earnings", "driverEarnings"],
  ["Payout request", "requestPayout"],
  ["Admin payouts", "adminPayouts"],
  ["Payout approval", "updatePayoutApproval"],
  ["Marketplace zones", "marketplaceZones"],
  ["Create zone", "createZone"],
  ["Create offer", "createOffer"],
  ["Support ticket admin list", "supportTickets"],
  ["Campaigns", "campaigns"],
  ["Create campaign", "createCampaign"],
  ["Create driver incentive", "createDriverIncentive"],
  ["Driver incentives", "driverIncentives"],
  ["Azure Blob asset", "createAzureBlobAsset"],
  ["Azure OCR", "verifyAzureOcr"],
  ["Azure Face", "verifyAzureFace"],
  ["Audit logs", "auditLogs"],
  ["Verification checks", "verificationChecks"]
];

const forbiddenMobileCustomerMethods = [
  "adminDashboard",
  "availableDeliveryOrders",
  "submitDriverOnboarding",
  "onboardRestaurant",
  "deliveryAdminOrders",
  "requestPayout",
  "createAzureBlobAsset"
];

const forbiddenMobileCustomerUiTerms = [
  "Admin Dashboard",
  "Delivery Partner App",
  "Restaurant Panel",
  "Driver Signup",
  "Onboard Restaurant",
  "Run Demo",
  "Full Feature Demo"
];

const forbiddenMobileCustomerCodeTerms = [
  "00000000-0000-0000-0000-000000000001",
  "Demo Mode",
  "placehold.co",
  "example.com/aadhaar",
  "example.com/selfie"
];

const requiredCustomerScreens = [
  "export default function HomeScreen",
  "export default function RestaurantDetailScreen",
  "export default function CheckoutScreen",
  "export default function DineInScreen",
  "export default function QuickDineInTableScreen",
  "export default function TrackExploreScreen",
  "export default function OrderDetailScreen",
  "export default function OrdersScreen",
  "export default function ProfileScreen",
  "export default function RewardsScreen",
  "export default function WalletScreen",
  "export default function LoginScreen"
];

const requiredCartFeatures = [
  "CART_KEY",
  "amber_cart_v1",
  "appliedCoupon",
  "applyCouponCode",
  "addItem",
  "removeItem",
  "Coupon",
  "Delivery fee",
  "grandTotal"
];

const requiredPaymentFeatures = [
  "Linking",
  "deepLinkUrl ?? payment.intentUrl ?? payment.redirectUrl ?? payment.paymentUrl",
  "paymentStatus",
  "requestRefund",
  "getRefundMessage",
  "Try Again",
  "createPayment"
];

const requiredTrackingFeatures = [
  "useActiveOrder",
  "hasActiveOrder",
  "orderEta",
  "statusIndex",
  "order.history",
  "setInterval",
  "isActive"
];

const requiredStateFeatures = [
  "SecureStore",
  "AuthContext",
  "CartContext",
  "TOKEN_KEY",
  "idempotencyKey",
  "phone.trim().replace"
];

function read(path) {
  return fs.readFileSync(path, "utf8");
}

function extractMethods(source, kind) {
  const pattern = kind === "reactNative"
    ? /^  async ([a-zA-Z0-9_]+)\(/gm
    : /^  ([a-zA-Z0-9_]+)\(/gm;
  return new Set([...source.matchAll(pattern)].map(match => match[1]).filter(name => name !== "constructor" && !name.startsWith("_")));
}

const PRIVATE_API_HELPERS = new Set(["headers", "request", "get", "post", "patch"]);

function namesFor(method) {
  return typeof method === "string" ? { web: method, reactNative: method, mobileCustomer: method } : method;
}

if (!MOBILE_CUSTOMER_AVAILABLE) {
  console.warn("⚠️  mobile-customer source not found — skipping mobile-customer parity checks.");
}

const sources = {
  web: read(files.web),
  reactNative: read(files.reactNative),
  mobileCustomer: MOBILE_CUSTOMER_AVAILABLE ? read(files.mobileCustomer) : "",
  mobileCustomerUi: MOBILE_CUSTOMER_AVAILABLE ? [
    files.mobileCustomerUi,
    "apps/mobile-customer/src/navigation/RootNavigator.tsx",
    "apps/mobile-customer/src/navigation/CustomerNavigator.tsx",
    "apps/mobile-customer/src/context/AuthContext.tsx",
    "apps/mobile-customer/src/context/CartContext.tsx",
    "apps/mobile-customer/src/config.ts",
    "apps/mobile-customer/src/hooks/useActiveOrder.ts",
    ...fs.readdirSync("apps/mobile-customer/src/screens/customer").map(f => `apps/mobile-customer/src/screens/customer/${f}`),
    ...fs.readdirSync("apps/mobile-customer/src/screens/auth").map(f => `apps/mobile-customer/src/screens/auth/${f}`)
  ].filter(p => fs.existsSync(p)).map(read).join("\n") : ""
};

const methods = {
  web: extractMethods(sources.web, "web"),
  reactNative: extractMethods(sources.reactNative, "reactNative"),
  mobileCustomer: new Set([...extractMethods(sources.mobileCustomer, "web")].filter(name => !PRIVATE_API_HELPERS.has(name)))
};

const missingStructure = requiredStructure.filter(path => {
  if (!MOBILE_CUSTOMER_AVAILABLE && path.includes("mobile-customer")) return false;
  return !fs.existsSync(path);
});
const missingFeatures = [];
const mobileCustomerProductionIssues = [];

for (const [label, method] of customerFeatures) {
  const names = namesFor(method);
  const apps = MOBILE_CUSTOMER_AVAILABLE ? ["web", "reactNative", "mobileCustomer"] : ["web", "reactNative"];
  for (const app of apps) {
    if (names[app] && !methods[app].has(names[app])) {
      missingFeatures.push(`${label}: ${app} missing ${names[app]}`);
    }
  }
}

for (const [label, method] of fullOperationsFeatures) {
  const names = namesFor(method);
  for (const app of ["web", "reactNative"]) {
    if (names[app] && !methods[app].has(names[app])) {
      missingFeatures.push(`${label}: ${app} missing ${names[app]}`);
    }
  }
}

for (const method of forbiddenMobileCustomerMethods) {
  if (methods.mobileCustomer.has(method)) {
    mobileCustomerProductionIssues.push(`mobile-customer API should not expose ${method}`);
  }
}

for (const term of forbiddenMobileCustomerUiTerms) {
  if (sources.mobileCustomerUi.includes(term)) {
    mobileCustomerProductionIssues.push(`mobile-customer UI exposes forbidden term: ${term}`);
  }
}

for (const term of forbiddenMobileCustomerCodeTerms) {
  if (sources.mobileCustomer.includes(term) || sources.mobileCustomerUi.includes(term)) {
    mobileCustomerProductionIssues.push(`mobile-customer code contains hardcoded demo data: ${term}`);
  }
}

if (!sources.mobileCustomerUi.includes("SecureStore")) {
  mobileCustomerProductionIssues.push("mobile-customer app is missing secure persistent storage (expo-secure-store)");
}
if (!sources.mobileCustomerUi.includes("socket.io-client") && !sources.mobileCustomerUi.includes("socket_io_client") && !/\bio\(/.test(sources.mobileCustomerUi)) {
  mobileCustomerProductionIssues.push("mobile-customer app is missing a Socket.IO live tracking client (socket.io-client is a dependency but unused — order tracking relies on polling only)");
}
if (!sources.mobileCustomerUi.includes("EXPO_PUBLIC_API_BASE_URL")) {
  mobileCustomerProductionIssues.push("mobile-customer app must read API base URL from EXPO_PUBLIC_API_BASE_URL for production configuration");
}

for (const screen of requiredCustomerScreens) {
  if (!sources.mobileCustomerUi.includes(screen)) {
    mobileCustomerProductionIssues.push(`mobile-customer app is missing ${screen}`);
  }
}

for (const feature of requiredCartFeatures) {
  if (!sources.mobileCustomerUi.includes(feature)) {
    mobileCustomerProductionIssues.push(`mobile-customer cart is missing ${feature}`);
  }
}

for (const feature of requiredPaymentFeatures) {
  if (!sources.mobileCustomerUi.includes(feature)) {
    mobileCustomerProductionIssues.push(`mobile-customer payment UX is missing ${feature}`);
  }
}

for (const feature of requiredTrackingFeatures) {
  if (!sources.mobileCustomerUi.includes(feature)) {
    mobileCustomerProductionIssues.push(`mobile-customer tracking UX is missing ${feature}`);
  }
}

for (const feature of requiredStateFeatures) {
  if (!sources.mobileCustomerUi.includes(feature) && !sources.mobileCustomer.includes(feature)) {
    mobileCustomerProductionIssues.push(`mobile-customer production state/data quality is missing ${feature}`);
  }
}

const effectiveMobileCustomerIssues = MOBILE_CUSTOMER_AVAILABLE ? mobileCustomerProductionIssues : [];

if (missingStructure.length || missingFeatures.length || effectiveMobileCustomerIssues.length) {
  console.error(JSON.stringify({ missingStructure, missingFeatures, mobileCustomerProductionIssues: effectiveMobileCustomerIssues }, null, 2));
  process.exit(1);
}

const result = {
  ok: true,
  checkedCustomerFeatures: customerFeatures.length,
  checkedOperationsFeatures: fullOperationsFeatures.length,
  methods: {
    web: methods.web.size,
    reactNative: methods.reactNative.size,
    mobileCustomer: methods.mobileCustomer.size
  },
  apps: [
    "Angular web full platform",
    "React Native iOS/Android full platform",
    ...(MOBILE_CUSTOMER_AVAILABLE ? ["React Native (Expo) customer-only production app"] : ["mobile-customer: source not present — skipped"])
  ]
};
console.log(JSON.stringify(result, null, 2));

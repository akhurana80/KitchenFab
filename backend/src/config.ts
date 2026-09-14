import dotenv from "dotenv";

// Deployment profile decides which env file is loaded:
//   APP_PROFILE=fnf         -> .env.fnf          (friends-and-family pilot)
//   APP_PROFILE=production  -> .env.production    (live)
// Precedence: real OS env vars > .env.<profile> > shared .env fallback.
// (dotenv never overwrites an already-set variable, so the first load wins.)
const appProfile = (process.env.APP_PROFILE ?? "fnf").toLowerCase();
dotenv.config({ path: `.env.${appProfile}` });
dotenv.config();
console.log(JSON.stringify({ level: "info", service: "og-backend", message: `config profile: ${appProfile}` }));

export const config = {
  appProfile,
  isFnf: appProfile === "fnf",
  isProduction: appProfile === "production",
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: Number(process.env.PORT ?? 8080),
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: required("JWT_SECRET"),
  corsOrigins: (process.env.CORS_ORIGINS ?? "http://localhost:4200").split(",").map(origin => origin.trim()).filter(Boolean),
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS ?? 60000),
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX ?? 120),
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? "",
  googlePlacesApiKey: process.env.GOOGLE_PLACES_API_KEY ?? "",
  serviceRegionName: process.env.SERVICE_REGION_NAME ?? "Delhi NCR",
  googlePlacesDefaultLat: Number(process.env.GOOGLE_PLACES_DEFAULT_LAT ?? 28.6139),
  googlePlacesDefaultLng: Number(process.env.GOOGLE_PLACES_DEFAULT_LNG ?? 77.2090),
  // Dev/pilot geo-fence: when enabled, the customer app only sees restaurants
  // within `radiusKm` of a fixed center. Defaults to Rajendra Nagar, Sahibabad
  // + 5 km, ON for the fnf pilot and OFF in production (a wide-open launch).
  // All three tunable via env so the fence can be moved/resized without a deploy.
  serviceArea: {
    enabled: (process.env.SERVICE_AREA_ENABLED ?? (appProfile === "production" ? "false" : "true")).toLowerCase() === "true",
    centerLat: Number(process.env.SERVICE_AREA_CENTER_LAT ?? 28.67388), // Rajendra Nagar, Sahibabad
    centerLng: Number(process.env.SERVICE_AREA_CENTER_LNG ?? 77.36456),
    radiusKm: Number(process.env.SERVICE_AREA_RADIUS_KM ?? 5),
    // Restaurant IDs that bypass the radius fence (kept in even if just outside).
    // Default: Tandoor Point (~5.18 km) — approved exception for the pilot.
    alwaysAllowIds: (process.env.SERVICE_AREA_ALWAYS_ALLOW_IDS ?? "841cdecc-e923-416e-9226-484c9fd66c41")
      .split(",").map(id => id.trim()).filter(Boolean),
  },
  otpTtlSeconds: Number(process.env.OTP_TTL_SECONDS ?? 300),
  otpResendCooldownSeconds: Number(process.env.OTP_RESEND_COOLDOWN_SECONDS ?? 30),
  otpHourlyCap: Number(process.env.OTP_HOURLY_CAP ?? 5),
  // FNF pilot allowlist. When set, ONLY these numbers can log in (others are
  // rejected) AND they get the OTP in the response instead of via a paid SMS
  // provider. Empty by default — open login / normal SMS flow, no effect in prod.
  pilotOtpPhones: (process.env.PILOT_OTP_PHONES ?? "").split(",").map(p => p.trim()).filter(Boolean),
  paytm: {
    mid: process.env.PAYTM_MID ?? "",
    merchantKey: process.env.PAYTM_MERCHANT_KEY ?? "",
    website: process.env.PAYTM_WEBSITE ?? "WEBSTAGING",
    callbackUrl: process.env.PAYTM_CALLBACK_URL ?? "",
    paymentUrl: process.env.PAYTM_PAYMENT_URL ?? ""
  },
  phonePe: {
    merchantId: process.env.PHONEPE_MERCHANT_ID ?? "",
    saltKey: process.env.PHONEPE_SALT_KEY ?? "",
    saltIndex: process.env.PHONEPE_SALT_INDEX ?? "1",
    callbackUrl: process.env.PHONEPE_CALLBACK_URL ?? "",
    paymentUrl: process.env.PHONEPE_PAYMENT_URL ?? ""
  },
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID ?? "",
    keySecret: process.env.RAZORPAY_KEY_SECRET ?? "",
    callbackUrl: process.env.RAZORPAY_CALLBACK_URL ?? "",
    checkoutUrl: process.env.RAZORPAY_CHECKOUT_URL ?? "",
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET ?? ""
  },
  // Cloudflare R2 (S3-compatible) — primary asset storage per GoLive Cost Plan.
  // Zero egress; replaces Azure Blob for menu photos, avatars, and KYC docs.
  r2: {
    accountId: process.env.R2_ACCOUNT_ID ?? "",
    accessKeyId: process.env.R2_ACCESS_KEY_ID ?? "",
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? "",
    bucket: process.env.R2_BUCKET ?? "kitchenfab-assets",
    // Public base URL for the bucket, no trailing slash.
    // e.g. https://pub-<hash>.r2.dev  or  https://cdn.yourdomain.com
    publicBaseUrl: (process.env.R2_PUBLIC_BASE_URL ?? "").replace(/\/+$/, "")
  },
  mobilePaymentReturnUrl: process.env.MOBILE_PAYMENT_RETURN_URL ?? "ogapp://payment-callback",
  fcmServiceAccountJson: process.env.FCM_SERVICE_ACCOUNT_JSON ?? "{}",
  // Transactional email (OTP + invoices). Resend by default; an empty API key
  // falls back to dev mode (log + return the code, don't actually send).
  email: {
    resendApiKey: process.env.RESEND_API_KEY ?? "",
    from: process.env.EMAIL_FROM ?? "KitchenFab <onboarding@resend.dev>",
    // Where customer support tickets are delivered. Same inbox as the grievance
    // officer contact published in the apps' Privacy / Grievance screens, so a
    // complaint raised either way lands in one place.
    supportTo: process.env.SUPPORT_EMAIL_TO ?? "arunkhurana0629@gmail.com",
  },
  azure: {
    communicationConnectionString: process.env.AZURE_COMMUNICATION_CONNECTION_STRING ?? "",
    smsFrom: process.env.AZURE_SMS_FROM ?? "",
    emailFrom: process.env.AZURE_EMAIL_FROM ?? "",
    whatsappFrom: process.env.AZURE_WHATSAPP_FROM ?? "",
    storageConnectionString: process.env.AZURE_STORAGE_CONNECTION_STRING ?? "",
    storageAccountName: process.env.AZURE_STORAGE_ACCOUNT_NAME ?? "",
    storageContainer: process.env.AZURE_STORAGE_CONTAINER ?? "ogapp-assets",
    computerVisionEndpoint: process.env.AZURE_COMPUTER_VISION_ENDPOINT ?? "",
    computerVisionKey: process.env.AZURE_COMPUTER_VISION_KEY ?? "",
    faceEndpoint: process.env.AZURE_FACE_ENDPOINT ?? "",
    faceKey: process.env.AZURE_FACE_KEY ?? "",
    applicationInsightsConnectionString: process.env.APPLICATIONINSIGHTS_CONNECTION_STRING ?? ""
  }
};

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable ${name}`);
  }
  return value;
}

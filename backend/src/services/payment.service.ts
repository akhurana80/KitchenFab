import axios from "axios";
import crypto from "crypto";
import { v4 as uuid } from "uuid";
import { config } from "../config";
import { query } from "../db";
import { sendPushToUser } from "./push.service";

export type PaymentProvider = "paytm" | "phonepe" | "razorpay";

// A provider is in "sandbox" mode when no real merchant credentials are
// configured. In that state, createPayment() returns simulated: true instead
// of a live redirect URL, and /:transactionId/simulate lets a tester resolve
// the payment (success/failure) without any third-party account — the exact
// same recordPaymentCallback() path a real webhook would hit later.
export function isSandboxProvider(provider: PaymentProvider): boolean {
  if (provider === "paytm") return !config.paytm.mid || !config.paytm.merchantKey;
  if (provider === "phonepe") return !config.phonePe.merchantId || !config.phonePe.saltKey;
  return !config.razorpay.keyId || !config.razorpay.keySecret;
}

export async function createPayment(provider: PaymentProvider, orderId: string, amountPaise: number) {
  const transactionId = uuid();

  await query(
    `insert into payments (id, order_id, provider, amount_paise, status)
     values ($1, $2, $3, $4, 'pending')`,
    [transactionId, orderId, provider, amountPaise]
  );

  const result = provider === "phonepe"
    ? await createPhonePePayment(transactionId, orderId, amountPaise)
    : provider === "razorpay"
      ? await createRazorpayPayment(transactionId, orderId, amountPaise)
      : await createPaytmPayment(transactionId, orderId, amountPaise);

  return { ...result, simulated: isSandboxProvider(provider) };
}

// Wallet top-up: a payment with no order. Reuses the exact provider launch +
// callback path createPayment() uses, so sandbox simulation and (later) live
// webhooks credit the wallet identically. The wallet is credited only when the
// payment succeeds (see creditWalletForTopUpIfPending in recordPaymentCallback).
export async function createTopUpPayment(provider: PaymentProvider, userId: string, amountPaise: number) {
  const transactionId = uuid();

  await query(
    `insert into payments (id, order_id, user_id, purpose, provider, amount_paise, status)
     values ($1, null, $2, 'wallet_topup', $3, $4, 'pending')`,
    [transactionId, userId, provider, amountPaise]
  );

  // orderId doubles as the gateway "receipt" in the launch payloads; for a
  // top-up we pass the transactionId itself so returns/callbacks still resolve.
  const result = provider === "phonepe"
    ? await createPhonePePayment(transactionId, transactionId, amountPaise)
    : provider === "razorpay"
      ? await createRazorpayPayment(transactionId, transactionId, amountPaise)
      : await createPaytmPayment(transactionId, transactionId, amountPaise);

  return { ...result, orderId: undefined, purpose: "wallet_topup", simulated: isSandboxProvider(provider) };
}

function appendQuery(url: string, params: Record<string, string>) {
  if (!url) {
    return "";
  }
  const parsed = new URL(url);
  for (const [key, value] of Object.entries(params)) {
    parsed.searchParams.set(key, value);
  }
  return parsed.toString();
}

function paymentReturnUrl(provider: PaymentProvider, transactionId: string, orderId: string, status = "pending") {
  return appendQuery(config.mobilePaymentReturnUrl, {
    provider,
    transactionId,
    orderId,
    status
  });
}

function configuredLaunchUrl(provider: PaymentProvider, transactionId: string, orderId: string) {
  const url = provider === "phonepe"
    ? config.phonePe.paymentUrl
    : provider === "razorpay"
      ? config.razorpay.checkoutUrl
      : config.paytm.paymentUrl;
  return appendQuery(url, { transactionId, orderId });
}

async function createPaytmPayment(transactionId: string, orderId: string, amountPaise: number) {
  const amount = (amountPaise / 100).toFixed(2);
  const returnUrl = paymentReturnUrl("paytm", transactionId, orderId);
  const body = {
    requestType: "Payment",
    mid: config.paytm.mid,
    websiteName: config.paytm.website,
    orderId: transactionId,
    callbackUrl: config.paytm.callbackUrl,
    returnUrl,
    txnAmount: { value: amount, currency: "INR" },
    userInfo: { custId: "amber-customer" }
  };

  return {
    provider: "paytm",
    transactionId,
    orderId,
    status: "pending",
    amountPaise,
    amount,
    redirectUrl: configuredLaunchUrl("paytm", transactionId, orderId) || undefined,
    callbackUrl: config.paytm.callbackUrl,
    returnUrl,
    payload: body,
    note: "Send this payload to Paytm Initiate Transaction API after adding checksum with merchant key."
  };
}

async function createPhonePePayment(transactionId: string, orderId: string, amountPaise: number) {
  const returnUrl = paymentReturnUrl("phonepe", transactionId, orderId);
  const payload = {
    merchantId: config.phonePe.merchantId,
    merchantTransactionId: transactionId,
    merchantUserId: "amber-customer",
    amount: amountPaise,
    redirectMode: "REDIRECT",
    redirectUrl: returnUrl,
    callbackUrl: config.phonePe.callbackUrl,
    paymentInstrument: { type: "PAY_PAGE" }
  };

  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64");
  const path = "/pg/v1/pay";
  const checksum = sha256(encoded + path + config.phonePe.saltKey) + "###" + config.phonePe.saltIndex;

  return {
    provider: "phonepe",
    transactionId,
    orderId,
    status: "pending",
    amountPaise,
    redirectUrl: configuredLaunchUrl("phonepe", transactionId, orderId) || undefined,
    callbackUrl: config.phonePe.callbackUrl,
    returnUrl,
    request: { request: encoded },
    headers: { "X-VERIFY": checksum },
    note: "POST request to PhonePe pay endpoint when live credentials are configured."
  };
}

async function createRazorpayPayment(transactionId: string, orderId: string, amountPaise: number) {
  const returnUrl = paymentReturnUrl("razorpay", transactionId, orderId);
  const payload = {
    amount: amountPaise,
    currency: "INR",
    receipt: transactionId,
    notes: { platform: "OG" },
    callbackUrl: config.razorpay.callbackUrl,
    returnUrl
  };

  const auth = Buffer.from(`${config.razorpay.keyId}:${config.razorpay.keySecret}`).toString("base64");
  return {
    provider: "razorpay",
    transactionId,
    orderId,
    status: "pending",
    amountPaise,
    redirectUrl: configuredLaunchUrl("razorpay", transactionId, orderId) || undefined,
    callbackUrl: config.razorpay.callbackUrl,
    returnUrl,
    payload,
    headers: { Authorization: `Basic ${auth}` },
    note: "POST this payload to Razorpay Orders API when live credentials are configured."
  };
}

const PAYMENT_SUCCESS_STATES = [
  "paid", "success", "txn_success", "payment_success", "completed", "captured", "authorized"
];

export async function recordPaymentCallback(provider: string, transactionId: string, status: string, rawPayload: unknown) {
  await query(
    `update payments
     set status = $1, raw_callback = $2, updated_at = now()
     where id = $3 and provider = $4`,
    [status, rawPayload, transactionId, provider]
  );

  // If this payment is a wallet top-up that just succeeded, credit the wallet.
  // Idempotent: guarded by the absence of a prior wallet_topup transaction for
  // this payment id, so a duplicate/retried webhook can't double-credit.
  if (PAYMENT_SUCCESS_STATES.includes((status ?? "").toLowerCase())) {
    await creditWalletForTopUpIfPending(transactionId);
  }
}

async function creditWalletForTopUpIfPending(paymentId: string) {
  const row = await query<{ user_id: string; amount_paise: number }>(
    `select user_id, amount_paise from payments
     where id = $1 and purpose = 'wallet_topup' and user_id is not null`,
    [paymentId]
  );
  const topup = row.rows[0];
  if (!topup) {
    return;
  }
  const already = await query<{ n: string }>(
    `select count(*) as n from wallet_transactions
     where reference_id = $1 and reference_type = 'wallet_topup'`,
    [paymentId]
  );
  if (Number(already.rows[0]?.n ?? 0) > 0) {
    return; // already credited — duplicate webhook / repeat simulate
  }
  const amt = Number(topup.amount_paise);
  await query(`insert into wallet_accounts (user_id) values ($1) on conflict (user_id) do nothing`, [topup.user_id]);
  await query(
    `update wallet_accounts
     set balance_paise = balance_paise + $2, updated_at = now()
     where user_id = $1`,
    [topup.user_id, amt]
  );
  await query(
    `insert into wallet_transactions (user_id, type, amount_paise, reference_type, reference_id, status)
     values ($1, 'adjustment', $2, 'wallet_topup', $3, 'posted')`,
    [topup.user_id, amt, paymentId]
  );
  sendPushToUser(
    topup.user_id,
    "Money added",
    `₹${Math.round(amt / 100)} has been added to your OG Money wallet.`,
    { type: "wallet_topup" }
  ).catch(() => {});
}

export function verifyRazorpayWebhook(rawBody: Buffer | undefined, signature: string | undefined) {
  if (!config.razorpay.webhookSecret) {
    return true;
  }
  if (!rawBody || !signature) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", config.razorpay.webhookSecret)
    .update(rawBody)
    .digest("hex");
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}

export function verifyPhonePeWebhook(rawBody: Buffer | undefined, checksum: string | undefined) {
  if (!config.phonePe.saltKey) {
    return true;
  }
  if (!rawBody || !checksum) {
    return false;
  }
  const expected = sha256(rawBody.toString("utf8") + config.phonePe.saltKey) + "###" + config.phonePe.saltIndex;
  return expected === checksum;
}

// Best refund system for this stage: instant IN-APP WALLET credit, not a
// gateway (Razorpay/Paytm/PhonePe) refund-to-source. Reasons:
//  - Zero dependency on live gateway credentials/KYC — works identically in
//    sandbox and production, unlike a real refund API call.
//  - Instant for the customer (no 5-7 business day bank/UPI refund wait).
//  - Matches how Zomato/Swiggy resolve most cancellations ("wallet money"),
//    and keeps the balance available for their next order.
// A "refund to original payment method" option can be layered on later, once
// live gateway credentials exist, for customers who specifically want money
// back on their card/UPI instead of app credit — it would call the real
// Razorpay/Paytm/PhonePe refund APIs and track completion via their webhooks,
// the same pattern createPayment()/the payment webhooks already use.
async function creditWalletForRefund(userId: string, orderId: string, amountPaise: number) {
  await query(`insert into wallet_accounts (user_id) values ($1) on conflict (user_id) do nothing`, [userId]);
  // Bump total_earnings_paise alongside balance_paise so the wallet's lifetime
  // "Earned" total reflects the refund (mirrors recordDriverEarning). Without
  // this the balance rose but "Earned" stayed at 0, so the credit looked
  // unaccounted for on the wallet summary.
  await query(
    `update wallet_accounts
     set balance_paise = balance_paise + $2,
         total_earnings_paise = total_earnings_paise + $2,
         updated_at = now()
     where user_id = $1`,
    [userId, amountPaise]
  );
  await query(
    `insert into wallet_transactions (user_id, type, amount_paise, reference_type, reference_id, status)
     values ($1, 'refund', $2, 'refund', $3, 'posted')`,
    [userId, amountPaise, orderId]
  );
  sendPushToUser(
    userId,
    "Refund credited",
    `₹${Math.round(amountPaise / 100)} has been added to your OG wallet.`,
    { orderId, type: "refund_credited" }
  ).catch(() => {});
}

export async function createRefund(orderId: string, reason: string, amountPaise?: number) {
  const payment = await query<{ id: string; provider: string; amount_paise: number; customer_id: string }>(
    `select p.id, p.provider, p.amount_paise, o.customer_id
     from payments p
     join orders o on o.id = p.order_id
     where p.order_id = $1
       and lower(p.status) in ('paid', 'success', 'txn_success', 'payment_success', 'completed', 'captured')
     order by p.created_at desc
     limit 1`,
    [orderId]
  );

  if (!payment.rows[0]) {
    throw new Error("No completed payment found for this order");
  }

  const previousRefunds = await query<{ refunded_paise: string }>(
    `select coalesce(sum(amount_paise), 0) as refunded_paise
     from refunds
     where payment_id = $1
       and status in ('requested', 'processing', 'completed')`,
    [payment.rows[0].id]
  );
  const alreadyRefunded = Number(previousRefunds.rows[0]?.refunded_paise ?? 0);
  const refundAmount = amountPaise ?? payment.rows[0].amount_paise;
  if (alreadyRefunded + refundAmount > payment.rows[0].amount_paise) {
    throw new Error("Refund amount cannot exceed remaining refundable payment amount");
  }

  const refund = await query(
    `insert into refunds (order_id, payment_id, provider, amount_paise, status, reason)
     values ($1, $2, $3, $4, 'requested', $5)
     returning *`,
    [orderId, payment.rows[0].id, payment.rows[0].provider, refundAmount, reason]
  );

  await creditWalletForRefund(payment.rows[0].customer_id, orderId, refundAmount);
  const completed = await query(
    `update refunds set status = 'completed', updated_at = now() where id = $1 returning *`,
    [refund.rows[0].id]
  );

  return {
    ...completed.rows[0],
    note: `₹${Math.round(refundAmount / 100)} credited instantly to the customer's OG wallet.`
  };
}

/**
 * Refund whatever a cancelled order actually paid — the wallet-applied portion
 * AND any gateway-paid portion — back to the customer's OG wallet. Idempotent
 * and safe to call after any cancellation path (manual cancel, auto-cancel
 * cron): cash orders and already-refunded orders are benign no-ops. MUST be
 * called AFTER the cancel has committed (createRefund takes an FK lock on the
 * orders row; calling it inside the cancel transaction deadlocks the pool).
 */
export async function createRefundForPaidOrder(orderId: string, reason: string) {
  // 1) Refund the wallet-paid portion back to the wallet (independent of any
  //    gateway payment — an order paid entirely from wallet has no payments row).
  //    Idempotent: guarded by the absence of a prior reversal transaction.
  try {
    const walletPaid = await query<{ customer_id: string; wallet_applied_paise: number }>(
      "select customer_id, wallet_applied_paise from orders where id = $1",
      [orderId]
    );
    const row = walletPaid.rows[0];
    if (row && Number(row.wallet_applied_paise) > 0) {
      const already = await query<{ n: string }>(
        `select count(*) as n from wallet_transactions
         where reference_id = $1 and reference_type = 'order_wallet_refund'`,
        [orderId]
      );
      if (Number(already.rows[0]?.n ?? 0) === 0) {
        const amt = Number(row.wallet_applied_paise);
        await query(
          `update wallet_accounts set balance_paise = balance_paise + $2, updated_at = now() where user_id = $1`,
          [row.customer_id, amt]
        );
        await query(
          `insert into wallet_transactions (user_id, type, amount_paise, reference_type, reference_id, status)
           values ($1, 'refund', $2, 'order_wallet_refund', $3, 'posted')`,
          [row.customer_id, amt, orderId]
        );
        // Record the refund so the wallet-paid portion is visible in the admin
        // Refund Statement (which reads only the `refunds` table). No payment_id
        // — this portion never had a gateway payment. provider='wallet'.
        await query(
          `insert into refunds (order_id, payment_id, provider, amount_paise, status, reason)
           values ($1, null, 'wallet', $2, 'completed', $3)`,
          [orderId, amt, reason]
        );
        sendPushToUser(row.customer_id, "Refund credited",
          `₹${Math.round(amt / 100)} has been returned to your OG wallet.`,
          { orderId, type: "refund_credited" }).catch(() => {});
      }
    }
  } catch (error) {
    console.log(JSON.stringify({ level: "info", service: "og-backend", message: "wallet_refund_skipped", orderId, reason: String(error) }));
  }

  // 2) Refund any gateway-paid portion (instant wallet-credit refund). Cash
  //    orders and already-fully-refunded orders throw there — benign here.
  let gatewayRefunded = false;
  try {
    await createRefund(orderId, reason);
    gatewayRefunded = true;
  } catch (error) {
    console.log(JSON.stringify({ level: "info", service: "og-backend", message: "refund_skipped", orderId, reason: String(error) }));
  }

  // 3) Sandbox fallback: until a live payment gateway is wired up, ONLINE-paid
  //    orders have no captured `payments` row for the non-wallet ("To pay")
  //    portion, so createRefund found nothing in leg 2. In the sandbox model an
  //    online order is treated as fully prepaid, so a cancel must return the
  //    FULL order total: leg 1 returned the wallet portion, here we return the
  //    remaining non-wallet balance. Strictly gated:
  //      - cash orders (cod/cop/coc) collected nothing up front — nothing
  //        beyond the wallet portion is refundable, so this leg never runs;
  //      - legacy orders with no payment_method are treated as cash (skip);
  //      - once live gateway credentials exist (isSandboxProvider false), real
  //        money refunds go exclusively through leg 2's captured payments.
  //    Idempotent via its own 'order_gateway_refund' ledger guard.
  if (!gatewayRefunded) {
    try {
      const info = await query<{ customer_id: string; total_paise: number; wallet_applied_paise: number; payment_method: string | null }>(
        "select customer_id, total_paise, wallet_applied_paise, payment_method from orders where id = $1",
        [orderId]
      );
      const o = info.rows[0];
      const onlineMethods: PaymentProvider[] = ["phonepe", "paytm", "razorpay"];
      const method = o?.payment_method as PaymentProvider | null;
      const sandboxPrepaid = !!method && onlineMethods.includes(method) && isSandboxProvider(method);
      const remaining = o ? Number(o.total_paise) - Number(o.wallet_applied_paise) : 0;
      if (o && sandboxPrepaid && remaining > 0) {
        const already = await query<{ n: string }>(
          `select count(*) as n from wallet_transactions
           where reference_id = $1 and reference_type = 'order_gateway_refund'`,
          [orderId]
        );
        if (Number(already.rows[0]?.n ?? 0) === 0) {
          await query(
            `update wallet_accounts
             set balance_paise = balance_paise + $2,
                 total_earnings_paise = total_earnings_paise + $2,
                 updated_at = now()
             where user_id = $1`,
            [o.customer_id, remaining]
          );
          await query(
            `insert into wallet_transactions (user_id, type, amount_paise, reference_type, reference_id, status)
             values ($1, 'refund', $2, 'order_gateway_refund', $3, 'posted')`,
            [o.customer_id, remaining, orderId]
          );
          // Surface in the admin Refund Statement. provider='wallet' with a null
          // payment_id — no gateway payment backed this leg (same shape leg 1
          // uses; the refunds_provider_check constraint has no 'sandbox' value).
          await query(
            `insert into refunds (order_id, payment_id, provider, amount_paise, status, reason)
             values ($1, null, 'wallet', $2, 'completed', $3)`,
            [orderId, remaining, reason]
          );
          sendPushToUser(o.customer_id, "Refund credited",
            `₹${Math.round(remaining / 100)} has been returned to your OG wallet.`,
            { orderId, type: "refund_credited" }).catch(() => {});
        }
      }
    } catch (error) {
      console.log(JSON.stringify({ level: "info", service: "og-backend", message: "sandbox_refund_skipped", orderId, reason: String(error) }));
    }
  }
}

export async function verifyPhonePeTransaction(transactionId: string) {
  const path = `/pg/v1/status/${config.phonePe.merchantId}/${transactionId}`;
  const checksum = sha256(path + config.phonePe.saltKey) + "###" + config.phonePe.saltIndex;
  return axios.get(`https://api.phonepe.com/apis/hermes${path}`, {
    headers: {
      "X-VERIFY": checksum,
      "X-MERCHANT-ID": config.phonePe.merchantId
    }
  });
}

function sha256(value: string) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function verifyPaytmWebhook(body: Record<string, string>): boolean {
  if (!config.paytm.merchantKey) return true; // not configured, skip
  const checksum = body.CHECKSUMHASH;
  if (!checksum) return false;
  const params = Object.fromEntries(Object.entries(body).filter(([k]) => k !== "CHECKSUMHASH"));
  const sortedValues = Object.keys(params).sort().map(k => params[k] ?? "").join("|");
  const expected = sha256(sortedValues + "|" + config.paytm.merchantKey);
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(checksum.toLowerCase()));
  } catch {
    return false;
  }
}

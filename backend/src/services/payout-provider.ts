import { v4 as uuid } from "uuid";
import { config } from "../config";

/**
 * Payout rail abstraction — OG's bank account → a restaurant's bank account.
 *
 * Money-flow model (confirmed): customer order payments settle into OG's OWN
 * merchant/bank account (Razorpay settles all collected order money to the OG
 * bank account configured in the Razorpay dashboard — that's the collection
 * leg, no app code needed). This module is the OTHER leg: OG then pays each
 * restaurant WEEKLY from that OG account into the restaurant's bank account
 * (account number + IFSC) for that restaurant's weekly orders.
 *
 * The order-collection side already uses a "sandbox unless real keys" switch
 * (payment.service.ts isSandboxProvider); payouts mirror that exactly:
 *   - No RazorpayX keys configured  → SandboxPayoutProvider (FNF pilot).
 *   - RazorpayX keys configured      → RazorpayXPayoutProvider (go-live).
 *
 * A transfer() returns `processing` (money is in flight, resolved later by a
 * simulate call in sandbox or a webhook in production) or throws on validation
 * failure so the caller can mark the payout `failed` with a reason.
 */

export type PayoutProviderName = "sandbox" | "razorpayx";

export type PayoutTransferInput = {
  payoutId: string;
  amountPaise: number;
  bankName: string | null;
  ifsc: string | null;
  accountNumber: string | null;
  beneficiaryName: string;
};

export type PayoutTransferResult = {
  providerRef: string;
  status: "processing" | "paid";
};

export interface PayoutProvider {
  readonly name: PayoutProviderName;
  transfer(input: PayoutTransferInput): Promise<PayoutTransferResult>;
}

// Standard IFSC: 4 letters, a 0, then 6 alphanumerics (e.g. HDFC0001234).
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;

/** Shared destination validation — both rails reject the same bad inputs. */
export function validatePayoutDestination(input: PayoutTransferInput): void {
  if (input.amountPaise <= 0) throw new Error("Payout amount must be positive");
  if (!input.accountNumber || !/^\d{6,20}$/.test(input.accountNumber)) {
    throw new Error("Missing or invalid bank account number");
  }
  if (!input.ifsc || !IFSC_RE.test(input.ifsc.toUpperCase())) {
    throw new Error("Missing or invalid IFSC code");
  }
}

/**
 * Sandbox rail — validates the destination and returns `processing` with a
 * SANDBOX-<id> reference. Resolved to paid/failed by the admin simulate action,
 * exactly like the order-payment simulator. No third-party account required.
 */
class SandboxPayoutProvider implements PayoutProvider {
  readonly name = "sandbox" as const;

  async transfer(input: PayoutTransferInput): Promise<PayoutTransferResult> {
    validatePayoutDestination(input);
    return { providerRef: `SANDBOX-${uuid().slice(0, 8).toUpperCase()}`, status: "processing" };
  }
}

/**
 * RazorpayX rail (go-live stub). At go-live this creates/looks up a contact,
 * builds a fund_account from the IFSC + account number, then issues an IMPS/NEFT
 * payout from OG's RazorpayX account, returning the RazorpayX payout id. The
 * processing → paid|failed transition then arrives via a RazorpayX webhook
 * (replacing the sandbox simulate button). Wired but not implemented for the
 * pilot; selection below keeps it dormant until live keys exist.
 */
class RazorpayXPayoutProvider implements PayoutProvider {
  readonly name = "razorpayx" as const;

  async transfer(input: PayoutTransferInput): Promise<PayoutTransferResult> {
    validatePayoutDestination(input);
    throw new Error("RazorpayX payouts are not enabled yet — configure RazorpayX keys to go live");
  }
}

/** True only when real RazorpayX credentials are present (reuses razorpay keys). */
export function payoutProviderConfigured(): boolean {
  return Boolean(config.razorpay.keyId && config.razorpay.keySecret);
}

export function getPayoutProvider(): PayoutProvider {
  return payoutProviderConfigured() ? new RazorpayXPayoutProvider() : new SandboxPayoutProvider();
}

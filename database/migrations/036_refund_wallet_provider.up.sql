-- Allow refunds.provider = 'wallet'. When a wallet-paid order is cancelled, the
-- wallet-applied portion is credited straight back to the customer's OG wallet
-- (no gateway involved). We now also write a refunds row for that portion so it
-- shows up in the admin Refund Statement (which reads only the refunds table).
-- That portion has no payment gateway, so its provider is 'wallet'.
DO $$ BEGIN
  ALTER TABLE refunds DROP CONSTRAINT IF EXISTS refunds_provider_check;
  ALTER TABLE refunds ADD CONSTRAINT refunds_provider_check
    CHECK (provider IN ('paytm', 'phonepe', 'razorpay', 'wallet'));
END $$;

-- Backfill: earlier wallet-portion refunds credited the wallet
-- (wallet_transactions, reference_type 'order_wallet_refund') but wrote no
-- refunds row, so they were invisible in the Refund Statement. Add them now.
INSERT INTO refunds (order_id, payment_id, provider, amount_paise, status, reason, created_at)
SELECT wt.reference_id, NULL, 'wallet', wt.amount_paise, 'completed',
       'order cancelled — wallet refund (backfill)', wt.created_at
FROM wallet_transactions wt
WHERE wt.reference_type = 'order_wallet_refund'
  AND NOT EXISTS (
    SELECT 1 FROM refunds rf
    WHERE rf.order_id = wt.reference_id AND rf.provider = 'wallet'
  );

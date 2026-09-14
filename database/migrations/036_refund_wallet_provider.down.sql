-- Remove the wallet-provider refund rows, then narrow the constraint back.
DELETE FROM refunds WHERE provider = 'wallet';
DO $$ BEGIN
  ALTER TABLE refunds DROP CONSTRAINT IF EXISTS refunds_provider_check;
  ALTER TABLE refunds ADD CONSTRAINT refunds_provider_check
    CHECK (provider IN ('paytm', 'phonepe', 'razorpay'));
END $$;

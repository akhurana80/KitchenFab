-- Wallet top-up support. A top-up is a payment with no order: the customer adds
-- real money to their OG Money wallet via card/UPI/bank (sandbox now, live
-- gateway later). To let a payments row exist without an order we:
--   1) make payments.order_id nullable, and
--   2) add payments.purpose to distinguish an 'order' payment from a
--      'wallet_topup'. On a successful top-up payment the wallet is credited
--      (idempotently) with a wallet_transactions row (type 'adjustment',
--      reference_type 'wallet_topup', reference_id = the payment id).
ALTER TABLE payments ALTER COLUMN order_id DROP NOT NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'order';
ALTER TABLE payments ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users(id);

DO $$ BEGIN
  ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_purpose_check;
  ALTER TABLE payments ADD CONSTRAINT payments_purpose_check CHECK (purpose IN ('order', 'wallet_topup'));
  -- An order payment must reference an order; a top-up must reference a user.
  ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_target_check;
  ALTER TABLE payments ADD CONSTRAINT payments_target_check CHECK (
    (purpose = 'order' AND order_id IS NOT NULL)
    OR (purpose = 'wallet_topup' AND user_id IS NOT NULL)
  );
END $$;

CREATE INDEX IF NOT EXISTS payments_user_purpose_idx ON payments (user_id, purpose);

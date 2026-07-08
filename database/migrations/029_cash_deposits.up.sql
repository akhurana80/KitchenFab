-- Cash handed in by drivers, so admin can reconcile cash-on-delivery orders
-- (cash collected on delivered orders) against cash actually deposited.

CREATE TABLE IF NOT EXISTS cash_deposits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id uuid NOT NULL REFERENCES users(id),
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  deposited_at timestamptz NOT NULL DEFAULT now(),
  note text,
  recorded_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cash_deposits_driver ON cash_deposits(driver_id, deposited_at);

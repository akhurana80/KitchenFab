-- Weekly restaurant payouts: one persisted record per (restaurant, weekly cycle)
-- being paid out. The finance service (restaurant-finance.service.ts) already
-- COMPUTES the net amount per cycle; this table records the actual MONEY MOVEMENT
-- and drives it through a payout provider (sandbox now, RazorpayX at go-live).
--
-- Amounts + bank details are SNAPSHOTTED here at run time so a later commission
-- or bank-detail change never rewrites payout history. The unique(restaurant_id,
-- cycle_start) constraint is the safety rail: a cycle can never be double-paid.

CREATE TABLE IF NOT EXISTS restaurant_payouts (
  id                     uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  restaurant_id          uuid NOT NULL REFERENCES restaurants(id),
  cycle_start            date NOT NULL,   -- Monday (IST) of the paid week
  cycle_end              date NOT NULL,   -- Sunday
  payout_date            date NOT NULL,   -- Wednesday after (cycle_start + 9)
  orders_count           integer NOT NULL,
  gross_paise            integer NOT NULL,
  commission_paise       integer NOT NULL,
  convenience_fee_paise  integer NOT NULL,
  gst_on_charges_paise   integer NOT NULL,
  net_paise              integer NOT NULL,  -- amount actually transferred
  -- Destination snapshot (bank details on the restaurant can change later)
  bank_name              text,
  ifsc_code              text,
  account_last4          text,
  status                 text NOT NULL DEFAULT 'pending'
                         CHECK (status IN ('pending','processing','paid','failed')),
  provider               text NOT NULL DEFAULT 'sandbox'
                         CHECK (provider IN ('sandbox','razorpayx')),
  provider_ref           text,              -- UTR / RazorpayX payout id
  failure_reason         text,
  initiated_by           uuid REFERENCES users(id),
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, cycle_start)
);

CREATE INDEX IF NOT EXISTS restaurant_payouts_status_idx ON restaurant_payouts (status);
CREATE INDEX IF NOT EXISTS restaurant_payouts_restaurant_idx ON restaurant_payouts (restaurant_id, cycle_start);

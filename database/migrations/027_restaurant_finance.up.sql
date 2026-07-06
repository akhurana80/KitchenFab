-- Restaurant finance: commission model for weekly payouts + monthly tax invoices.
-- commission_rate is a percent of the order subtotal; convenience_fee_paise is a
-- flat per-order platform fee. Both feed the payout-cycle and invoice endpoints.
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS commission_rate numeric(5,2) NOT NULL DEFAULT 15.00;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS convenience_fee_paise integer NOT NULL DEFAULT 700;
CREATE INDEX IF NOT EXISTS orders_restaurant_status_created_idx ON orders (restaurant_id, status, created_at);

-- Rider tip, restaurant packaging charge, and delivery instructions.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS tip_paise integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS packaging_paise integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_instructions text;
-- Per-restaurant packaging fee added to delivery/pickup orders (itemised at checkout).
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS packaging_charge_paise integer NOT NULL DEFAULT 0;

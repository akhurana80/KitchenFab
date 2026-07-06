-- Persist the per-order GST bifurcation so invoices/reports never have to
-- re-derive it: 5% on the restaurant supply (items + packaging) and 18% on
-- platform services (platform + delivery fees). Matches priceOrder().

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS gst_food_paise integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gst_services_paise integer NOT NULL DEFAULT 0;

-- Backfill: before the split existed, tax_paise was entirely 5% on items,
-- i.e. all food GST. Services GST was not charged, so it stays 0.
UPDATE orders
   SET gst_food_paise = tax_paise
 WHERE tax_paise > 0
   AND gst_food_paise = 0;

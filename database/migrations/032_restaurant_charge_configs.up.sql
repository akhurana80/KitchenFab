-- Per-restaurant, date-ranged charge configuration, maintained by admins from
-- the KREW Charges maintenance screen. The pricing engine resolves the row
-- whose [effective_from, effective_to] window covers today (IST); newest
-- effective_from wins when windows overlap. Value semantics by charge_type:
--   gst_food / gst_services : value_numeric = percent (e.g. 5.00, 18.00)
--   packaging               : value_numeric = paise per order
--   delivery_fee            : value_numeric = paise; threshold_paise = free at/above subtotal
--   platform_fee            : value_numeric = paise; threshold_paise = applies at/above subtotal
CREATE TABLE IF NOT EXISTS restaurant_charge_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  charge_type text NOT NULL CHECK (charge_type IN ('gst_food','gst_services','packaging','delivery_fee','platform_fee')),
  value_numeric numeric(12,2) NOT NULL CHECK (value_numeric >= 0),
  threshold_paise integer CHECK (threshold_paise IS NULL OR threshold_paise >= 0),
  effective_from date NOT NULL DEFAULT current_date,
  effective_to date,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE INDEX IF NOT EXISTS charge_configs_lookup_idx
  ON restaurant_charge_configs (restaurant_id, charge_type, effective_from DESC);

-- Seed every existing restaurant with today's live values (open-ended):
-- GST 5% on food supply, 18% on platform services, packaging from the
-- restaurants column, delivery ₹39 (free ≥ ₹499), platform ₹9 (≥ ₹199).
INSERT INTO restaurant_charge_configs (restaurant_id, charge_type, value_numeric, threshold_paise, effective_from)
SELECT r.id, c.charge_type, c.value_numeric, c.threshold_paise, current_date
FROM restaurants r
CROSS JOIN (VALUES
  ('gst_food',      5.00::numeric,  NULL::integer),
  ('gst_services', 18.00::numeric,  NULL::integer),
  ('delivery_fee', 3900.00::numeric, 49900),
  ('platform_fee',  900.00::numeric, 19900)
) AS c(charge_type, value_numeric, threshold_paise)
WHERE NOT EXISTS (
  SELECT 1 FROM restaurant_charge_configs x
  WHERE x.restaurant_id = r.id AND x.charge_type = c.charge_type
);

INSERT INTO restaurant_charge_configs (restaurant_id, charge_type, value_numeric, threshold_paise, effective_from)
SELECT r.id, 'packaging', r.packaging_charge_paise, NULL, current_date
FROM restaurants r
WHERE NOT EXISTS (
  SELECT 1 FROM restaurant_charge_configs x
  WHERE x.restaurant_id = r.id AND x.charge_type = 'packaging'
);

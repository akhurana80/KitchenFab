ALTER TABLE orders
  DROP COLUMN IF EXISTS gst_food_paise,
  DROP COLUMN IF EXISTS gst_services_paise;

DROP INDEX IF EXISTS orders_restaurant_status_created_idx;
ALTER TABLE restaurants DROP COLUMN IF EXISTS convenience_fee_paise;
ALTER TABLE restaurants DROP COLUMN IF EXISTS commission_rate;

DROP INDEX IF EXISTS users_owner_restaurant_idx;
ALTER TABLE users DROP COLUMN IF EXISTS owner_restaurant_id;
ALTER TABLE restaurants DROP CONSTRAINT IF EXISTS restaurants_delivery_provider_check;
ALTER TABLE restaurants DROP COLUMN IF EXISTS delivery_provider;

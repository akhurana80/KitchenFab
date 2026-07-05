ALTER TABLE users DROP COLUMN IF EXISTS veg_days;
ALTER TABLE users DROP COLUMN IF EXISTS veg_only_restaurants;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_dietary_pref_check;
ALTER TABLE users DROP COLUMN IF EXISTS dietary_pref;

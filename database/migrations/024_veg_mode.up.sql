-- Customer Veg Mode preference (Zomato-style).
--   dietary_pref: 'all' | 'veg' | 'non_veg'  (veg = hide non-veg items)
--   veg_only_restaurants: also restrict discovery to pure-veg restaurants
--   veg_days: NULL/empty = every day; else weekday indices 0=Mon..6=Sun
ALTER TABLE users ADD COLUMN IF NOT EXISTS dietary_pref text NOT NULL DEFAULT 'all';
DO $$ BEGIN
  ALTER TABLE users ADD CONSTRAINT users_dietary_pref_check
    CHECK (dietary_pref IN ('all', 'veg', 'non_veg'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE users ADD COLUMN IF NOT EXISTS veg_only_restaurants boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS veg_days integer[];

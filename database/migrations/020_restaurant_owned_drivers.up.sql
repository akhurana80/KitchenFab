-- Model 1: restaurant-owned drivers + a per-restaurant delivery provider switch.
-- delivery_provider reserves the slot for Pidge (3PL) as a later toggle; for now
-- every restaurant fulfils with its OWN drivers.

ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS delivery_provider text NOT NULL DEFAULT 'own_fleet';
DO $$ BEGIN
  ALTER TABLE restaurants ADD CONSTRAINT restaurants_delivery_provider_check
    CHECK (delivery_provider IN ('own_fleet', 'pidge'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- A driver belongs to at most one restaurant (its owner). NULL = unaffiliated
-- (e.g. legacy shared-pool drivers); set = that restaurant's own rider.
ALTER TABLE users ADD COLUMN IF NOT EXISTS owner_restaurant_id uuid REFERENCES restaurants(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS users_owner_restaurant_idx ON users (owner_restaurant_id) WHERE owner_restaurant_id IS NOT NULL;

-- Dual-gate approval for a restaurant-owned driver: the restaurant owner vouches
-- (owner_approved) AND the platform/super-admin verifies Aadhaar KYC
-- (driver_onboarding.approval_status). The driver can only take orders when BOTH pass.
ALTER TABLE driver_onboarding ADD COLUMN IF NOT EXISTS owner_approved boolean NOT NULL DEFAULT false;
ALTER TABLE driver_onboarding ADD COLUMN IF NOT EXISTS owner_approved_at timestamptz;

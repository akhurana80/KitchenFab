-- Order-level special instructions from the OG checkout ("no onions, ring bell…").
-- Previously sent by the app but dropped by the API; now persisted so the
-- restaurant (KREW app + KREW Web) sees what the customer asked for.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS notes text;

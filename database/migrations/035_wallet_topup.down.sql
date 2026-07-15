DROP INDEX IF EXISTS payments_user_purpose_idx;
DO $$ BEGIN
  ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_target_check;
  ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_purpose_check;
END $$;
ALTER TABLE payments DROP COLUMN IF EXISTS user_id;
ALTER TABLE payments DROP COLUMN IF EXISTS purpose;
-- Note: order_id is left nullable on rollback; re-adding NOT NULL would fail if
-- any top-up rows (order_id null) remain. Delete top-ups first if you must.

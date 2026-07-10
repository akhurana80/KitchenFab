-- Full bank details for restaurant payouts: bank name, IFSC, and the full
-- account number (bank_account_last4 stays as the display-safe derivative,
-- kept in sync by the API whenever the account number changes).
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS bank_name text;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS ifsc_code text;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS bank_account_number text;

-- Wallet credits (refunds/loyalty) applied to an order at checkout. Deducted
-- from wallet_accounts.balance_paise inside the order-create transaction and
-- recorded as a 'debit' wallet_transaction. total_paise remains the full order
-- value; wallet_applied_paise is how much of it the customer paid from wallet.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS wallet_applied_paise integer NOT NULL DEFAULT 0;

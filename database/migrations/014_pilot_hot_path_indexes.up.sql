-- Hot-path indexes for the operations crons and tracking timeline.
-- Zero-cost: runs against our own Postgres. IF NOT EXISTS keeps it idempotent.

-- Auto-cancel + restaurant queue crons filter orders by status.
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status);

-- Auto-cancel cron filters created orders whose accept deadline has passed.
CREATE INDEX IF NOT EXISTS idx_orders_auto_cancel_at ON orders (auto_cancel_at)
  WHERE auto_cancel_at IS NOT NULL;

-- Order detail + activity timeline read history by order.
CREATE INDEX IF NOT EXISTS idx_order_status_history_order_id ON order_status_history (order_id);

-- OTP abuse guards count recent codes per phone.
CREATE INDEX IF NOT EXISTS idx_otp_codes_phone_created_at ON otp_codes (phone, created_at DESC);

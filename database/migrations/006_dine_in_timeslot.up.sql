-- Add scheduled arrival time for dine-in bookings
alter table orders add column if not exists scheduled_at timestamptz;

-- When a time slot is chosen, no-show window is tighter: 30 min after scheduled time
-- (backend handles this logic; column is informational for the restaurant)
comment on column orders.scheduled_at is 'Customer''s intended arrival time for dine-in. NULL means ASAP.';

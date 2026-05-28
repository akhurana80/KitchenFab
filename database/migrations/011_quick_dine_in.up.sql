-- Add quick_dine_in order type to the check constraint
alter table orders drop constraint if exists orders_order_type_check;
alter table orders add constraint orders_order_type_check
  check (order_type in ('delivery', 'pickup', 'dine_in', 'quick_dine_in'));

-- Table number set by customer after QR scan
alter table orders add column if not exists table_number text;

-- UPI VPA stored on user profile for deferred UPI collect charges
alter table users add column if not exists upi_id text;

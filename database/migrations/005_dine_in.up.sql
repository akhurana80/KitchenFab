-- Add new order statuses for dine-in flow
do $$ begin alter type order_status add value if not exists 'table_requested'; exception when others then null; end $$;
do $$ begin alter type order_status add value if not exists 'table_confirmed'; exception when others then null; end $$;
do $$ begin alter type order_status add value if not exists 'deposit_paid';    exception when others then null; end $$;
do $$ begin alter type order_status add value if not exists 'dine_in_arrived'; exception when others then null; end $$;
do $$ begin alter type order_status add value if not exists 'bill_sent';       exception when others then null; end $$;
do $$ begin alter type order_status add value if not exists 'completed';       exception when others then null; end $$;

-- Allow dine_in as an order type
alter table orders drop constraint if exists orders_order_type_check;
alter table orders add constraint orders_order_type_check
  check (order_type in ('delivery', 'pickup', 'dine_in'));

-- Dine-in specific columns
alter table orders add column if not exists party_size              integer;
alter table orders add column if not exists table_confirmed_at      timestamptz;
alter table orders add column if not exists deposit_paid_at         timestamptz;
alter table orders add column if not exists dine_in_arrived_at      timestamptz;
alter table orders add column if not exists no_show_expires_at      timestamptz;
alter table orders add column if not exists bill_sent_at            timestamptz;
alter table orders add column if not exists bill_extra_paise        integer not null default 0;

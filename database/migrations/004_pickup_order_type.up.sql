-- Add on_the_way status to order_status enum
do $$ begin
  alter type order_status add value if not exists 'on_the_way';
exception when others then null;
end $$;

-- Add pickup fields to orders table
alter table orders add column if not exists order_type text not null default 'delivery'
  check (order_type in ('delivery', 'pickup'));
alter table orders add column if not exists on_the_way_at timestamptz;
alter table orders add column if not exists on_the_way_expires_at timestamptz;

-- Make delivery fields optional for pickup orders
alter table orders alter column delivery_address drop not null;
alter table orders alter column delivery_lat drop not null;
alter table orders alter column delivery_lng drop not null;

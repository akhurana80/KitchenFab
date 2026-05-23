-- Loyalty points ledger
create table if not exists loyalty_points (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  points integer not null,
  reason varchar(60) not null,
  reference_id text,
  note text,
  created_at timestamptz default now()
);
create index if not exists loyalty_points_user_idx on loyalty_points(user_id, created_at desc);
-- Prevent double-awarding per reason+reference
create unique index if not exists loyalty_points_order_uniq on loyalty_points(user_id, reason, reference_id) where reason = 'order';
create unique index if not exists loyalty_points_review_uniq on loyalty_points(user_id, reason, reference_id) where reason = 'review';
create unique index if not exists loyalty_points_scan_uniq on loyalty_points(user_id, reason, reference_id) where reason = 'scan';
create unique index if not exists loyalty_points_referral_uniq on loyalty_points(user_id, reason, reference_id) where reason in ('referral_given','referral_received');

-- User loyalty fields
alter table users add column if not exists referral_code varchar(12) unique;
alter table users add column if not exists referred_by uuid references users(id);
alter table users add column if not exists date_of_birth date;
alter table users add column if not exists birthday_claimed_year integer;

-- Auto-generate 8-char referral codes for existing users
update users
set referral_code = upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8))
where referral_code is null;

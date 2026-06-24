-- ============================================================================
-- Pre-existing bad-record cleanup (run after cleanup-restaurants.sql + seed).
--   A. Remove duplicate-phone users so each test phone maps to exactly ONE user
--   B. De-duplicate repeated menu_items inside a restaurant (keep earliest)
--   C. Drop wallet ledger rows that point at deleted orders (no FK protected them)
-- Run: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/seeds/cleanup-baddata.sql
-- ============================================================================
\set ON_ERROR_STOP on
begin;

-- The colliding accounts are referenced by audit_logs (no cascade), so we
-- reassign the redundant/lighter account to a free number rather than delete —
-- the canonical demo account keeps the well-known phone.

-- A1. Redundant secondary fleet admin (Neha Verma 9999000006 is canonical). It
--     originally shared 9999000005 with a driver; move it to a free number so
--     9999000005 resolves uniquely to the driver.
update users set phone = '9999000088', name = coalesce(name, 'Fleet Admin (secondary)')
  where id = '3b17efaa-c96e-4161-8ad1-0161a32df1ad' and role = 'delivery_admin';

-- A2. Stray customer colliding with Demo Super Admin on 9999000004 → free number.
update users set phone = '9999000044'
  where id = '51f37135-09a0-4948-b0a1-4a9171a3a897' and role = 'customer';

-- A3. 9999000001 shared by two customers. Keep the active one (38 orders) as the
--     canonical demo customer; move the lighter account (Priya Sharma) to a free number.
update users set name = coalesce(name, 'Demo Customer')
  where id = '5ac21920-3394-4926-895d-ae6fe287da64';
update users set phone = '9999000077'
  where id = '11111111-1111-4111-8111-111111111111' and phone = '9999000001';

-- B. De-duplicate menu items within a restaurant (identical re-seeded rows).
--    order_items store the item name (no FK to menu_items), so this is safe;
--    variants/option groups cascade with the removed rows.
with ranked as (
  select id, row_number() over (partition by restaurant_id, name order by created_at, id) rn
    from menu_items)
delete from menu_items where id in (select id from ranked where rn > 1);

-- C. Wallet earnings that referenced now-deleted orders (pre-existing orphans).
delete from wallet_transactions w
  where w.reference_type = 'order'
    and not exists (select 1 from orders o where o.id = w.reference_id);

\echo '--- duplicate phones remaining (want 0) ---'
select phone, count(*) from users where phone is not null group by phone having count(*) > 1;
\echo '--- intra-restaurant duplicate items remaining (want 0) ---'
select restaurant_id, name, count(*) from menu_items group by restaurant_id, name having count(*) > 1;

commit;

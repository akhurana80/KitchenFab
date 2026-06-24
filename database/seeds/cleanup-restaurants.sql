-- ============================================================================
-- KitchenFab pilot data cleanup (OG + KREW share one DB: amberkitchen)
--
--  1. Fix bad record: phone 9999000005 was shared by a driver (Deepak Yadav)
--     AND a delivery_admin. Login resolves by phone only (most-recent wins),
--     so the role was ambiguous. Reassign the unnamed delivery_admin to a free
--     number (Neha Verma 9999000006 remains the canonical fleet admin).
--  2. Remove every restaurant EXCEPT the four keepers, deleting their full
--     order graph first so no orphan/dangling rows remain.
--
-- Keepers: Chik Chow, Pizza Hut - Ghaziabad, Burger King - Ghaziabad, Tandoor Point
-- Run:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/seeds/cleanup-restaurants.sql
-- ============================================================================
\set ON_ERROR_STOP on
begin;

-- ── 1. De-dupe the shared phone 9999000005 ──────────────────────────────────
update users
   set phone = '9999000007',
       name  = coalesce(name, 'Fleet Admin (secondary)')
 where phone = '9999000005'
   and role  = 'delivery_admin';

-- ── 2. Resolve target restaurants (everything that is NOT a keeper) ──────────
create temp table _del_restaurants on commit drop as
  select id from restaurants
   where name not in ('Chik Chow', 'Pizza Hut - Ghaziabad',
                      'Burger King - Ghaziabad', 'Tandoor Point');

create temp table _del_orders on commit drop as
  select id from orders where restaurant_id in (select id from _del_restaurants);

-- ── 3. Tear down the order graph (FKs into orders are NO ACTION) ─────────────
delete from refunds          where order_id in (select id from _del_orders);
delete from payments         where order_id in (select id from _del_orders);
delete from driver_earnings  where order_id in (select id from _del_orders);
delete from driver_locations where order_id in (select id from _del_orders);
delete from restaurant_reviews
      where order_id in (select id from _del_orders)
         or restaurant_id in (select id from _del_restaurants);
-- keep support tickets (may belong to a retained customer) but unlink dead orders
update support_tickets set order_id = null
      where order_id in (select id from _del_orders);
-- wallet ledger rows that referenced these orders (no FK) → remove dangling refs
delete from wallet_transactions
      where reference_id in (select id from _del_orders);

-- order_items, order_status_history, eta_prediction_events cascade on order delete
delete from orders where id in (select id from _del_orders);

-- menu_items (+ option groups/options/variants/prices), restaurant_favorites,
-- and any remaining restaurant_reviews cascade on restaurant delete
delete from restaurants where id in (select id from _del_restaurants);

-- ── 4. Report ───────────────────────────────────────────────────────────────
\echo '--- restaurants remaining ---'
select name, (select count(*) from menu_items mi where mi.restaurant_id = r.id) as items
  from restaurants r order by name;

commit;

# Onboarding New Restaurant — Add a Restaurant + Menu from its Printed Menu

## Purpose

Repeatable runbook to onboard **any** new restaurant into the KitchenFab pilot from
its printed menu (photos or PDF): transcribe the menu, seed the restaurant + items +
price variants, create a restaurant-owner login, and leave the database with **zero
orphan/bad records** so it shows up immediately in OG and KREW.

**Invocation:** `/onboarding-new-restaurant`

Give me the menu image(s)/PDF and the restaurant name (+ address/phone if known). I run
every step below and report counts back. OG (customer) and KREW (driver/restaurant)
share **one** backend + database (`amberkitchen`), so onboarding once serves both apps.

---

## Ground truth (don't re-derive)

- **DB:** `DATABASE_URL` in `backend/.env` → `postgres://…@localhost:5432/amberkitchen`. Single shared DB.
- **Approval gate:** OG only lists restaurants with `approval_status='approved'` AND `is_active=true`.
  Seed new pilot restaurants as `onboarding_status='approved', approval_status='approved'` so they appear without a separate approval step (or leave `pending` and approve via Super Admin in KREW Web to test that path).
- **Owner login:** each restaurant needs a `users` row with `role='restaurant'`; the customer/KREW
  login resolves a user **by phone only** (most-recent wins), so **every phone must be unique to one user**.
- **Owner phone convention:** pilot restaurant owners use `9111000001`+ (Chik Chow `…001`,
  Singh Ji `…002`, Sai Rasoi `…003`, Ramu Dosa `…004`). Pick the next free number.
- **Pricing model (`menu_item_variants`):** when an item has variants, the **default** variant's
  `base_price_paise` overrides `menu_items.price_paise`. Model menu columns as variants:
  - `Half / Full`  → variants `[Half(default), Full]`, item price = Half ("from" price).
  - `1 pc / 2 pc`  → variants `[1 pc(default), 2 pc]`.
  - single price   → **no** variant, `price_paise` = that price.
  - Pizza/burger style add-ons → `menu_item_option_groups` + `menu_item_options` (+ size-priced
    `menu_item_option_prices`); see `database/seeds/seed-pizzahut-burgerking.mjs` for the full pattern.
- **Money:** all prices are **paise** (₹1 = 100). Helper `P(rupees) = round(rupees*100)`.
- **Veg:** for pure-veg restaurants set `is_veg=true`, `dietary=['veg']`. Leave `photo_url` NULL —
  food photos are handled separately by `/menu-photos-agent`, not from the price-list image.

---

## The reusable seeder

Add the new restaurant as another `async function` in
**`database/seeds/seed-pilot-restaurants.mjs`** and call it from `main()`. The file already
exposes the helpers you need — reuse them, don't reinvent:

- `ownerId(phone, name)` — find-or-create the restaurant-owner user (idempotent).
- `mkRestaurant({name, owner, address, cuisine, lat, lng, phone})` — deletes by name then inserts
  (cascade-clean, idempotent), approved + active.
- `addItem(rest, name, {half, full, veg, cuisine, section, variants})` — one item; builds variants per the rules above.
- `loadHalfFull(rest, section, cuisine, rows)` — rows are `[name, half, full]` or `[name, fullOnly]`.
- `loadFlat(rest, section, cuisine, rows)` — rows are `[name, price]` (single price).

Transcription rules: keep the section headings from the menu as the `section` arg (stored in
`menu_items.description` and used as the cuisine grouping). Copy item names verbatim. When a
column shows `-----` for Half, treat it as full-only (single price). Double-check every price
against the image before running.

Run it (idempotent — safe to re-run):

```bash
cd backend && node -r dotenv/config ../database/seeds/seed-pilot-restaurants.mjs
```

---

## Step-by-step

1. **Transcribe** each menu image/PDF into section → `[name, half, full]` / `[name, price]` rows.
   Read prices carefully; flag anything illegible instead of guessing.
2. **Pick a free owner phone** (`9111000001`+). Verify it's unused:
   `select phone from users where phone = '<phone>';`
3. **Add a `<restaurant>()` function** in `seed-pilot-restaurants.mjs` (copy `saiRasoi()` as a
   template), wire it into `main()`'s `ids` map.
4. **Run the seeder** (above). Confirm the printed item count matches what you transcribed.
5. **Run the orphan/bad-record scan** (below). It must come back all-zero.
6. **If login accounts changed**, regenerate the tester PDF so the accounts table stays correct:
   `python3 docs/pdf/test_plan.py` → `docs/kitchenfab-test-plan.pdf`.
7. **Report**: restaurant name, owner phone, item count, variant count, and "0 orphans".

---

## Orphan / bad-record scan (must be all zero)

The pilot DB must never carry orphans or duplicate-phone users. Run after every onboarding:

```bash
psql "$DATABASE_URL" <<'SQL'
select 'menu_items w/o restaurant' k, count(*) v from menu_items mi left join restaurants r on r.id=mi.restaurant_id where r.id is null
union all select 'variants w/o item', count(*) from menu_item_variants v left join menu_items mi on mi.id=v.menu_item_id where mi.id is null
union all select 'option_groups w/o item', count(*) from menu_item_option_groups g left join menu_items mi on mi.id=g.menu_item_id where mi.id is null
union all select 'options w/o group', count(*) from menu_item_options o left join menu_item_option_groups g on g.id=o.group_id where g.id is null
union all select 'orders w/o restaurant', count(*) from orders o left join restaurants r on r.id=o.restaurant_id where r.id is null
union all select 'intra-rest dup items', count(*) from (select 1 from menu_items group by restaurant_id, name having count(*)>1) d
union all select 'duplicate phones', count(*) from (select phone from users where phone is not null group by phone having count(*)>1) d
union all select 'menu_items bad price', count(*) from menu_items where price_paise is null or price_paise<0
union all select 'restaurants w/o owner', count(*) from restaurants where owner_id is null;
SQL
```

If any row is non-zero, fix it before declaring done. For a fuller sweep (orders graph,
payments, wallet, reviews, favorites) see `database/seeds/cleanup-baddata.sql`, which also
documents how to de-duplicate re-seeded menu rows and reassign colliding phone numbers.

---

## Removing a restaurant cleanly

`orders` → `restaurants` is `NO ACTION` (not cascade), and several tables reference `orders`
with `NO ACTION` (`payments`, `refunds`, `driver_earnings`, `driver_locations`,
`restaurant_reviews.order_id`, `support_tickets.order_id`, plus loose `wallet_transactions.reference_id`).
So you must tear down the order graph **before** deleting the restaurant. Use
**`database/seeds/cleanup-restaurants.sql`** as the template (transactional, keeps a name
allow-list, reports remaining restaurants). Never `delete from restaurants` without it.

---

## Artifacts in the repo

- `database/seeds/seed-pilot-restaurants.mjs` — the reusable seeder (extend this).
- `database/seeds/cleanup-restaurants.sql` — safe restaurant + order-graph removal.
- `database/seeds/cleanup-baddata.sql` — de-dupe menu items + phones, drop dangling refs.
- `database/seeds/seed-pizzahut-burgerking.mjs` — full customization (option groups / size pricing) reference.
- `docs/pdf/test_plan.py` → `docs/kitchenfab-test-plan.pdf` — tester accounts + E2E test cases; regenerate when accounts change.

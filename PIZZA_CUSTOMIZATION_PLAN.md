# Menu Customization System — Pizza & Burger (OG + KREW)

Goal: reproduce the rich ordering experience in the competitor screenshots —
option groups (required/optional), priced add-ons, size/crust/style variants,
combos, "Most Ordered" tags, per-option veg dots & photos, cooking requests,
and the full filter/sort sheet — across the **OG** customer app, the **KREW**
restaurant/driver apps, and the backend.

Source of truth for the target UX: the Pizza & Burger screenshots (Zomato-style).

---

## What exists today (baseline)
- `menu_items` is **flat**: name, description, price_paise, photo_url, is_veg, cuisine_type, is_available, rating.
- `order_items.modifiers jsonb` **already exists** → selected options can be stored on an order with NO schema change.
- No option groups, variants, add-ons, combos, or rich filters anywhere.

## Core idea — everything is an "option group"
A pizza, a burger combo, toppings, crust, dips, drinks all map to one model:
- **Required single-select** (min 1, max 1) → Size, Crust, Drink, Ketchup → radio buttons.
- **Optional multi-select w/ cap** (min 0, max N) → toppings, dips, add-ons → checkboxes, +price each.
- **Variants** (size/crust/style) = required single-select groups that adjust price.
- **Combo** = a menu_item (`is_combo=true`) whose required groups are its included choices; combo discount lives in the item's base price.

---

## Phase 1 — Schema (migration 015)  ← THIS PHASE
- `menu_item_option_groups(id, menu_item_id, name, min_select, max_select, is_required, sort_order)`
- `menu_item_options(id, group_id, name, price_delta_paise, is_veg, is_default, is_most_ordered, photo_url, is_available, sort_order)`
- `menu_items` filter attributes: `dietary text[]`, `size_label`, `crust`, `style`, `toppings text[]`, `is_combo`.
- Order storage: reuse `order_items.modifiers jsonb` (no change).

## Size-aware pricing decision (migration 016) — Zomato-like ✓
Validated against Zomato's POS/menu-integration docs, Toast Menus API, and Petpooja:
the industry pattern is **size variants + size-dependent option pricing** (same topping
costs more on a larger size). Implemented:
- `menu_item_variants(menu_item_id, name, base_price_paise, is_default, …)` — e.g. 7" / Medium / Large; chosen variant's base price overrides `menu_items.price_paise`.
- `menu_item_option_prices(option_id, variant_id, price_delta_paise)` — per-(option,size) matrix; absent row falls back to `menu_item_options.price_delta_paise`.
- `menu_item_options.max_qty` — per-option quantity cap (Zomato `maxSelectionsPerItem`).
Crust/style/toppings remain option groups whose deltas may vary by size via the matrix.

## Phase 2 — Backend API  ← DATA LAYER + CRUD DONE
- ✅ `attachCustomization()` service ([backend/src/services/menu-customization.service.ts]) — batches variants + option groups + options + size-price matrix onto menu items.
- ✅ Restaurant menu GET (`GET /restaurants/:id/menu`) now returns each item with nested `variants[]` and `optionGroups[].options[]` (options carry `pricesByVariant`). OG can render the selection UI from this.
- ✅ Editor CRUD (restaurant/admin gated): create/delete variants, option groups, options; `PUT /restaurants/menu/options/:optionId/prices` sets the size-price matrix.
- Combos: sub-choices are options with `price_delta_paise = 0` (free/included) or `> 0` (upsell) — priced sub-choices supported.
- ✅ **Server-authoritative repricing (DONE).** Order create now reprices any line carrying `menuItemId`/`variantId`/`optionIds`: base = variant (or item) price + size-aware option deltas from the DB, with group-rule validation (required/min/max). Cooking notes preserved. Lines without IDs (reorder/dine-in/legacy) pass through unchanged. OG sends the IDs from the customization sheet. Verified: Large pizza + Cheese Burst + Paneer = ₹619 computed server-side from size-specific prices.
- TODO: extend the import endpoint so the onboarding script can seed groups/options/variants per item.

## Phase 3 — OG customer UI  ← DONE
- ✅ `ItemCustomizationSheet` ([apps/mobile-customer/src/components/ItemCustomizationSheet.tsx]) — size variant selector, required single-select (radios), optional multi-select with cap (checkboxes), size-aware live price, veg dots, "Most Ordered" badge, cooking-request box + quick chips, qty stepper.
- ✅ RestaurantDetailScreen opens the sheet for items with variants/optionGroups; flat items keep the simple stepper.
- ✅ CartContext: lines carry `modifiers[]` + composite `lineKey` (different customizations = separate lines; identical stack). `cartLineUnitPaise` helper.
- ✅ Checkout sends `modifiers` to the backend (which sums deltas onto base); dine-in select-food folds deltas into unit price. Cart shows modifier summary per line.
- ✅ Demo seeded: "Golden Corn Pizza (Demo)" on Chik Chow — 3 sizes, Crust (req), Extra Toppings (size-priced), Add-on dips.
- Typechecks clean; 22/22 cart unit tests pass.

## Phase 4 — KREW restaurant menu editor  ← DONE (additive, not a rebuild)
- ✅ "Customize" button added to each item card in the existing web-krew MenuScreen (the flat name/price/photo editor is unchanged).
- ✅ `CustomizationModal`: add/delete **sizes** (variants), **option groups** (name, required, max-select), and **options** (name, +price, veg, most-ordered). Re-fetches menu after each change.
- ✅ web-krew API: `put` helper + addVariant/deleteVariant/addOptionGroup/deleteOptionGroup/addOption/deleteOption/setOptionPrices.
- Typechecks + production build pass.
- Refinement (Phase 4.1): per-size option price *editing* UI (the size-price matrix). The schema + API (`setOptionPrices`) + OG rendering already support it; the editor currently sets a flat per-option price. Matrix editing UI to follow.

## Phase 5 — Filter & sort sheet (OG)  ← DONE
- ✅ `FilterSheet` ([apps/mobile-customer/src/components/FilterSheet.tsx]) — Dish Price buckets, Dietary (Veg/Jain/Vegan/Healthy/Non-Veg), Size, Crust, Style, Toppings (multi). Chip-based; "Clear All" / "Show results".
- ✅ HomeScreen: "Filters" button (with active-count badge) opens the sheet; search fires on query OR active filters; results reflect the facets.
- ✅ Backend `/restaurants/search` extended (additive): `minPricePaise`, `dietary` (matches `menu_items.dietary[]`), `size`, `crust`, `style`, `toppings` (csv → array overlap). SQL validated.
- ✅ OG `searchRestaurants` API passes the new params.
- Facet values are a fixed list matching the screenshots; facet *images* (competitor shows thumbnails) are omitted for v1.

---

## Mapping screenshots → model
| Screenshot | Model |
|---|---|
| "Drink — Required, select 1" | group min1/max1 required |
| "Add On — select up to 5" | group min0/max5 |
| Extra Cheese +₹60, toppings +₹30 | option.price_delta_paise |
| "Golden Corn Pizza [7"]", Pan/Cheese-Burst | size/crust as required groups + item attrs |
| McAloo Meal ₹243→₹121.50 | is_combo item, base price = combo price, required Drink/Ketchup groups |
| "Most Ordered", veg dot | option.is_most_ordered, option.is_veg |
| Cooking request + chips | order_items.modifiers note + UI chips |
| Filter sheet (price/dietary/size/crust/style/toppings) | menu_items attrs + filter query |

## Notes
- Onboarding (chikchow-style script) will seed groups/options once Phase 2 lands, so Pizza/Burger partners get full menus without manual UI entry.
- Option/topping/crust/style images use the R2 pipeline already built (`storage.service.ts`).
- Not required for the FNF pilot to function (flat items + cooking notes work today); this is the public-launch experience layer.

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

## Phase 2 — Backend API
- CRUD: `POST/PATCH/DELETE /restaurants/:id/menu/:itemId/option-groups` and `.../options`.
- Menu GET returns each item with nested `optionGroups[].options[]`.
- **Order create validation + pricing**: validate selections against each group's min/max/required; recompute `price_paise` = base + Σ option deltas; persist chosen options into `order_items.modifiers`.
- Extend the import endpoint so the onboarding script can seed groups/options per item.

## Phase 3 — OG customer UI (RestaurantDetailScreen → item sheet)
- Item detail sheet renders groups: radios (required single), checkboxes with max cap (optional multi), per-option price delta, veg dot, "Most Ordered" badge, optional option photo.
- Live total recompute; "Add item – ₹X" reflects selections.
- Cooking-request box (100 char) + quick chips (No onion/garlic, No chilli, …).
- Cart line carries selected options → sent as `modifiers`.

## Phase 4 — KREW restaurant menu editor
- Per item: add/edit/reorder option groups (name, required, min/max) and options (name, +price, veg, most-ordered, photo via R2, availability).
- Combo builder: mark item as combo, attach required choice groups, set combo price.
- This is the biggest lift; gate non-essential bits behind Phase 5.

## Phase 5 — Filter & sort sheet (OG)
- Filter by: Dish Price buckets, Dietary (Veg/Jain/Vegan/Healthy/Non-Veg), Size, Crust, Style, Toppings (with images), Cheese.
- Backed by the `menu_items` attribute columns from Phase 1 + a filter query param on menu GET.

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

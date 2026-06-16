-- Phase 2 (size-aware pricing) for pizza/burger customization, Zomato-like.
-- Adds size variants and a per-(option,variant) price matrix so the same topping
-- can cost different amounts on different sizes. Idempotent (IF NOT EXISTS).

-- Size (or other base) variants for an item: 7", Medium, Large, etc.
-- When an item has variants, the chosen variant's base_price_paise overrides
-- menu_items.price_paise. Items with no variants keep using menu_items.price_paise.
CREATE TABLE IF NOT EXISTS menu_item_variants (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  menu_item_id uuid NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  name text NOT NULL,                         -- e.g. '7"', 'Medium', 'Large'
  base_price_paise integer NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  is_available boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mi_variants_item ON menu_item_variants (menu_item_id);

-- Size-dependent option pricing: the delta for an option under a specific variant.
-- If no row exists for (option, variant), fall back to menu_item_options.price_delta_paise.
CREATE TABLE IF NOT EXISTS menu_item_option_prices (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  option_id uuid NOT NULL REFERENCES menu_item_options(id) ON DELETE CASCADE,
  variant_id uuid NOT NULL REFERENCES menu_item_variants(id) ON DELETE CASCADE,
  price_delta_paise integer NOT NULL DEFAULT 0,
  UNIQUE (option_id, variant_id)
);
CREATE INDEX IF NOT EXISTS idx_mi_option_prices_option ON menu_item_option_prices (option_id);

-- Per-option quantity cap (Zomato maxSelectionsPerItem), e.g. max 2x Extra Cheese.
ALTER TABLE menu_item_options ADD COLUMN IF NOT EXISTS max_qty integer NOT NULL DEFAULT 1;

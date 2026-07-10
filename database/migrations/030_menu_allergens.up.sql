-- Per-dish allergen tags (e.g. ['nuts','dairy','gluten']). Optional: rendered
-- only when a restaurant supplies real data; never inferred/guessed, since a
-- wrong allergen tag is a safety risk. Empty array = "no allergen info".
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS allergens text[] NOT NULL DEFAULT '{}';

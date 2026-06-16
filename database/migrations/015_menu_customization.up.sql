-- Menu customization for Pizza/Burger: option groups, options, item attributes.
-- Idempotent (IF NOT EXISTS). Selected options are stored at order time in the
-- existing order_items.modifiers jsonb column (no change needed there).

-- Option groups attached to a menu item (e.g. Size, Crust, Add On, Drink, Ketchup).
CREATE TABLE IF NOT EXISTS menu_item_option_groups (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  menu_item_id uuid NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  name text NOT NULL,
  min_select integer NOT NULL DEFAULT 0,
  max_select integer NOT NULL DEFAULT 1,
  is_required boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mi_option_groups_item ON menu_item_option_groups (menu_item_id);

-- Options within a group (e.g. Thin Crust, Extra Cheese +60, Small Coke, Paneer +30).
CREATE TABLE IF NOT EXISTS menu_item_options (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  group_id uuid NOT NULL REFERENCES menu_item_option_groups(id) ON DELETE CASCADE,
  name text NOT NULL,
  price_delta_paise integer NOT NULL DEFAULT 0,
  is_veg boolean,
  is_default boolean NOT NULL DEFAULT false,
  is_most_ordered boolean NOT NULL DEFAULT false,
  photo_url text,
  is_available boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mi_options_group ON menu_item_options (group_id);

-- Filter/attribute columns on menu_items for the OG filter & sort sheet.
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS dietary text[];     -- {veg,jain,vegan,healthy,non_veg}
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS size_label text;    -- Regular/Medium/Large/XL/7"
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS crust text;         -- Thin/Pan/Cheese Burst/Stuffed...
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS style text;         -- Margherita/Farmhouse/Garden...
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS toppings text[];    -- {paneer,onion,corn,capsicum,...}
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS is_combo boolean NOT NULL DEFAULT false;

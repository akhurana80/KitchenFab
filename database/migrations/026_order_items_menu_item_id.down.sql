DROP INDEX IF EXISTS order_items_menu_item_id_idx;
ALTER TABLE order_items DROP COLUMN IF EXISTS menu_item_id;

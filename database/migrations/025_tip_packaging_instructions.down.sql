ALTER TABLE restaurants DROP COLUMN IF EXISTS packaging_charge_paise;
ALTER TABLE orders DROP COLUMN IF EXISTS delivery_instructions;
ALTER TABLE orders DROP COLUMN IF EXISTS packaging_paise;
ALTER TABLE orders DROP COLUMN IF EXISTS tip_paise;

-- A second saved delivery address on the profile (e.g. Home + Work).
ALTER TABLE users ADD COLUMN IF NOT EXISTS alternate_address text;

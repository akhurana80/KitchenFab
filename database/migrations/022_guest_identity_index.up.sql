-- Guests are excluded from the identity uniqueness constraint so that (a) many
-- anonymous guests can coexist and (b) a guest carrying a phone that also
-- belongs to a real account never collides with / hijacks that account.
-- Real (non-guest) accounts keep their unique (phone, email) identity.
DROP INDEX IF EXISTS users_identity_uidx;
CREATE UNIQUE INDEX IF NOT EXISTS users_identity_uidx
  ON users ((coalesce(phone, '')), (coalesce(email, '')))
  WHERE is_guest = false;

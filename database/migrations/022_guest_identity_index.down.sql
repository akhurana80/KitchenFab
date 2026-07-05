DROP INDEX IF EXISTS users_identity_uidx;
CREATE UNIQUE INDEX IF NOT EXISTS users_identity_uidx
  ON users ((coalesce(phone, '')), (coalesce(email, '')));

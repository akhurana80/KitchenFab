-- Customer "favourite restaurants" — a heart/save list per user.
-- Server-side so it survives logout/login and syncs across devices.
-- Idempotent (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS restaurant_favorites (
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id uuid NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, restaurant_id)
);

-- List "my favourites" (by user) and "who favourited this restaurant" (by restaurant).
CREATE INDEX IF NOT EXISTS idx_restaurant_favorites_user ON restaurant_favorites (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_restaurant_favorites_restaurant ON restaurant_favorites (restaurant_id);

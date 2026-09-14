import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../auth";
import { query } from "../db";
import { serviceAreaClause } from "../services/service-area";

export const favoritesRoutes = Router();

favoritesRoutes.use(requireAuth);

function routeParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value ?? "";
}

// Same lightweight ETA heuristic the trending feed uses, kept local so the
// favourites cards render identically to the home list.
function etaMinutes(distanceKm: number, activeOrders: number) {
  const base = 12 + distanceKm * 4 + activeOrders * 1.5;
  return Math.max(10, Math.round(base));
}

// GET /favorites — the customer's saved restaurants, newest first.
// Returns the same card shape as /restaurants/trending so the OG RestaurantCard
// can render them directly. lat/lng optional (for the distance chip).
favoritesRoutes.get("/", async (req, res, next) => {
  try {
    const { lat, lng } = z
      .object({ lat: z.coerce.number().optional(), lng: z.coerce.number().optional() })
      .parse(req.query);

    const result = await query(
      `with menu_stats as (
         select restaurant_id,
                avg(rating) as avg_menu_rating,
                min(price_paise) as starting_price_paise,
                max(photo_url) filter (where photo_url is not null) as photo_url
         from menu_items
         where is_available = true
         group by restaurant_id
       ),
       active_stats as (
         select restaurant_id,
                count(*) filter (where status in ('created','accepted','preparing','ready','picked_up','out_for_delivery')) as active_orders
         from orders
         group by restaurant_id
       )
       select r.id,
              r.name,
              r.address,
              r.cuisine_type,
              r.lat,
              r.lng,
              r.supports_delivery,
              r.supports_pickup,
              r.supports_dine_in,
              r.supports_quick_dine_in,
              round(coalesce(ms.avg_menu_rating, 0), 2) as rating,
              ms.starting_price_paise,
              ms.photo_url,
              coalesce(a.active_orders, 0)::integer as active_orders,
              case
                when $2::numeric is null or $3::numeric is null or r.lat is null or r.lng is null then null
                else (sqrt(power((r.lat - $2::numeric), 2) + power((r.lng - $3::numeric), 2)) * 111)
              end as distance_km
       from restaurant_favorites f
       join restaurants r on r.id = f.restaurant_id
       left join menu_stats ms on ms.restaurant_id = r.id
       left join active_stats a on a.restaurant_id = r.id
       where f.user_id = $1
         ${serviceAreaClause("r")}
       order by f.created_at desc`,
      [req.user!.id, lat ?? null, lng ?? null]
    );

    res.json(
      result.rows.map(row => ({
        ...row,
        predicted_eta_minutes: etaMinutes(Number(row.distance_km ?? 4), Number(row.active_orders ?? 0)),
      }))
    );
  } catch (error) {
    next(error);
  }
});

// PUT /favorites/:restaurantId — add to favourites (idempotent).
favoritesRoutes.put("/:restaurantId", async (req, res, next) => {
  try {
    const restaurantId = routeParam(req.params.restaurantId);
    if (!z.string().uuid().safeParse(restaurantId).success) {
      return res.status(400).json({ error: "Invalid restaurant id" });
    }
    const exists = await query("select 1 from restaurants where id = $1", [restaurantId]);
    if (!exists.rows[0]) {
      return res.status(404).json({ error: "Restaurant not found" });
    }
    await query(
      `insert into restaurant_favorites (user_id, restaurant_id)
       values ($1, $2)
       on conflict (user_id, restaurant_id) do nothing`,
      [req.user!.id, restaurantId]
    );
    res.json({ favorited: true });
  } catch (error) {
    next(error);
  }
});

// DELETE /favorites/:restaurantId — remove from favourites (idempotent).
favoritesRoutes.delete("/:restaurantId", async (req, res, next) => {
  try {
    const restaurantId = routeParam(req.params.restaurantId);
    await query("delete from restaurant_favorites where user_id = $1 and restaurant_id = $2", [
      req.user!.id,
      restaurantId,
    ]);
    res.json({ favorited: false });
  } catch (error) {
    next(error);
  }
});

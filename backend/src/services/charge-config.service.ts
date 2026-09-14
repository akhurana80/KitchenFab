import { query } from "../db";
import { todayIST } from "./restaurant-finance.service";

/**
 * Per-restaurant, date-ranged charge configuration. Admins maintain rows from
 * the KREW Charges screen; the pricing engine resolves whichever row's
 * [effective_from, effective_to] window covers today (IST) — newest
 * effective_from wins on overlap. Restaurants with no row for a charge type
 * fall back to the platform defaults below (which mirror the pre-config
 * hardcoded pricing, so behaviour is unchanged until an admin edits).
 */

export type ChargeType = "gst_food" | "gst_services" | "packaging" | "delivery_fee" | "platform_fee";

export type ResolvedCharges = {
  gstFoodPercent: number;          // % on items + packaging (Section 9(5))
  gstServicesPercent: number;      // % on platform + delivery fees
  packagingPaise: number;          // flat per order (delivery/pickup)
  deliveryFeePaise: number;        // flat, waived at/above the threshold
  deliveryFreeAbovePaise: number | null;
  platformFeePaise: number;        // flat, applies at/above the threshold
  platformMinPaise: number | null;
};

export const DEFAULT_CHARGES: ResolvedCharges = {
  gstFoodPercent: 5,
  gstServicesPercent: 18,
  packagingPaise: 0,
  deliveryFeePaise: 3900,
  deliveryFreeAbovePaise: 49900,
  platformFeePaise: 900,
  platformMinPaise: 19900,
};

type ConfigRow = { charge_type: ChargeType; value_numeric: string; threshold_paise: number | null };

/** Effective charges for a restaurant on a given IST date (default today). */
export async function resolveCharges(restaurantId: string, onDate?: string): Promise<ResolvedCharges> {
  const date = onDate ?? todayIST();
  const rows = await query<ConfigRow>(
    `select distinct on (charge_type) charge_type, value_numeric, threshold_paise
     from restaurant_charge_configs
     where restaurant_id = $1
       and effective_from <= $2::date
       and (effective_to is null or effective_to >= $2::date)
     order by charge_type, effective_from desc, created_at desc`,
    [restaurantId, date]
  );

  // Packaging default comes from the legacy restaurants column so restaurants
  // onboarded before/without configs keep their existing packaging charge.
  const legacy = await query<{ packaging_charge_paise: number }>(
    "select packaging_charge_paise from restaurants where id = $1",
    [restaurantId]
  );

  const resolved: ResolvedCharges = {
    ...DEFAULT_CHARGES,
    packagingPaise: Number(legacy.rows[0]?.packaging_charge_paise ?? 0),
  };
  for (const r of rows.rows) {
    const v = Number(r.value_numeric);
    switch (r.charge_type) {
      case "gst_food": resolved.gstFoodPercent = v; break;
      case "gst_services": resolved.gstServicesPercent = v; break;
      case "packaging": resolved.packagingPaise = Math.round(v); break;
      case "delivery_fee":
        resolved.deliveryFeePaise = Math.round(v);
        resolved.deliveryFreeAbovePaise = r.threshold_paise;
        break;
      case "platform_fee":
        resolved.platformFeePaise = Math.round(v);
        resolved.platformMinPaise = r.threshold_paise;
        break;
    }
  }
  return resolved;
}

/** Full config history for a restaurant (admin maintenance screen). */
export async function listChargeConfigs(restaurantId: string) {
  const rows = await query(
    `select c.id, c.charge_type, c.value_numeric, c.threshold_paise,
            c.effective_from::text, c.effective_to::text, c.created_at,
            u.name as created_by_name, u.phone as created_by_phone
     from restaurant_charge_configs c
     left join users u on u.id = c.created_by
     where c.restaurant_id = $1
     order by c.charge_type, c.effective_from desc, c.created_at desc`,
    [restaurantId]
  );
  return rows.rows;
}

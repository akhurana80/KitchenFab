import { query } from "../db";

// Nested customization for a menu item: size variants + option groups (each with
// options that may carry a size-dependent price via the option-price matrix).

export type Variant = {
  id: string;
  name: string;
  basePricePaise: number;
  isDefault: boolean;
  isAvailable: boolean;
  sortOrder: number;
};

export type MenuOption = {
  id: string;
  name: string;
  priceDeltaPaise: number;            // default delta when no per-variant price set
  isVeg: boolean | null;
  isDefault: boolean;
  isMostOrdered: boolean;
  photoUrl: string | null;
  isAvailable: boolean;
  maxQty: number;
  sortOrder: number;
  pricesByVariant: Record<string, number>; // variantId -> priceDeltaPaise (size-dependent)
};

export type OptionGroup = {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  isRequired: boolean;
  sortOrder: number;
  options: MenuOption[];
};

export type Customization = { variants: Variant[]; optionGroups: OptionGroup[] };

/**
 * Attach `variants` and `optionGroups` to each menu item row (keyed by `id`),
 * in a fixed number of batched queries regardless of item count.
 */
export async function attachCustomization<T extends { id: string }>(
  items: T[]
): Promise<(T & Customization)[]> {
  if (items.length === 0) return [];
  const ids = items.map(i => i.id);

  const [variantsRes, groupsRes, optionsRes, pricesRes] = await Promise.all([
    query<any>(
      `select id, menu_item_id, name, base_price_paise, is_default, is_available, sort_order
       from menu_item_variants where menu_item_id = any($1::uuid[])
       order by sort_order, created_at`,
      [ids]
    ),
    query<any>(
      `select id, menu_item_id, name, min_select, max_select, is_required, sort_order
       from menu_item_option_groups where menu_item_id = any($1::uuid[])
       order by sort_order, created_at`,
      [ids]
    ),
    query<any>(
      `select o.id, o.group_id, o.name, o.price_delta_paise, o.is_veg, o.is_default,
              o.is_most_ordered, o.photo_url, o.is_available, o.max_qty, o.sort_order
       from menu_item_options o
       join menu_item_option_groups g on g.id = o.group_id
       where g.menu_item_id = any($1::uuid[])
       order by o.sort_order, o.created_at`,
      [ids]
    ),
    query<any>(
      `select p.option_id, p.variant_id, p.price_delta_paise
       from menu_item_option_prices p
       join menu_item_options o on o.id = p.option_id
       join menu_item_option_groups g on g.id = o.group_id
       where g.menu_item_id = any($1::uuid[])`,
      [ids]
    ),
  ]);

  // option_id -> { variant_id -> delta }
  const pricesByOption = new Map<string, Record<string, number>>();
  for (const p of pricesRes.rows) {
    const m = pricesByOption.get(p.option_id) ?? {};
    m[p.variant_id] = Number(p.price_delta_paise);
    pricesByOption.set(p.option_id, m);
  }

  // group_id -> options
  const optionsByGroup = new Map<string, MenuOption[]>();
  for (const o of optionsRes.rows) {
    const list = optionsByGroup.get(o.group_id) ?? [];
    list.push({
      id: o.id,
      name: o.name,
      priceDeltaPaise: Number(o.price_delta_paise),
      isVeg: o.is_veg,
      isDefault: o.is_default,
      isMostOrdered: o.is_most_ordered,
      photoUrl: o.photo_url,
      isAvailable: o.is_available,
      maxQty: Number(o.max_qty),
      sortOrder: Number(o.sort_order),
      pricesByVariant: pricesByOption.get(o.id) ?? {},
    });
    optionsByGroup.set(o.group_id, list);
  }

  // menu_item_id -> groups
  const groupsByItem = new Map<string, OptionGroup[]>();
  for (const g of groupsRes.rows) {
    const list = groupsByItem.get(g.menu_item_id) ?? [];
    list.push({
      id: g.id,
      name: g.name,
      minSelect: Number(g.min_select),
      maxSelect: Number(g.max_select),
      isRequired: g.is_required,
      sortOrder: Number(g.sort_order),
      options: optionsByGroup.get(g.id) ?? [],
    });
    groupsByItem.set(g.menu_item_id, list);
  }

  // menu_item_id -> variants
  const variantsByItem = new Map<string, Variant[]>();
  for (const v of variantsRes.rows) {
    const list = variantsByItem.get(v.menu_item_id) ?? [];
    list.push({
      id: v.id,
      name: v.name,
      basePricePaise: Number(v.base_price_paise),
      isDefault: v.is_default,
      isAvailable: v.is_available,
      sortOrder: Number(v.sort_order),
    });
    variantsByItem.set(v.menu_item_id, list);
  }

  return items.map(item => ({
    ...item,
    variants: variantsByItem.get(item.id) ?? [],
    optionGroups: groupsByItem.get(item.id) ?? [],
  }));
}

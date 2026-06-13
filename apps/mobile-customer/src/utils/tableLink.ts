// Pending table context captured from a scanned table QR deep link
// (amberkitchencustomer://table?restaurant_id=X&table=Y). The link handler
// stashes it here; RestaurantDetail uses it to preselect Instant Table mode
// and QuickDineInTable consumes it to prefill the table number.

export type TableLink = { restaurantId: string; table: string };

let pending: TableLink | null = null;

export function setPendingTableLink(link: TableLink): void {
  pending = link;
}

/** Non-destructive read — used to preselect quick_dine_in for a restaurant. */
export function peekPendingTableLink(): TableLink | null {
  return pending;
}

/** Destructive read of the table number — used to prefill the table input. */
export function consumePendingTableNumber(): string | null {
  if (!pending) return null;
  const t = pending.table;
  pending = null;
  return t;
}

/** Parse a table deep link URL; returns null when it isn't one. */
export function parseTableLink(url: string): TableLink | null {
  try {
    // Accept scheme://table?... and scheme:///table?...
    const m = url.match(/(?:\/\/|\/)table\?(.+)$/);
    if (!m) return null;
    const params = new URLSearchParams(m[1]);
    const restaurantId = params.get('restaurant_id')?.trim();
    const table = params.get('table')?.trim();
    if (!restaurantId || !table) return null;
    return { restaurantId, table };
  } catch {
    return null;
  }
}

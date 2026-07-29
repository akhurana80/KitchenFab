import { config } from "../config";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Dev/pilot geo-fence (see config.serviceArea). Returns a SQL fragment that keeps
// only restaurants within `radiusKm` of the fixed center; restaurants with no
// coordinates are excluded (can't confirm they're in the service area). Any
// restaurant whose id is in `alwaysAllowIds` bypasses the fence (approved
// exceptions just outside the radius, e.g. Tandoor Point). Returns an empty
// string when the fence is disabled (e.g. production), so it drops out of the
// WHERE clause entirely. The center/radius come from server-controlled config
// numbers, and allowlist ids are UUID-validated before inlining, so inlining is
// injection-safe and avoids reshuffling each query's positional params. `alias`
// is the restaurants-table alias in the target query (usually "r").
export function serviceAreaClause(alias = "r"): string {
  const { enabled, centerLat, centerLng, radiusKm, alwaysAllowIds } = config.serviceArea;
  if (!enabled) return "";

  const withinRadius =
    `${alias}.lat is not null and ${alias}.lng is not null
     and (sqrt(power(${alias}.lat - ${centerLat}, 2) + power(${alias}.lng - ${centerLng}, 2)) * 111) <= ${radiusKm}`;

  const safeIds = (alwaysAllowIds ?? []).filter(id => UUID_RE.test(id));
  const allowlist = safeIds.length
    ? ` or ${alias}.id in (${safeIds.map(id => `'${id}'`).join(", ")})`
    : "";

  return `and ((${withinRadius})${allowlist})`;
}

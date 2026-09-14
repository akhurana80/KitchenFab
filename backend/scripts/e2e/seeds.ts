/**
 * Well-known IDs from scripts/seed.js. The E2E suite runs against a freshly
 * migrated + seeded DB (see the skill doc), so these are stable.
 */
export const USERS = {
  customer:       "11111111-1111-4111-8111-111111111111", // Priya Sharma / 9999000001
  customer2:      "77777777-7777-4777-8777-777777777777",
  customer3:      "88888888-8888-4888-8888-888888888888",
  driver:         "33333333-3333-4333-8333-333333333333", // Demo Driver / 9999000003
  driver2:        "55555555-5555-4555-8555-555555555555",
  restaurant:     "22222222-2222-4222-8222-222222222222", // owner / 9999000002
  superAdmin:     "44444444-4444-4444-8444-444444444444", // 9999000004
  deliveryAdmin:  "66666666-6666-4666-8666-666666666666", // 9999000006
} as const;

export const RESTAURANTS = {
  delhi:      "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", // Amber Delhi Kitchen
  gurgaon:    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  ghaziabad:  "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
} as const;

export const PHONES = {
  customer:   "9999000001",
  restaurant: "9999000002",
  driver:     "9999000003",
} as const;

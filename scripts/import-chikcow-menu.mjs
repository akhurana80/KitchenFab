#!/usr/bin/env node
/**
 * Import Chik Chow restaurant menu via OTP login.
 *
 * Usage:
 *   node scripts/import-chikcow-menu.mjs <API_BASE_URL> <OTP_CODE>
 *
 * Example:
 *   node scripts/import-chikcow-menu.mjs https://api.yourdomain.com 123456
 *
 * Steps:
 *   1. Run without OTP to request OTP:   node scripts/import-chikcow-menu.mjs https://api.yourdomain.com
 *   2. Enter OTP from SMS, then rerun:   node scripts/import-chikcow-menu.mjs https://api.yourdomain.com 123456
 */

const PHONE = "9582717179";
const ROLE  = "restaurant";

// All items extracted from the Chik Chow menu PDFs (pages 1 & 2).
// Prices are in paise (₹1 = 100 paise).
// For items with Quarter/Half/Full sizing, Half portion price is used.
// Items where price was not legible (right column of page 1: Rice, Chinese Veg/Chicken) are excluded per owner instruction.
const MENU_ITEMS = [
  // ── TANDOORI ──────────────────────────────────────────────────────────────
  { name: "Tandoori Chicken (Half)", pricePaise: 26000, isVeg: false, cuisineType: "North Indian" },
  { name: "Afghani Chicken (Half)",  pricePaise: 28500, isVeg: false, cuisineType: "North Indian" },
  { name: "Chicken Tikka (8 pcs)",   pricePaise: 34700, isVeg: false, cuisineType: "North Indian" },
  { name: "Chicken Malai Tikka (8 pcs)", pricePaise: 36800, isVeg: false, cuisineType: "North Indian" },
  { name: "Chicken Reshmi Malai Tikka",  pricePaise: 38900, isVeg: false, cuisineType: "North Indian" },
  { name: "Chicken Hariyali Tikka",      pricePaise: 34700, isVeg: false, cuisineType: "North Indian" },
  { name: "Chicken Achari Tikka",        pricePaise: 34700, isVeg: false, cuisineType: "North Indian" },
  { name: "Chicken Malai Seekh",         pricePaise: 31500, isVeg: false, cuisineType: "North Indian" },
  { name: "Mutton Malai Seekh",          pricePaise: 31500, isVeg: false, cuisineType: "North Indian" },
  { name: "Chicken Seekh Kabab",         pricePaise: 26300, isVeg: false, cuisineType: "North Indian" },
  { name: "Chicken Burra (8 pcs)",       pricePaise: 47300, isVeg: false, cuisineType: "North Indian" },
  { name: "Mutton Burra (4 pcs)",        pricePaise: 52500, isVeg: false, cuisineType: "North Indian" },
  { name: "Mutton Seekh Kabab",          pricePaise: 29400, isVeg: false, cuisineType: "North Indian" },
  { name: "Fish Tikka (5 pcs)",          pricePaise: 73500, isVeg: false, cuisineType: "North Indian" },
  { name: "Fish Malai Tikka (5 pcs)",    pricePaise: 75600, isVeg: false, cuisineType: "North Indian" },
  { name: "Tandoori Aloo (4 pcs)",       pricePaise: 26300, isVeg: true,  cuisineType: "North Indian" },
  { name: "Veg Seekh Kabab",             pricePaise: 26300, isVeg: true,  cuisineType: "North Indian" },
  { name: "Paneer Tikka (8 pcs)",        pricePaise: 26300, isVeg: true,  cuisineType: "North Indian" },
  { name: "Paneer Malai Tikka (8 pcs)",  pricePaise: 26300, isVeg: true,  cuisineType: "North Indian" },
  { name: "Tandoori Vegetable",          pricePaise: 26300, isVeg: true,  cuisineType: "North Indian" },
  { name: "Mushroom Tikka",              pricePaise: 26300, isVeg: true,  cuisineType: "North Indian" },
  { name: "Soya Malai Chaap",            pricePaise: 26300, isVeg: true,  cuisineType: "North Indian" },
  { name: "Soya Tandoori Chaap",         pricePaise: 26300, isVeg: true,  cuisineType: "North Indian" },

  // ── NON-VEG MAIN COURSE ───────────────────────────────────────────────────
  { name: "Butter Chicken (Half)",          pricePaise: 42000, isVeg: false, cuisineType: "North Indian" },
  { name: "Butter Chicken Boneless (Half)", pricePaise: 42000, isVeg: false, cuisineType: "North Indian" },
  { name: "Karahi Chicken Boneless (Half)", pricePaise: 42000, isVeg: false, cuisineType: "North Indian" },
  { name: "Chicken Lababdar (Half)",        pricePaise: 42000, isVeg: false, cuisineType: "North Indian" },
  { name: "Chicken Do Pyaza (Half)",        pricePaise: 42000, isVeg: false, cuisineType: "North Indian" },
  { name: "Chicken Curry (Half)",           pricePaise: 42000, isVeg: false, cuisineType: "North Indian" },
  { name: "Mutton Curry (3 pcs)",           pricePaise: 42000, isVeg: false, cuisineType: "North Indian" },
  { name: "Rarra Mutton (3 pcs)",           pricePaise: 47300, isVeg: false, cuisineType: "North Indian" },
  { name: "Seekh Kebab Masala",             pricePaise: 33600, isVeg: false, cuisineType: "North Indian" },
  { name: "Keema Curry",                    pricePaise: 33600, isVeg: false, cuisineType: "North Indian" },
  { name: "Chicken Tikka Masala",           pricePaise: 42000, isVeg: false, cuisineType: "North Indian" },
  { name: "Egg Curry (2 eggs)",             pricePaise: 31500, isVeg: false, cuisineType: "North Indian" },
  { name: "Fish Curry (5 pcs)",             pricePaise: 73500, isVeg: false, cuisineType: "North Indian" },

  // ── VEG MAIN COURSE ───────────────────────────────────────────────────────
  { name: "Mutter Mushroom (Half)",  pricePaise: 22100, isVeg: true, cuisineType: "North Indian" },
  { name: "Mutter Paneer (Half)",    pricePaise: 22100, isVeg: true, cuisineType: "North Indian" },
  { name: "Shahi Paneer (Half)",     pricePaise: 22100, isVeg: true, cuisineType: "North Indian" },
  { name: "Palak Paneer (Half)",     pricePaise: 22100, isVeg: true, cuisineType: "North Indian" },
  { name: "Karhai Paneer (Half)",    pricePaise: 22100, isVeg: true, cuisineType: "North Indian" },
  { name: "Paneer Lababdar (Half)",  pricePaise: 23100, isVeg: true, cuisineType: "North Indian" },
  { name: "Mix Vegetables (Half)",   pricePaise: 26300, isVeg: true, cuisineType: "North Indian" },
  { name: "Gobhi Aloo (Half)",       pricePaise: 26300, isVeg: true, cuisineType: "North Indian" },
  { name: "Dal Makhni (Half)",       pricePaise: 16900, isVeg: true, cuisineType: "North Indian" },
  { name: "Paneer Pasand (Half)",    pricePaise: 23100, isVeg: true, cuisineType: "North Indian" },
  { name: "Malai Kofta (Half)",      pricePaise: 26300, isVeg: true, cuisineType: "North Indian" },
  { name: "Jeera Aloo (Half)",       pricePaise: 17900, isVeg: true, cuisineType: "North Indian" },
  { name: "Dum Aloo (Half)",         pricePaise: 26300, isVeg: true, cuisineType: "North Indian" },

  // ── BIRYANI ───────────────────────────────────────────────────────────────
  { name: "Chicken Biryani",         pricePaise: 32600, isVeg: false, cuisineType: "North Indian", description: "Served with gravy" },
  { name: "Mutton Biryani",          pricePaise: 45200, isVeg: false, cuisineType: "North Indian", description: "Served with gravy" },
  { name: "Egg Biryani",             pricePaise: 31500, isVeg: false, cuisineType: "North Indian", description: "Served with gravy" },
  { name: "Veg Biryani",             pricePaise: 30500, isVeg: true,  cuisineType: "North Indian", description: "Served with gravy" },

  // ── ROTIS & BREADS ────────────────────────────────────────────────────────
  { name: "Tandoori Roti",           pricePaise:  1600, isVeg: true, cuisineType: "North Indian" },
  { name: "Butter Roti",             pricePaise:  2500, isVeg: true, cuisineType: "North Indian" },
  { name: "Misi Roti",               pricePaise:  3700, isVeg: true, cuisineType: "North Indian" },
  { name: "Mirchi Parantha",         pricePaise:  4000, isVeg: true, cuisineType: "North Indian", description: "Green or red chilli" },
  { name: "Keema Naan",              pricePaise: 21000, isVeg: false, cuisineType: "North Indian", description: "Served with gravy" },
  { name: "Butter Naan",             pricePaise:  6000, isVeg: true, cuisineType: "North Indian" },
  { name: "Lacha Paratha",           pricePaise:  4200, isVeg: true, cuisineType: "North Indian" },
  { name: "Rumali Roti",             pricePaise:  1600, isVeg: true, cuisineType: "North Indian" },
  { name: "Plain Naan",              pricePaise:  5200, isVeg: true, cuisineType: "North Indian" },
  { name: "Aloo Naan",               pricePaise:  7000, isVeg: true, cuisineType: "North Indian" },
  { name: "Paneer Naan + Parantha",  pricePaise:  8400, isVeg: true, cuisineType: "North Indian" },
  { name: "Onion Kulcha",            pricePaise:  8400, isVeg: true, cuisineType: "North Indian" },
  { name: "Garlic Naan",             pricePaise:  8400, isVeg: true, cuisineType: "North Indian" },

  // ── ROLLS ─────────────────────────────────────────────────────────────────
  { name: "Chicken Tikka Roll",  pricePaise: 21000, isVeg: false, cuisineType: "North Indian" },
  { name: "Chicken Seekh Roll",  pricePaise: 20000, isVeg: false, cuisineType: "North Indian" },
  { name: "Mutton Seekh Roll",   pricePaise: 22000, isVeg: false, cuisineType: "North Indian" },
  { name: "Soya Tikka Roll",     pricePaise: 20000, isVeg: true,  cuisineType: "North Indian" },
  { name: "Paneer / Aloo Roll",  pricePaise: 20000, isVeg: true,  cuisineType: "North Indian" },
  { name: "Fish Tikka Roll",     pricePaise: 42000, isVeg: false, cuisineType: "North Indian" },

  // ── CHOUPSEY (page 2) ─────────────────────────────────────────────────────
  { name: "Vegetable Choupsey",         pricePaise: 31500, isVeg: true,  cuisineType: "Chinese" },
  { name: "Vegetable Chinese Choupsey", pricePaise: 33600, isVeg: true,  cuisineType: "Chinese" },
  { name: "Chicken American Choupsey",  pricePaise: 36800, isVeg: false, cuisineType: "Chinese" },
  { name: "Chicken Chinese Choupsey",   pricePaise: 36800, isVeg: false, cuisineType: "Chinese" },
  { name: "Chicken Choupsey",           pricePaise: 30000, isVeg: false, cuisineType: "Chinese" },

  // ── CHINESE SOUP (page 2) — veg & non-veg variants ───────────────────────
  { name: "Manchow Soup (Veg)",         pricePaise: 16800, isVeg: true,  cuisineType: "Chinese" },
  { name: "Manchow Soup (Non-Veg)",     pricePaise: 20000, isVeg: false, cuisineType: "Chinese" },
  { name: "Sweet Corn Soup (Veg)",      pricePaise: 16800, isVeg: true,  cuisineType: "Chinese" },
  { name: "Sweet Corn Soup (Non-Veg)",  pricePaise: 20000, isVeg: false, cuisineType: "Chinese" },
  { name: "Hot and Sour Soup (Veg)",    pricePaise: 16800, isVeg: true,  cuisineType: "Chinese" },
  { name: "Hot and Sour Soup (Non-Veg)",pricePaise: 20000, isVeg: false, cuisineType: "Chinese" },
  { name: "Clear Soup (Veg)",           pricePaise: 16800, isVeg: true,  cuisineType: "Chinese" },
  { name: "Clear Soup (Non-Veg)",       pricePaise: 20000, isVeg: false, cuisineType: "Chinese" },
  { name: "Talumein Soup (Veg)",        pricePaise: 16800, isVeg: true,  cuisineType: "Chinese" },
  { name: "Talumein Soup (Non-Veg)",    pricePaise: 20000, isVeg: false, cuisineType: "Chinese" },

  // ── THALI (page 2) ────────────────────────────────────────────────────────
  { name: "Veg Thali",                  pricePaise: 26300, isVeg: true,  cuisineType: "North Indian" },
  { name: "Non-Veg Thali",              pricePaise: 31500, isVeg: false, cuisineType: "North Indian" },
];

async function post(url, body, token) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`POST ${url} → ${res.status}: ${text}`);
  }
  return res.json();
}

async function get(url, token) {
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GET ${url} → ${res.status}: ${text}`);
  }
  return res.json();
}

async function main() {
  const [,, BASE_URL, OTP] = process.argv;

  if (!BASE_URL) {
    console.error("Usage: node scripts/import-chikcow-menu.mjs <API_BASE_URL> [OTP_CODE]");
    process.exit(1);
  }

  const base = BASE_URL.replace(/\/$/, "");

  if (!OTP) {
    // Step 1: request OTP
    console.log(`Requesting OTP for +91 ${PHONE} …`);
    const result = await post(`${base}/api/v1/auth/otp/request`, { phone: PHONE });
    if (result.devCode) {
      console.log(`✅ Dev OTP code: ${result.devCode}`);
      console.log(`\nRerun with OTP: node scripts/import-chikcow-menu.mjs ${BASE_URL} ${result.devCode}`);
    } else {
      console.log("✅ OTP sent to phone. Rerun with the code:");
      console.log(`   node scripts/import-chikcow-menu.mjs ${BASE_URL} <OTP_CODE>`);
    }
    return;
  }

  // Step 2: verify OTP → get token
  console.log("Verifying OTP …");
  const session = await post(`${base}/api/v1/auth/otp/verify`, { phone: PHONE, code: OTP, role: ROLE });
  const token = session.token ?? session.accessToken ?? session.access_token;
  if (!token) throw new Error("No token in OTP verify response: " + JSON.stringify(session));
  console.log("✅ Authenticated");

  // Step 3: get restaurant ID
  const restaurants = await get(`${base}/api/v1/restaurants/mine`, token);
  const restaurant = Array.isArray(restaurants) ? restaurants[0] : restaurants;
  if (!restaurant?.id) throw new Error("No restaurant found for this account");
  console.log(`✅ Restaurant: ${restaurant.name} (${restaurant.id})`);

  // Step 4: import menu
  console.log(`Importing ${MENU_ITEMS.length} menu items …`);
  const result = await post(`${base}/api/v1/restaurants/${restaurant.id}/menu/import`, { items: MENU_ITEMS }, token);
  console.log("✅ Import complete:", JSON.stringify(result, null, 2));
}

main().catch(err => { console.error("❌", err.message); process.exit(1); });

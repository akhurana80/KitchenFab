#!/usr/bin/env node
/**
 * Onboard pilot restaurants from their printed menus (OG + KREW share one DB).
 *
 *   1) Singh Ji Chaap Wale  — 100% pure veg, Indian/Chinese/Tandoor (Rajendra Nagar)
 *   2) Sai Rasoi            — 100% pure veg, Chinese/North-Indian (Rajendra Nagar)
 *   3) Ramu Dosa Wala       — South Indian + Chinese street stall (since 2007)
 *
 * Each restaurant gets a dedicated restaurant-owner login (find-or-create by phone)
 * so the restaurant-owner test flow works per restaurant. Half/Full (and 1pc/2pc)
 * pricing is modelled with menu_item_variants; the default variant's base_price
 * overrides menu_items.price_paise. Items with a single price carry no variant.
 *
 * Idempotent: each restaurant is deleted by name (cascade) and rebuilt.
 *
 * Run:  cd backend && node -r dotenv/config ../database/seeds/seed-pilot-restaurants.mjs
 */
import pg from 'pg';

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
const P = (rupees) => Math.round(rupees * 100);

// ── helpers ─────────────────────────────────────────────────────────────────
async function ownerId(phone, name) {
  const found = await client.query('select id from users where phone = $1 order by created_at desc limit 1', [phone]);
  if (found.rows[0]) {
    await client.query(`update users set role='restaurant', name=coalesce(name,$2) where id=$1`, [found.rows[0].id, name]);
    return found.rows[0].id;
  }
  const ins = await client.query(
    `insert into users (phone, name, role) values ($1,$2,'restaurant') returning id`, [phone, name]);
  return ins.rows[0].id;
}

async function mkRestaurant({ name, owner, address, cuisine, lat, lng, phone }) {
  await client.query('delete from restaurants where name = $1', [name]);
  const r = await client.query(
    `insert into restaurants (owner_id, name, address, contact_name, contact_phone, cuisine_type, lat, lng,
        onboarding_status, approval_status, is_active,
        supports_delivery, supports_pickup, supports_dine_in, supports_quick_dine_in)
     values ($1,$2,$3,$4,$5,$6,$7,$8,'approved','approved',true,true,true,true,false) returning id`,
    [owner, name, address, name, phone, cuisine, lat, lng]);
  return r.rows[0].id;
}

async function mkItem(restaurantId, { name, price, veg = true, cuisine, section }) {
  // The printed menu section IS the customer-facing category: it drives the
  // collapsible groups in OG (grouped by cuisine_type) and keeps starters →
  // mains → breads order via insertion/created_at. description is left null so
  // the menu card shows no redundant subtitle (the section is the group header).
  const category = section ?? cuisine ?? null;
  const r = await client.query(
    `insert into menu_items (restaurant_id, name, description, price_paise, is_veg, cuisine_type, is_available, dietary)
     values ($1,$2,$3,$4,$5,$6,true,$7) returning id`,
    [restaurantId, name, null, price, veg, category, veg ? ['veg'] : ['non_veg']]);
  return r.rows[0].id;
}
async function mkVariant(itemId, name, price, isDefault, sort) {
  await client.query(
    `insert into menu_item_variants (menu_item_id,name,base_price_paise,is_default,sort_order)
     values ($1,$2,$3,$4,$5)`, [itemId, name, price, isDefault, sort]);
}

/**
 * Add one menu item. `half`/`full` are rupee numbers (null when absent).
 *  - both present  → variants [Half(default), Full], base price = Half
 *  - only full     → single price item (no variant)
 *  - variants arg  → explicit [{name,price}] (e.g. 1pc/2pc); first is default
 */
async function addItem(rest, name, { half = null, full = null, veg = true, cuisine, section, variants } = {}) {
  if (variants && variants.length) {
    const id = await mkItem(rest, { name, price: P(variants[0].price), veg, cuisine, section });
    let i = 0;
    for (const v of variants) { await mkVariant(id, v.name, P(v.price), i === 0, i); i++; }
    return id;
  }
  if (half != null && full != null) {
    const id = await mkItem(rest, { name, price: P(half), veg, cuisine, section });
    await mkVariant(id, 'Half', P(half), true, 0);
    await mkVariant(id, 'Full', P(full), false, 1);
    return id;
  }
  return mkItem(rest, { name, price: P(full ?? half), veg, cuisine, section });
}

// Bulk loader for a section. rows: [name, half, full] OR [name, fullOnly].
async function loadHalfFull(rest, section, cuisine, rows) {
  for (const row of rows) {
    if (row.length === 3) await addItem(rest, row[0], { half: row[1], full: row[2], cuisine, section });
    else await addItem(rest, row[0], { full: row[1], cuisine, section });
  }
}
async function loadFlat(rest, section, cuisine, rows) {
  for (const [name, price] of rows) await addItem(rest, name, { full: price, cuisine, section });
}

// ── Restaurant 1: SINGH JI CHAAP WALE ───────────────────────────────────────
async function singhJi() {
  const owner = await ownerId('9111000002', 'Singh Ji Chaap Wale Owner');
  const rest = await mkRestaurant({
    name: 'Singh Ji Chaap Wale', owner,
    address: 'Shop No.18, Block A, Sahni Tower (Near Miraj Cinema M4U), Sec-5, Rajendra Nagar, Sahibabad, Ghaziabad - 201005',
    cuisine: 'North Indian', lat: 28.6815, lng: 77.3665, phone: '9654498080',
  });
  await loadHalfFull(rest, 'Tandoor Ke Sholay', 'Tandoor', [
    ['Malai Chaap', 130, 220], ['Afghani Chaap', 130, 220], ['Masala Chaap', 130, 220],
    ['Achari Chaap', 130, 220], ['Hariyali Chaap Tikka', 240], ['Stuff Chaap Tikka', 150, 240],
    ['Pudina Chaap', 130, 220], ['Lemon Chaap', 140, 230], ['Garlic Chaap', 140, 230],
    ['Punjabi Spicy Chaap', 220], ['Paneer Tikka', 140, 230], ['Paneer Malai Tikka', 150, 230],
    ['Achari Paneer Tikka', 150, 230], ['Multani Paneer Tikka', 150, 230], ['Mushroom Tikka', 150, 230],
    ['Veg Seekh Kabab', 220], ['Hara Bhara Kabab', 220],
  ]);
  await loadFlat(rest, 'Special Rumali Roll', 'North Indian', [
    ['Malai Chaap Roll', 150], ['Afghani Chaap Roll', 150], ['Masala Chaap Roll', 150],
    ['Achari Chaap Roll', 150], ['Chilli Chaap Roll', 150], ['Garlic Chaap Roll', 150],
    ['Stuff Chaap Roll', 150], ['Haryali Chaap Roll', 150], ['Punjabi Spicy Chaap Roll', 150],
    ['Pudina Chaap Roll', 150], ['Lemon Chaap Roll', 150], ['Paneer Tikka Roll', 150],
    ['Paneer Malai Tikka Roll', 150], ['Achari Paneer Tikka Roll', 150], ['Veg. Kabab Roll', 150],
  ]);
  await loadFlat(rest, 'Special Chakna', 'Starters', [
    ['Butter Chana Fry', 160], ['Dahi ke Sholey', 160], ['Tandoori Fruits Chaat', 130],
    ['Crispy Corn', 160], ['Mix Pakoda', 140], ['Paneer Pakoda', 160],
  ]);
  await loadHalfFull(rest, 'Gravy Chaap Corner', 'North Indian', [
    ['Chaap Butter Masala', 150, 240], ['Changezi Chaap Korma', 150, 240], ['Chaap Dahi Kali Mirch', 150, 240],
    ['Stuff Banarsi Chaap', 170, 260], ['Chaap Sagwan', 150, 240], ['Chaap Rogan Juice', 150, 240],
    ['Chaap Curry', 150, 240], ['Tawa Chaap', 160, 250], ['Chaap Korma', 160, 250],
    ['Chaap Kolapuri', 160, 250], ['Kadhai Chaap', 160, 250],
  ]);
  await loadHalfFull(rest, 'Paneer Corner', 'North Indian', [
    ['Kadhai Paneer', 160, 250], ['Paneer Butter Masala', 150, 240], ['Paneer Lababdar', 150, 240],
    ['Shahi Paneer', 150, 240], ['Handi Paneer', 150, 240], ['Paneer Amritsari', 150, 250],
    ['Matar Paneer', 150, 240], ['Mughlai Paneer', 160, 250], ['Paneer Kalezi', 150, 240],
    ['Paneer Patyala', 160, 250], ['Paneer Kolapuri', 150, 240], ['Paneer Do Pyaza', 160, 250],
    ['Paneer Sagwan', 160, 250], ['Palak Paneer', 150, 240], ['Paneer Pasanda', 160, 250],
    ['Paneer Dahi Kali Mirch', 160, 250], ['Paneer Dhaniya Adraki', 160, 250], ['Paneer Makhani', 160, 250],
    ['Paneer Bhurji', 160, 250], ['Paneer Tikka Masala', 160, 250],
  ]);
  await loadHalfFull(rest, 'Dal Ki Bahar', 'North Indian', [
    ['Dal Makhani', 150, 240], ['Dal Tadka', 120, 200], ['Dal Bukhara', 130, 220],
    ['Dal Fry', 120, 200], ['Dal Handi', 130, 220],
  ]);
  await loadFlat(rest, 'Singh Ji Special Chaap', 'Tandoor', [
    ['Love Aaj Kal Chaap', 310], ['Love Bird Chaap', 310], ['Break-up Chaap', 310], ['Johny Walker Chaap', 350],
  ]);
  await loadHalfFull(rest, 'Sabji Mandi', 'North Indian', [
    ['Mix Veg', 130, 220], ['Navratan Korma', 150, 240], ['Mushroom Dahi Kali Mirch', 130, 220],
    ['Matar Mushroom', 150, 240], ['Veg Jaal Frezi', 150, 220], ['Malai Kofta', 150, 240],
    ['Matar Methi Malai', 150, 240], ['Pinddi Chole', 120, 210], ['Banarsi Dum Aloo', 130, 220],
    ['Kashmiri Dum Aloo', 150, 240], ['Bhojpuri Dum Aloo', 120, 210], ['Aloo Gobhi Adraki', 120, 210],
    ['Aloo Jeera', 120, 210], ['Aloo Matar', 120, 210],
  ]);
  await loadFlat(rest, 'Chinese Starter', 'Chinese', [
    ['Chilli Potato', 130], ['Honey Chilli Potato', 150], ['French Fries', 110], ['Chilli Paneer Dry', 210],
    ['Chilli Paneer Gravy', 230], ['Chilli Chaap', 230], ['Chilli Gobhi', 190], ['Chilli Mashroom', 230],
    ['Veg. Manchurian Dry', 170], ['Manchurian Gravy', 190], ['Crispy Paneer', 210], ['Spring Roll', 110],
  ]);
  await loadFlat(rest, 'Rice & Noodles', 'Chinese', [
    ['Veg. Noodles', 110], ['Chilli Garlic Noodles', 120], ['Hakka Noodles', 130], ['Paneer Noodles', 130],
    ['Singapuri Noodles', 130], ['Garlic Noodles', 130], ['Schezwan Noodles', 130], ['Veg. Fried Rice', 140],
    ['Veg. Chilli Garlic Fried Rice', 150], ['Paneer Fried Rice', 160], ['Singapuri Rice', 140],
  ]);
  await loadFlat(rest, 'Slider', 'Snacks', [
    ['Chilli Paneer Slider', 90], ['Kadhai Chaap Slider', 90], ['Chilli Chaap Slider', 100],
    ['Kadhai Paneer Slider', 100], ['Paneer Tikka Masala Slider', 110],
  ]);
  await loadHalfFull(rest, 'Special Biryani', 'Rice', [
    ['Plain Rice', 80, 140], ['Jeera Rice', 90, 150], ['Mix Veg Pulao', 180], ['Matar Pulao', 160],
    ['Veg Biryani', 270], ['Hyderabadi Biryani', 280], ['Spl. Dum Biryani', 290],
  ]);
  await loadFlat(rest, 'Roti', 'Breads', [
    ['Tandoori Roti', 10], ['Tandoori Butter Roti', 15], ['Rumali Roti', 10], ['Missi Roti', 35],
  ]);
  await loadFlat(rest, 'Parantha', 'Breads', [
    ['Laccha Parantha', 40], ['Pudina Parantha', 45], ['Aloo Parantha', 40], ['Gobhi Parantha', 40],
    ['Stuff Parantha', 50], ['Paneer Parantha', 50],
  ]);
  await loadFlat(rest, 'Naan', 'Breads', [
    ['Plain Naan', 35], ['Butter Naan', 40], ['Aloo Naan', 50], ['Gobhi Naan', 50],
    ['Paneer Naan', 60], ['Stuff Naan', 60], ['Garlic Naan', 50],
  ]);
  await loadFlat(rest, 'Singh Ji Special Thali', 'Thali', [
    ['Chur Chur Naan Thali (1 Chur Chur Naan, 1 Aloo Naan, Chana Masala, Boondi Raita & Salad)', 220],
    ['Amritsari Kulcha Thali (2 Amritsari Aloo Pyaz Kulcha, Chana Masala, Dal Makhni, Boondi Raita, Salad & Sweet)', 240],
    ['Deluxe Thali (Dal Makhni, Paneer/Chaap, Jeera Rice, Boondi Raita, 2 Butter Roti & Salad)', 270],
    ['Super Deluxe Thali (Dal Makhni, Paneer, Chaap, Matar Pullao, Boondi Raita, 2 Luccha Parantha, Salad & Sweet)', 300],
  ]);
  return rest;
}

// ── Restaurant 2: SAI RASOI ─────────────────────────────────────────────────
async function saiRasoi() {
  const owner = await ownerId('9111000003', 'Sai Rasoi Owner');
  const rest = await mkRestaurant({
    name: 'Sai Rasoi', owner,
    address: 'Rajendra Nagar, Sahibabad, Ghaziabad - 201005',
    cuisine: 'Chinese', lat: 28.6802, lng: 77.3690, phone: '9650362076',
  });
  await loadHalfFull(rest, 'Chinese', 'Chinese', [
    ['Spring Roll', 70, 100], ['French Fries', 70, 100], ['Chilly Potato', 80, 110],
    ['Honey Chilly Potato', 90, 130], ['Chilly Panner Dry', 150], ['Chilly Panner Gravy', 160],
    ['Veg. Manchurian Dry', 150], ['Veg. Manchurian Gravy', 160], ['Veg. Fried Rice', 90, 130],
    ['Chilly Garlic Fried Rice', 140], ['Chilly Chaap Dry', 160], ['Kurkure Spring Roll', 160],
  ]);
  await loadHalfFull(rest, 'Noodles', 'Chinese', [
    ['Veg. Noodles', 70, 100], ['Singapuri Noodles', 130], ['Paneer Noodles', 130],
    ['Hakka Noodles', 130], ['Butter Noodles', 130],
  ]);
  await loadHalfFull(rest, 'Momos', 'Snacks', [
    ['Veg. Momos', 50, 80], ['Fried Momos', 60, 90], ['Kurkure Momos', 120], ['Paneer Momos', 100],
    ['Paneer Fried Momos', 120], ['Paneer Kurkure Momos', 150], ['Chilly Momos (Dry)', 130],
    ['Veg. Momos (Gravy)', 150],
  ]);
  await loadFlat(rest, 'Thali', 'Thali', [
    ['Thali (Shahi Paneer + Dal Makhni + Rice + 2 Butter Roti + Raita + Salad)', 180],
    ['Special Thali (Mix Veg + Shahi Paneer + Dal Makhni + 2 Butter Roti + 1 Butter Naan + Raita + Rice + Papad + Salad)', 220],
  ]);
  return rest;
}

// ── Restaurant 3: RAMU DOSA WALA ────────────────────────────────────────────
async function ramuDosa() {
  const owner = await ownerId('9111000004', 'Ramu Dosa Wala Owner');
  const rest = await mkRestaurant({
    name: 'Ramu Dosa Wala', owner,
    address: 'Rajendra Nagar Market, Sahibabad, Ghaziabad - 201005',
    cuisine: 'South Indian', lat: 28.6788, lng: 77.3672, phone: '9650362076',
  });
  await loadHalfFull(rest, 'Chinese', 'Chinese', [
    ['Vegetable Noodles', 70, 110], ['Butter Vegetable Noodles', 110, 160], ['Singapuri Noodles', 100, 160],
    ['Manchurian Noodles', 90, 140], ['Hakka Noodles', 100, 160], ['Chilli Garlic Noodles', 90, 140],
    ['Honey Chilli Potato', 100, 150], ['Chilli Potato', 80, 130], ['French Fry', 70, 100],
    ['Chilli Paneer Dry', 110, 170], ['Chilli Paneer Gravy', 120, 190], ['Spring Roll', 80],
    ['Manchurian Dry', 100, 160], ['Manchurian Gravy', 120, 180], ['Fried Rice', 100, 140],
    ['Singapuri Fried Rice', 120, 170], ['Paneer Fried Rice', 120, 170], ['Chilly Garlic Fried Rice', 110, 150],
  ]);
  await loadFlat(rest, 'Dosa', 'South Indian', [
    ['Masala Dosa', 100], ['Butter Masala Dosa', 120], ['Onion Dosa', 100], ['Butter Onion Dosa', 120],
    ['Onion Masala Dosa', 110], ['Butter Onion Masala Dosa', 130], ['Onion Paneer Dosa', 140],
    ['Butter Onion Paneer Dosa', 160], ['Paneer Masala Dosa', 140], ['Butter Paneer Masala Dosa', 160],
    ['Plain Dosa', 80], ['Butter Plain Dosa', 100],
  ]);
  await loadFlat(rest, 'Uttapam', 'South Indian', [
    ['Mix Uttpam', 150], ['Paneer Uttpam', 180], ['Butter Uttpam', 170], ['Paneer Butter Uttpam', 200],
  ]);
  // Idli/Vada: 1pc / 2pc variants
  for (const name of ['Idli', 'Vada', 'Daal Vada']) {
    await addItem(rest, name, { cuisine: 'South Indian', section: 'Idli & Vada',
      variants: [{ name: '1 pc', price: 50 }, { name: '2 pc', price: 80 }] });
  }
  await addItem(rest, 'Fry Idli (2 pc)', { full: 120, cuisine: 'South Indian', section: 'Idli & Vada' });
  return rest;
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL required');
  await client.connect();
  try {
    const ids = {
      singhJi: await singhJi(),
      saiRasoi: await saiRasoi(),
      ramuDosa: await ramuDosa(),
    };
    const counts = await client.query(
      `select r.name, count(mi.id) as items
         from restaurants r left join menu_items mi on mi.restaurant_id = r.id
        where r.id = any($1::uuid[]) group by r.name order by r.name`,
      [Object.values(ids)]);
    console.table(counts.rows);
    console.log('Seeded pilot restaurants:', ids);
  } finally {
    await client.end();
  }
}
main().catch(e => { console.error('SEED ERROR:', e.message); process.exit(1); });

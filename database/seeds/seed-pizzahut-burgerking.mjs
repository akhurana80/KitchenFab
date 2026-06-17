#!/usr/bin/env node
/**
 * Seed Pizza Hut + Burger King test restaurants near 201005 (Ghaziabad), with
 * full customization (pizza sizes/crusts/size-priced toppings; burger meals with
 * required drink/sauce + add-ons) so the customization flow can be manually tested.
 *
 * Representative India menus (well-known items + typical prices) — NOT a live scrape.
 * Edit anything later in the KREW dashboard (Customize / Attributes).
 *
 * Run:  cd backend && node -r dotenv/config ../database/seeds/seed-pizzahut-burgerking.mjs
 * Idempotent: removes prior copies of these two restaurants first (cascade).
 */
import pg from 'pg';

const OWNER = '22222222-2222-4222-8222-222222222222'; // an existing restaurant-role user
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });

const P = (rupees) => Math.round(rupees * 100);

async function mkRestaurant({ name, address, cuisine, lat, lng }) {
  await client.query('delete from restaurants where name = $1', [name]);
  const r = await client.query(
    `insert into restaurants (owner_id, name, address, cuisine_type, lat, lng,
        onboarding_status, approval_status, is_active,
        supports_delivery, supports_pickup, supports_dine_in, supports_quick_dine_in)
     values ($1,$2,$3,$4,$5,$6,'approved','approved',true,true,true,false,false) returning id`,
    [OWNER, name, address, cuisine, lat, lng]
  );
  return r.rows[0].id;
}

let _lock = 101;
// Distinct, food-relevant stock photo per item (public CDN, stable via lock seed).
const foodPhoto = (kw) => `https://loremflickr.com/400/400/${encodeURIComponent(kw)}?lock=${_lock++}`;

async function mkItem(restaurantId, { name, desc, price, veg, cuisine, dietary, size, crust, style, toppings, combo, photo }) {
  const r = await client.query(
    `insert into menu_items (restaurant_id, name, description, price_paise, photo_url, is_veg, cuisine_type,
        is_available, dietary, size_label, crust, style, toppings, is_combo)
     values ($1,$2,$3,$4,$5,$6,$7,true,$8,$9,$10,$11,$12,$13) returning id`,
    [restaurantId, name, desc ?? null, price, photo ?? null, veg, cuisine ?? null,
     dietary ?? null, size ?? null, crust ?? null, style ?? null, toppings ?? null, combo ?? false]
  );
  return r.rows[0].id;
}
async function mkVariant(itemId, name, price, isDefault, sort) {
  const r = await client.query(
    `insert into menu_item_variants (menu_item_id,name,base_price_paise,is_default,sort_order)
     values ($1,$2,$3,$4,$5) returning id`, [itemId, name, price, isDefault, sort]);
  return r.rows[0].id;
}
async function mkGroup(itemId, name, min, max, req, sort) {
  const r = await client.query(
    `insert into menu_item_option_groups (menu_item_id,name,min_select,max_select,is_required,sort_order)
     values ($1,$2,$3,$4,$5,$6) returning id`, [itemId, name, min, max, req, sort]);
  return r.rows[0].id;
}
async function mkOption(groupId, name, delta, veg, def, most, qty, sort) {
  const r = await client.query(
    `insert into menu_item_options (group_id,name,price_delta_paise,is_veg,is_default,is_most_ordered,max_qty,sort_order)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`, [groupId, name, delta, veg, def, most, qty, sort]);
  return r.rows[0].id;
}
async function mkPrice(optionId, variantId, delta) {
  await client.query(
    `insert into menu_item_option_prices (option_id,variant_id,price_delta_paise) values ($1,$2,$3)`,
    [optionId, variantId, delta]);
}

async function buildPizza(restaurantId, def) {
  const itemId = await mkItem(restaurantId, {
    name: def.name, desc: def.desc, price: def.sizes[0].price, veg: def.veg,
    cuisine: 'Pizza', dietary: def.veg ? ['veg'] : ['non_veg'], size: 'Medium',
    crust: 'Pan', style: def.style, toppings: def.toppings ?? [],
    photo: foodPhoto(`pizza,${(def.style || 'cheese').toLowerCase()}`),
  });
  const v = {};
  let i = 0;
  for (const s of def.sizes) { v[s.key] = await mkVariant(itemId, s.name, s.price, i === 0, i); i++; }

  // Crust (required, 1)
  const gC = await mkGroup(itemId, 'Crust', 1, 1, true, 0);
  await mkOption(gC, 'Pan', 0, true, true, false, 1, 0);
  await mkOption(gC, 'Thin & Crispy', 0, true, false, false, 1, 1);
  const stuffed = await mkOption(gC, 'Stuffed Crust', P(90), true, false, false, 1, 2);
  await mkPrice(stuffed, v.P, P(90)); await mkPrice(stuffed, v.M, P(120)); await mkPrice(stuffed, v.L, P(150));
  const cburst = await mkOption(gC, 'Cheese Burst', P(70), true, false, true, 1, 3);
  await mkPrice(cburst, v.P, P(70)); await mkPrice(cburst, v.M, P(100)); await mkPrice(cburst, v.L, P(130));

  // Extra Toppings (0-7, size-priced 40/60/80)
  const gT = await mkGroup(itemId, 'Extra Toppings', 0, 7, false, 1);
  const tops = [['Onion', true], ['Capsicum', true], ['Paneer', true], ['Mushroom', true],
                ['Sweet Corn', true], ['Black Olives', true], ['Jalapenos', true], ['Grilled Chicken', false]];
  let ti = 0;
  for (const [tn, tv] of tops) {
    const o = await mkOption(gT, tn, P(40), tv, false, ti === 2, 3, ti);
    await mkPrice(o, v.P, P(40)); await mkPrice(o, v.M, P(60)); await mkPrice(o, v.L, P(80));
    ti++;
  }

  // Add On (0-3)
  const gA = await mkGroup(itemId, 'Add On', 0, 3, false, 2);
  await mkOption(gA, 'Garlic Bread', P(130), true, false, true, 1, 0);
  await mkOption(gA, 'Cheesy Dip', P(35), true, false, false, 3, 1);
  await mkOption(gA, 'Choco Lava Cake', P(109), true, false, false, 2, 2);

  // Cooking instructions group (no price, optional 0-2)
  const gI = await mkGroup(itemId, 'Make it', 0, 2, false, 3);
  await mkOption(gI, 'Extra Spicy', 0, true, false, false, 1, 0);
  await mkOption(gI, 'Less Cheese', 0, true, false, false, 1, 1);
}

async function buildBurgerMeal(restaurantId, def) {
  const itemId = await mkItem(restaurantId, {
    name: def.name, desc: def.desc, price: def.price, veg: def.veg, cuisine: 'Burgers',
    dietary: def.veg ? ['veg'] : ['non_veg'], style: null, combo: def.combo ?? false,
    photo: foodPhoto(def.veg ? 'burger,veg' : 'burger,chicken'),
  });
  if (def.combo) {
    const gD = await mkGroup(itemId, 'Drink', 1, 1, true, 0);
    await mkOption(gD, 'Small Coke', 0, true, true, true, 1, 0);
    await mkOption(gD, 'Small Sprite', 0, true, false, false, 1, 1);
    await mkOption(gD, 'Small Fanta', 0, true, false, false, 1, 2);
    const up = await mkOption(gD, 'Upgrade to Large', P(25), true, false, false, 1, 3);
    const gK = await mkGroup(itemId, 'Ketchup', 1, 1, true, 1);
    await mkOption(gK, 'Complimentary Ketchup', 0, true, true, true, 1, 0);
    await mkOption(gK, 'No Ketchup', 0, true, false, false, 1, 1);
  }
  const gAdd = await mkGroup(itemId, 'Add On', 0, 5, false, 2);
  await mkOption(gAdd, 'Extra Cheese Slice', P(25), def.veg, false, true, 2, 0);
  await mkOption(gAdd, 'Peri Peri Fries', P(60), true, false, false, 1, 1);
  await mkOption(gAdd, 'Cheesy Dip', P(30), true, false, false, 3, 2);
  if (!def.veg) await mkOption(gAdd, 'Extra Patty', P(70), false, false, false, 1, 3);
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL required');
  await client.connect();
  try {
    // ── Pizza Hut ──
    const ph = await mkRestaurant({
      name: 'Pizza Hut - Ghaziabad', address: 'Kavi Nagar, Ghaziabad 201005',
      cuisine: 'Pizza', lat: 28.6730, lng: 77.4350,
    });
    const pizzas = [
      { name: 'Margherita', desc: 'Classic cheese & tomato', veg: true, style: 'Margherita', toppings: ['Cheese'],
        sizes: [{ key: 'P', name: 'Personal 6"', price: P(199) }, { key: 'M', name: 'Medium 9"', price: P(419) }, { key: 'L', name: 'Large 12"', price: P(619) }] },
      { name: 'Farmhouse', desc: 'Onion, capsicum, mushroom, tomato', veg: true, style: 'Farmhouse', toppings: ['Onion', 'Capsicum', 'Mushroom', 'Tomato'],
        sizes: [{ key: 'P', name: 'Personal 6"', price: P(299) }, { key: 'M', name: 'Medium 9"', price: P(559) }, { key: 'L', name: 'Large 12"', price: P(799) }] },
      { name: 'Veggie Supreme', desc: 'Loaded veggies & extra cheese', veg: true, style: 'Garden', toppings: ['Onion', 'Capsicum', 'Paneer', 'Corn', 'Olives'],
        sizes: [{ key: 'P', name: 'Personal 6"', price: P(329) }, { key: 'M', name: 'Medium 9"', price: P(599) }, { key: 'L', name: 'Large 12"', price: P(859) }] },
      { name: 'Chicken Supreme', desc: 'Grilled chicken, onion, capsicum', veg: false, style: 'Farmhouse', toppings: ['Grilled Chicken', 'Onion', 'Capsicum'],
        sizes: [{ key: 'P', name: 'Personal 6"', price: P(369) }, { key: 'M', name: 'Medium 9"', price: P(669) }, { key: 'L', name: 'Large 12"', price: P(929) }] },
    ];
    for (const p of pizzas) await buildPizza(ph, p);
    // simple sides
    await mkItem(ph, { name: 'Garlic Bread Supreme', desc: 'Cheesy garlic bread', price: P(175), veg: true, cuisine: 'Sides', dietary: ['veg'], photo: foodPhoto('garlic,bread') });
    await mkItem(ph, { name: 'Pepsi 500ml', price: P(60), veg: true, cuisine: 'Beverages', dietary: ['veg'], photo: foodPhoto('cola,soda') });

    // ── Burger King ──
    const bk = await mkRestaurant({
      name: 'Burger King - Ghaziabad', address: 'Raj Nagar, Ghaziabad 201005',
      cuisine: 'Burgers', lat: 28.6700, lng: 77.4380,
    });
    const burgers = [
      { name: 'Veg Whopper Meal', desc: 'Veg Whopper + fries + drink', veg: true, price: P(279), combo: true },
      { name: 'Chicken Whopper Meal', desc: 'Chicken Whopper + fries + drink', veg: false, price: P(339), combo: true },
      { name: 'Paneer King Burger', desc: 'Crispy paneer patty', veg: true, price: P(149), combo: false },
      { name: 'Crispy Veg Burger', desc: 'Value crispy veg', veg: true, price: P(79), combo: false },
    ];
    for (const b of burgers) await buildBurgerMeal(bk, b);
    await mkItem(bk, { name: 'Peri Peri Fries (Regular)', price: P(119), veg: true, cuisine: 'Sides', dietary: ['veg'], photo: foodPhoto('fries') });

    console.log('Seeded:', { pizzaHut: ph, burgerKing: bk });
  } finally {
    await client.end();
  }
}

main().catch(e => { console.error('SEED ERROR:', e.message); process.exit(1); });

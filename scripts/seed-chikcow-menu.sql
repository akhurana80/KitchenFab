-- Seed Chik Chow menu items directly into the database.
--
-- Run with:
--   psql "$DATABASE_URL" -f scripts/seed-chikcow-menu.sql
--
-- Safe to re-run: uses INSERT ... ON CONFLICT DO NOTHING so existing items
-- with the same restaurant_id + name are never duplicated.

do $$
declare
  v_restaurant_id uuid;
begin
  -- Resolve restaurant by owner phone number
  select r.id into v_restaurant_id
  from restaurants r
  join users u on u.id = r.owner_id
  where u.phone = '9582717179'
  limit 1;

  if v_restaurant_id is null then
    raise exception 'No restaurant found for phone 9582717179 – has the owner completed onboarding?';
  end if;

  raise notice 'Importing into restaurant_id = %', v_restaurant_id;

  insert into menu_items (restaurant_id, name, price_paise, is_veg, cuisine_type, is_available)
  values
    -- TANDOORI
    (v_restaurant_id, 'Tandoori Chicken (Half)',          26000, false, 'North Indian', true),
    (v_restaurant_id, 'Afghani Chicken (Half)',            28500, false, 'North Indian', true),
    (v_restaurant_id, 'Chicken Tikka (8 pcs)',             34700, false, 'North Indian', true),
    (v_restaurant_id, 'Chicken Malai Tikka (8 pcs)',       36800, false, 'North Indian', true),
    (v_restaurant_id, 'Chicken Reshmi Malai Tikka',        38900, false, 'North Indian', true),
    (v_restaurant_id, 'Chicken Hariyali Tikka',            34700, false, 'North Indian', true),
    (v_restaurant_id, 'Chicken Achari Tikka',              34700, false, 'North Indian', true),
    (v_restaurant_id, 'Chicken Malai Seekh',               31500, false, 'North Indian', true),
    (v_restaurant_id, 'Mutton Malai Seekh',                31500, false, 'North Indian', true),
    (v_restaurant_id, 'Chicken Seekh Kabab',               26300, false, 'North Indian', true),
    (v_restaurant_id, 'Chicken Burra (8 pcs)',             47300, false, 'North Indian', true),
    (v_restaurant_id, 'Mutton Burra (4 pcs)',              52500, false, 'North Indian', true),
    (v_restaurant_id, 'Mutton Seekh Kabab',                29400, false, 'North Indian', true),
    (v_restaurant_id, 'Fish Tikka (5 pcs)',                73500, false, 'North Indian', true),
    (v_restaurant_id, 'Fish Malai Tikka (5 pcs)',          75600, false, 'North Indian', true),
    (v_restaurant_id, 'Tandoori Aloo (4 pcs)',             26300, true,  'North Indian', true),
    (v_restaurant_id, 'Veg Seekh Kabab',                   26300, true,  'North Indian', true),
    (v_restaurant_id, 'Paneer Tikka (8 pcs)',              26300, true,  'North Indian', true),
    (v_restaurant_id, 'Paneer Malai Tikka (8 pcs)',        26300, true,  'North Indian', true),
    (v_restaurant_id, 'Tandoori Vegetable',                26300, true,  'North Indian', true),
    (v_restaurant_id, 'Mushroom Tikka',                    26300, true,  'North Indian', true),
    (v_restaurant_id, 'Soya Malai Chaap',                  26300, true,  'North Indian', true),
    (v_restaurant_id, 'Soya Tandoori Chaap',               26300, true,  'North Indian', true),

    -- NON-VEG MAIN COURSE
    (v_restaurant_id, 'Butter Chicken (Half)',             42000, false, 'North Indian', true),
    (v_restaurant_id, 'Butter Chicken Boneless (Half)',    42000, false, 'North Indian', true),
    (v_restaurant_id, 'Karahi Chicken Boneless (Half)',    42000, false, 'North Indian', true),
    (v_restaurant_id, 'Chicken Lababdar (Half)',           42000, false, 'North Indian', true),
    (v_restaurant_id, 'Chicken Do Pyaza (Half)',           42000, false, 'North Indian', true),
    (v_restaurant_id, 'Chicken Curry (Half)',              42000, false, 'North Indian', true),
    (v_restaurant_id, 'Mutton Curry (3 pcs)',              42000, false, 'North Indian', true),
    (v_restaurant_id, 'Rarra Mutton (3 pcs)',              47300, false, 'North Indian', true),
    (v_restaurant_id, 'Seekh Kebab Masala',                33600, false, 'North Indian', true),
    (v_restaurant_id, 'Keema Curry',                       33600, false, 'North Indian', true),
    (v_restaurant_id, 'Chicken Tikka Masala',              42000, false, 'North Indian', true),
    (v_restaurant_id, 'Egg Curry (2 eggs)',                31500, false, 'North Indian', true),
    (v_restaurant_id, 'Fish Curry (5 pcs)',                73500, false, 'North Indian', true),

    -- VEG MAIN COURSE
    (v_restaurant_id, 'Mutter Mushroom (Half)',            22100, true,  'North Indian', true),
    (v_restaurant_id, 'Mutter Paneer (Half)',              22100, true,  'North Indian', true),
    (v_restaurant_id, 'Shahi Paneer (Half)',               22100, true,  'North Indian', true),
    (v_restaurant_id, 'Palak Paneer (Half)',               22100, true,  'North Indian', true),
    (v_restaurant_id, 'Karhai Paneer (Half)',              22100, true,  'North Indian', true),
    (v_restaurant_id, 'Paneer Lababdar (Half)',            23100, true,  'North Indian', true),
    (v_restaurant_id, 'Mix Vegetables (Half)',             26300, true,  'North Indian', true),
    (v_restaurant_id, 'Gobhi Aloo (Half)',                 26300, true,  'North Indian', true),
    (v_restaurant_id, 'Dal Makhni (Half)',                 16900, true,  'North Indian', true),
    (v_restaurant_id, 'Paneer Pasand (Half)',              23100, true,  'North Indian', true),
    (v_restaurant_id, 'Malai Kofta (Half)',                26300, true,  'North Indian', true),
    (v_restaurant_id, 'Jeera Aloo (Half)',                 17900, true,  'North Indian', true),
    (v_restaurant_id, 'Dum Aloo (Half)',                   26300, true,  'North Indian', true),

    -- BIRYANI
    (v_restaurant_id, 'Chicken Biryani',                   32600, false, 'North Indian', true),
    (v_restaurant_id, 'Mutton Biryani',                    45200, false, 'North Indian', true),
    (v_restaurant_id, 'Egg Biryani',                       31500, false, 'North Indian', true),
    (v_restaurant_id, 'Veg Biryani',                       30500, true,  'North Indian', true),

    -- ROTIS & BREADS
    (v_restaurant_id, 'Tandoori Roti',                      1600, true,  'North Indian', true),
    (v_restaurant_id, 'Butter Roti',                        2500, true,  'North Indian', true),
    (v_restaurant_id, 'Misi Roti',                          3700, true,  'North Indian', true),
    (v_restaurant_id, 'Mirchi Parantha',                    4000, true,  'North Indian', true),
    (v_restaurant_id, 'Keema Naan',                        21000, false, 'North Indian', true),
    (v_restaurant_id, 'Butter Naan',                        6000, true,  'North Indian', true),
    (v_restaurant_id, 'Lacha Paratha',                      4200, true,  'North Indian', true),
    (v_restaurant_id, 'Rumali Roti',                        1600, true,  'North Indian', true),
    (v_restaurant_id, 'Plain Naan',                         5200, true,  'North Indian', true),
    (v_restaurant_id, 'Aloo Naan',                          7000, true,  'North Indian', true),
    (v_restaurant_id, 'Paneer Naan + Parantha',             8400, true,  'North Indian', true),
    (v_restaurant_id, 'Onion Kulcha',                       8400, true,  'North Indian', true),
    (v_restaurant_id, 'Garlic Naan',                        8400, true,  'North Indian', true),

    -- ROLLS
    (v_restaurant_id, 'Chicken Tikka Roll',                21000, false, 'North Indian', true),
    (v_restaurant_id, 'Chicken Seekh Roll',                20000, false, 'North Indian', true),
    (v_restaurant_id, 'Mutton Seekh Roll',                 22000, false, 'North Indian', true),
    (v_restaurant_id, 'Soya Tikka Roll',                   20000, true,  'North Indian', true),
    (v_restaurant_id, 'Paneer / Aloo Roll',                20000, true,  'North Indian', true),
    (v_restaurant_id, 'Fish Tikka Roll',                   42000, false, 'North Indian', true),

    -- CHOUPSEY
    (v_restaurant_id, 'Vegetable Choupsey',                31500, true,  'Chinese', true),
    (v_restaurant_id, 'Vegetable Chinese Choupsey',        33600, true,  'Chinese', true),
    (v_restaurant_id, 'Chicken American Choupsey',         36800, false, 'Chinese', true),
    (v_restaurant_id, 'Chicken Chinese Choupsey',          36800, false, 'Chinese', true),
    (v_restaurant_id, 'Chicken Choupsey',                  30000, false, 'Chinese', true),

    -- CHINESE SOUP
    (v_restaurant_id, 'Manchow Soup (Veg)',                16800, true,  'Chinese', true),
    (v_restaurant_id, 'Manchow Soup (Non-Veg)',            20000, false, 'Chinese', true),
    (v_restaurant_id, 'Sweet Corn Soup (Veg)',             16800, true,  'Chinese', true),
    (v_restaurant_id, 'Sweet Corn Soup (Non-Veg)',         20000, false, 'Chinese', true),
    (v_restaurant_id, 'Hot and Sour Soup (Veg)',           16800, true,  'Chinese', true),
    (v_restaurant_id, 'Hot and Sour Soup (Non-Veg)',       20000, false, 'Chinese', true),
    (v_restaurant_id, 'Clear Soup (Veg)',                  16800, true,  'Chinese', true),
    (v_restaurant_id, 'Clear Soup (Non-Veg)',              20000, false, 'Chinese', true),
    (v_restaurant_id, 'Talumein Soup (Veg)',               16800, true,  'Chinese', true),
    (v_restaurant_id, 'Talumein Soup (Non-Veg)',           20000, false, 'Chinese', true),

    -- THALI
    (v_restaurant_id, 'Veg Thali',                        26300, true,  'North Indian', true),
    (v_restaurant_id, 'Non-Veg Thali',                    31500, false, 'North Indian', true)

  on conflict do nothing;

  raise notice 'Done — % rows inserted', (
    select count(*) from menu_items where restaurant_id = v_restaurant_id
  );
end $$;

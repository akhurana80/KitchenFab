-- ============================================================
-- AmberKitchen Dev Seed
-- Covers all order stages, driver data, incentives, payouts
-- Login phones: 9999000001 (customer), 9999000002 (restaurant),
--               9999000003 (driver), 9999000004 (admin/super_admin)
--               9999000005 (driver2), 9999000006 (delivery_admin)
-- ============================================================

insert into users (id, name, email, phone, role, created_at)
values
  ('11111111-1111-4111-8111-111111111111', 'Priya Sharma',         'customer@amberkitchen.local',       '+919999000001', 'customer',       now() - interval '30 days'),
  ('22222222-2222-4222-8222-222222222222', 'Rahul Gupta',          'restaurant@amberkitchen.local',     '+919999000002', 'restaurant',     now() - interval '25 days'),
  ('33333333-3333-4333-8333-333333333333', 'Vikram Singh',         'driver@amberkitchen.local',         '+919999000003', 'driver',         now() - interval '20 days'),
  ('44444444-4444-4444-8444-444444444444', 'Arun Kumar',           'admin@amberkitchen.local',          '+919999000004', 'super_admin',    now() - interval '60 days'),
  ('55555555-5555-4555-8555-555555555555', 'Deepak Yadav',         'driver2@amberkitchen.local',        '+919999000005', 'driver',         now() - interval '15 days'),
  ('66666666-6666-4666-8666-666666666666', 'Neha Verma',           'ops@amberkitchen.local',            '+919999000006', 'delivery_admin', now() - interval '10 days'),
  ('77777777-7777-4777-8777-777777777777', 'Amit Sharma',          'customer2@amberkitchen.local',      '+919999000007', 'customer',       now() - interval '5 days'),
  ('88888888-8888-4888-8888-888888888888', 'Kavya Reddy',          'customer3@amberkitchen.local',      '+919999000008', 'customer',       now() - interval '3 days')
on conflict (id) do nothing;

insert into restaurants (id, owner_id, name, cuisine_type, address, lat, lng, approval_status, onboarding_status, created_at)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '22222222-2222-4222-8222-222222222222', 'Amber Delhi Kitchen',        'North Indian', 'Connaught Place, New Delhi',        28.6315, 77.2167, 'approved', 'approved', now() - interval '20 days'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'Amber Gurgaon Bowls',        'Healthy Bowls','Cyber City, Gurugram',              28.4949, 77.0880, 'approved', 'approved', now() - interval '20 days'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '22222222-2222-4222-8222-222222222222', 'Amber Ghaziabad Kitchen',    'Mughlai',      'Kaushambi, Ghaziabad',              28.6459, 77.3308, 'approved', 'approved', now() - interval '20 days'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '22222222-2222-4222-8222-222222222222', 'Amber Vaishali Kitchen',     'North Indian', 'Vaishali, Ghaziabad',               28.6506, 77.3851, 'approved', 'approved', now() - interval '20 days'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '22222222-2222-4222-8222-222222222222', 'Amber Indirapuram Kitchen',  'South Indian', 'Indirapuram, Ghaziabad',            28.6204, 77.3999, 'approved', 'approved', now() - interval '20 days'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', '22222222-2222-4222-8222-222222222222', 'Amber Raj Nagar Kitchen',    'Street Food',  'Raj Nagar Extension, Ghaziabad',    28.6603, 77.3939, 'approved', 'approved', now() - interval '20 days'),
  ('a1b2c3d4-e5f6-4a1b-8a1b-a1b2c3d4e5f6','22222222-2222-4222-8222-222222222222', 'Dilshad Garden Tandoor Point','North Indian', 'Dilshad Garden, Delhi',            28.6758, 77.3211, 'approved', 'approved', now() - interval '20 days')
on conflict (id) do nothing;

insert into zones (id, name, city, center_lat, center_lng, radius_km, sla_minutes, surge_multiplier, created_at)
values
  ('11111111-1111-4111-8111-111111111111', 'Ghaziabad Central',    'Ghaziabad', 28.6692, 77.4538, 6,   25, 1.1,  now()),
  ('22222222-2222-4222-8222-222222222222', 'Vaishali/Indirapuram', 'Ghaziabad', 28.6164, 77.3662, 5,   25, 1.05, now()),
  ('33333333-3333-4333-8333-333333333333', 'Raj Nagar Extension',  'Ghaziabad', 28.6603, 77.3939, 4.5, 25, 1.05, now())
on conflict (id) do nothing;

insert into offers (code, title, description, discount_type, discount_value, min_order_paise, starts_at, ends_at, is_active)
values
  ('GHAZ10',    'Ghaziabad Launch Offer', '10% off your first Ghaziabad order',         'percent', 10, 15000, now(), now() + interval '30 days', true),
  ('AMBER50',   'Flat ₹50 Off',           'Get ₹50 off on orders above ₹299',           'flat',  5000, 29900, now(), now() + interval '60 days', true),
  ('WELCOME20', 'Welcome 20% Off',        '20% off on your first order — new customers only', 'percent', 20, 20000, now(), now() + interval '90 days', true),
  ('HEALTHY100','Healthy Bowl Offer',     'Flat ₹100 off on all Healthy Bowl orders',   'flat', 10000, 49900, now(), now() + interval '45 days', true)
on conflict (code) do nothing;

insert into menu_items (restaurant_id, name, description, price_paise, is_veg, cuisine_type, rating, photo_url, is_available)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Paneer Tikka Bowl',    'Paneer tikka, rice, salad, and mint chutney',             24900, true,  'North Indian', 4.3, 'https://placehold.co/640x480?text=Paneer+Tikka+Bowl', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Butter Chicken Meal',  'Classic butter chicken with rice and naan',               34900, false, 'North Indian', 4.4, 'https://placehold.co/640x480?text=Butter+Chicken+Meal', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Dal Makhani Thali',    'Slow-cooked dal makhani with roti and rice',              22900, true,  'North Indian', 4.2, 'https://placehold.co/640x480?text=Dal+Makhani+Thali', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Chicken Biryani',      'Fragrant basmati rice with tender chicken pieces',        32900, false, 'North Indian', 4.6, 'https://placehold.co/640x480?text=Chicken+Biryani', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Palak Paneer Meal',    'Creamy spinach with paneer, served with naan',            26900, true,  'North Indian', 4.1, 'https://placehold.co/640x480?text=Palak+Paneer+Meal', true),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Quinoa Power Bowl',    'Quinoa, chickpeas, vegetables, and house dressing',       29900, true,  'Healthy Bowls', 4.1, 'https://placehold.co/640x480?text=Quinoa+Power+Bowl', true),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Grilled Chicken Bowl', 'Grilled chicken, brown rice, and garden vegetables',      32900, false, 'Healthy Bowls', 4.3, 'https://placehold.co/640x480?text=Grilled+Chicken+Bowl', true),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Avocado Veggie Bowl',  'Avocado, corn, cherry tomatoes and lemon dressing',       27900, true,  'Healthy Bowls', 4.0, 'https://placehold.co/640x480?text=Avocado+Veggie+Bowl', true),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Protein Egg Bowl',     'Boiled eggs, spinach, quinoa, and tahini',                24900, true,  'Healthy Bowls', 4.2, 'https://placehold.co/640x480?text=Protein+Egg+Bowl', true),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Paneer Lababdar Thali','Rich paneer lababdar with rice and naan',                 27900, true,  'Mughlai', 4.2, 'https://placehold.co/640x480?text=Paneer+Lababdar+Thali', true),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Mutton Rogan Josh',    'Slow-cooked mutton in a spiced gravy',                   34900, false, 'Mughlai', 4.5, 'https://placehold.co/640x480?text=Mutton+Rogan+Josh', true),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Chicken Korma',        'Tender chicken in a rich cashew and cream gravy',         31900, false, 'Mughlai', 4.3, 'https://placehold.co/640x480?text=Chicken+Korma', true),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Mughlai Paratha',      'Flaky paratha stuffed with minced meat and egg',          19900, false, 'Mughlai', 4.1, 'https://placehold.co/640x480?text=Mughlai+Paratha', true),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Mixed Kebab Platter',  'Chicken and paneer kebabs with chutney',                  32900, false, 'North Indian', 4.4, 'https://placehold.co/640x480?text=Mixed+Kebab+Platter', true),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Veg Thali Deluxe',    'Seasonal vegetables, dal, roti, rice and chutneys',       24900, true,  'North Indian', 4.0, 'https://placehold.co/640x480?text=Veg+Thali+Deluxe', true),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Shahi Paneer Meal',   'Paneer in a royal tomato cream sauce with naan',           28900, true,  'North Indian', 4.3, 'https://placehold.co/640x480?text=Shahi+Paneer+Meal', true),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Masala Dosa Plate',   'Crispy dosa with sambar and chutneys',                    22900, true,  'South Indian', 4.2, 'https://placehold.co/640x480?text=Masala+Dosa+Plate', true),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Idli Sambar Combo',   'Steamed idli with hot sambar and coconut chutney',         18900, true,  'South Indian', 4.1, 'https://placehold.co/640x480?text=Idli+Sambar+Combo', true),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Rava Uttapam',        'Thick semolina pancake with tomato and onion topping',    20900, true,  'South Indian', 4.0, 'https://placehold.co/640x480?text=Rava+Uttapam', true),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Chettinad Chicken',   'Spicy South Indian chicken curry with steamed rice',       29900, false, 'South Indian', 4.4, 'https://placehold.co/640x480?text=Chettinad+Chicken', true),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'Raj Nagar Chaat',      'Mixed chaat, gol gappe and dahi puri',                    19900, true,  'Street Food', 4.0, 'https://placehold.co/640x480?text=Raj+Nagar+Chaat', true),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'Paneer Tikka Masala',  'Creamy paneer with tomato gravy and rice',                27900, true,  'North Indian', 4.3, 'https://placehold.co/640x480?text=Paneer+Tikka+Masala', true),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'Pav Bhaji',            'Spiced mashed vegetables served with buttered pav',       17900, true,  'Street Food', 4.2, 'https://placehold.co/640x480?text=Pav+Bhaji', true),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'Chole Bhature',        'Fluffy bhature with spicy chickpea curry',                18900, true,  'Street Food', 4.1, 'https://placehold.co/640x480?text=Chole+Bhature', true),
  ('a1b2c3d4-e5f6-4a1b-8a1b-a1b2c3d4e5f6','Tandoori Chicken',    'Spicy marinated chicken cooked in tandoor',                34900, false, 'North Indian', 4.5, 'https://placehold.co/640x480?text=Tandoori+Chicken', true),
  ('a1b2c3d4-e5f6-4a1b-8a1b-a1b2c3d4e5f6','Seekh Kebab Plate',   'Minced lamb kebabs with onion rings and chutney',          31900, false, 'North Indian', 4.4, 'https://placehold.co/640x480?text=Seekh+Kebab+Plate', true),
  ('a1b2c3d4-e5f6-4a1b-8a1b-a1b2c3d4e5f6','Tandoori Roti Basket','Assorted tandoori breads with dal and pickle',            14900, true,  'North Indian', 4.0, 'https://placehold.co/640x480?text=Tandoori+Roti+Basket', true),
  ('a1b2c3d4-e5f6-4a1b-8a1b-a1b2c3d4e5f6','Murgh Malai Tikka',   'Creamy marinated chicken tikka from the tandoor',         32900, false, 'North Indian', 4.3, 'https://placehold.co/640x480?text=Murgh+Malai+Tikka', true)
on conflict do nothing;

-- ============================================================
-- ORDERS — all statuses for complete ops app demo
-- ============================================================
insert into orders (id, customer_id, restaurant_id, driver_id, status, order_type, total_paise,
                    delivery_address, delivery_lat, delivery_lng, created_at, updated_at)
values
  -- DELIVERY: pending (just placed, pulsing red in restaurant view)
  ('d1000001-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'created', 'delivery', 59800,
   'B-204, Sector 62, Noida', 28.6215, 77.3640, now() - interval '3 minutes', now() - interval '3 minutes'),

  -- DELIVERY: pending (older — 12 min, critical red timer)
  ('d1000002-0000-4000-8000-000000000002', '77777777-7777-4777-8777-777777777777',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'created', 'delivery', 34900,
   '14A, Rajouri Garden, New Delhi', 28.6490, 77.1220, now() - interval '12 minutes', now() - interval '12 minutes'),

  -- PICKUP: pending
  ('d1000003-0000-4000-8000-000000000003', '88888888-8888-4888-8888-888888888888',
   'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, 'created', 'pickup', 29900,
   'Cyber City, Gurugram', 28.4949, 77.0880, now() - interval '6 minutes', now() - interval '6 minutes'),

  -- DELIVERY: accepted
  ('d1000004-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111',
   'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '33333333-3333-4333-8333-333333333333', 'accepted', 'delivery', 66800,
   'A-101, Indirapuram, Ghaziabad', 28.6204, 77.3999, now() - interval '18 minutes', now() - interval '15 minutes'),

  -- DELIVERY: preparing
  ('d1000005-0000-4000-8000-000000000005', '77777777-7777-4777-8777-777777777777',
   'dddddddd-dddd-4ddd-8ddd-dddddddddddd', '33333333-3333-4333-8333-333333333333', 'preparing', 'delivery', 57800,
   'C-45, Vaishali, Ghaziabad', 28.6506, 77.3851, now() - interval '30 minutes', now() - interval '20 minutes'),

  -- DELIVERY: ready for pickup
  ('d1000006-0000-4000-8000-000000000006', '88888888-8888-4888-8888-888888888888',
   'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '55555555-5555-4555-8555-555555555555', 'ready', 'delivery', 41800,
   'H-12, Dilshad Garden, Delhi', 28.6758, 77.3211, now() - interval '40 minutes', now() - interval '5 minutes'),

  -- DELIVERY: picked up (driver on the way)
  ('d1000007-0000-4000-8000-000000000007', '11111111-1111-4111-8111-111111111111',
   'ffffffff-ffff-4fff-8fff-ffffffffffff', '55555555-5555-4555-8555-555555555555', 'picked_up', 'delivery', 36800,
   'F-7, Raj Nagar Ext, Ghaziabad', 28.6603, 77.3939, now() - interval '55 minutes', now() - interval '10 minutes'),

  -- DELIVERY: delivered (completed today)
  ('d1000008-0000-4000-8000-000000000008', '77777777-7777-4777-8777-777777777777',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'delivered', 'delivery', 89800,
   'G-22, Connaught Place, Delhi', 28.6315, 77.2167, now() - interval '3 hours', now() - interval '2 hours'),

  -- DELIVERY: cancelled
  ('d1000009-0000-4000-8000-000000000009', '88888888-8888-4888-8888-888888888888',
   'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, 'cancelled', 'delivery', 29900,
   'Cyber City, Gurugram', 28.4949, 77.0880, now() - interval '5 hours', now() - interval '4 hours'),

  -- DELIVERY: older delivered orders (for admin GMV)
  ('d1000010-0000-4000-8000-000000000010', '11111111-1111-4111-8111-111111111111',
   'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '33333333-3333-4333-8333-333333333333', 'delivered', 'delivery', 31900,
   'A-101, Indirapuram, Ghaziabad', 28.6204, 77.3999, now() - interval '6 hours', now() - interval '5 hours'),

  ('d1000011-0000-4000-8000-000000000011', '77777777-7777-4777-8777-777777777777',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'delivered', 'delivery', 67800,
   'B-204, Sector 62, Noida', 28.6215, 77.3640, now() - interval '8 hours', now() - interval '7 hours'),

  ('d1000012-0000-4000-8000-000000000012', '88888888-8888-4888-8888-888888888888',
   'dddddddd-dddd-4ddd-8ddd-dddddddddddd', '33333333-3333-4333-8333-333333333333', 'delivered', 'delivery', 57800,
   'C-45, Vaishali, Ghaziabad', 28.6506, 77.3851, now() - interval '1 day', now() - interval '23 hours')
on conflict (id) do nothing;

-- DINE-IN orders (all 4 stages)
insert into orders (id, customer_id, restaurant_id, driver_id, status, order_type, total_paise,
                    delivery_address, delivery_lat, delivery_lng,
                    party_size, scheduled_at, table_confirmed_at, deposit_paid_at,
                    dine_in_arrived_at, bill_sent_at, created_at, updated_at)
values
  -- table_requested (restaurant must confirm/decline)
  ('d2000001-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'table_requested', 'dine_in', 24900,
   'Connaught Place, New Delhi', 28.6315, 77.2167,
   4, now() + interval '90 minutes', null, null, null, null,
   now() - interval '5 minutes', now() - interval '5 minutes'),

  -- deposit_paid (customer paid, awaiting arrival)
  ('d2000002-0000-4000-8000-000000000002', '77777777-7777-4777-8777-777777777777',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'deposit_paid', 'dine_in', 59800,
   'Connaught Place, New Delhi', 28.6315, 77.2167,
   2, now() + interval '30 minutes', now() - interval '25 minutes', now() - interval '20 minutes', null, null,
   now() - interval '30 minutes', now() - interval '20 minutes'),

  -- dine_in_arrived (customer has arrived — restaurant must send bill)
  ('d2000003-0000-4000-8000-000000000003', '88888888-8888-4888-8888-888888888888',
   'cccccccc-cccc-4ccc-8ccc-cccccccccccc', null, 'dine_in_arrived', 'dine_in', 67800,
   'Kaushambi, Ghaziabad', 28.6459, 77.3308,
   3, null, now() - interval '90 minutes', now() - interval '85 minutes', now() - interval '10 minutes', null,
   now() - interval '95 minutes', now() - interval '10 minutes'),

  -- bill_sent (customer reviewing bill)
  ('d2000004-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111',
   'dddddddd-dddd-4ddd-8ddd-dddddddddddd', null, 'bill_sent', 'dine_in', 89800,
   'Vaishali, Ghaziabad', 28.6506, 77.3851,
   5, null, now() - interval '2 hours', now() - interval '110 minutes', now() - interval '45 minutes', now() - interval '5 minutes',
   now() - interval '2 hours 5 minutes', now() - interval '5 minutes')
on conflict (id) do nothing;

-- ============================================================
-- ORDER ITEMS
-- ============================================================
insert into order_items (id, order_id, name, quantity, price_paise)
values
  -- order d1000001 (pending delivery)
  ('b1000001-0000-4000-8000-000000000001', 'd1000001-0000-4000-8000-000000000001', 'Butter Chicken Meal', 1, 34900),
  ('b1000002-0000-4000-8000-000000000002', 'd1000001-0000-4000-8000-000000000001', 'Dal Makhani Thali',   1, 22900),
  -- order d1000002 (pending 12min)
  ('b1000003-0000-4000-8000-000000000003', 'd1000002-0000-4000-8000-000000000002', 'Butter Chicken Meal', 1, 34900),
  -- order d1000003 (pickup pending)
  ('b1000004-0000-4000-8000-000000000004', 'd1000003-0000-4000-8000-000000000003', 'Quinoa Power Bowl',   1, 29900),
  -- order d1000004 (accepted)
  ('b1000005-0000-4000-8000-000000000005', 'd1000004-0000-4000-8000-000000000004', 'Paneer Lababdar Thali',1, 27900),
  ('b1000006-0000-4000-8000-000000000006', 'd1000004-0000-4000-8000-000000000004', 'Mutton Rogan Josh',   1, 34900),
  -- order d1000005 (preparing)
  ('b1000007-0000-4000-8000-000000000007', 'd1000005-0000-4000-8000-000000000005', 'Mixed Kebab Platter', 1, 32900),
  ('b1000008-0000-4000-8000-000000000008', 'd1000005-0000-4000-8000-000000000005', 'Shahi Paneer Meal',   1, 28900),
  -- order d1000006 (ready)
  ('b1000009-0000-4000-8000-000000000009', 'd1000006-0000-4000-8000-000000000006', 'Masala Dosa Plate',   1, 22900),
  ('b1000010-0000-4000-8000-000000000010', 'd1000006-0000-4000-8000-000000000006', 'Idli Sambar Combo',   1, 18900),
  -- order d1000007 (picked up)
  ('b1000011-0000-4000-8000-000000000011', 'd1000007-0000-4000-8000-000000000007', 'Paneer Tikka Masala', 1, 27900),
  ('b1000012-0000-4000-8000-000000000012', 'd1000007-0000-4000-8000-000000000007', 'Pav Bhaji',           1, 17900),
  -- order d1000008 (delivered)
  ('b1000013-0000-4000-8000-000000000013', 'd1000008-0000-4000-8000-000000000008', 'Chicken Biryani',     2, 32900),
  ('b1000014-0000-4000-8000-000000000014', 'd1000008-0000-4000-8000-000000000008', 'Butter Chicken Meal', 1, 24000),
  -- dine-in orders
  ('b2000001-0000-4000-8000-000000000001', 'd2000001-0000-4000-8000-000000000001', 'Paneer Tikka Bowl',   1, 24900),
  ('b2000002-0000-4000-8000-000000000002', 'd2000002-0000-4000-8000-000000000002', 'Butter Chicken Meal', 1, 34900),
  ('b2000003-0000-4000-8000-000000000003', 'd2000002-0000-4000-8000-000000000002', 'Chicken Biryani',     1, 24900),
  ('b2000004-0000-4000-8000-000000000004', 'd2000003-0000-4000-8000-000000000003', 'Paneer Lababdar Thali',2, 27900),
  ('b2000005-0000-4000-8000-000000000005', 'd2000003-0000-4000-8000-000000000003', 'Chicken Korma',       1, 12000),
  ('b2000006-0000-4000-8000-000000000006', 'd2000004-0000-4000-8000-000000000004', 'Mixed Kebab Platter', 2, 32900),
  ('b2000007-0000-4000-8000-000000000007', 'd2000004-0000-4000-8000-000000000004', 'Shahi Paneer Meal',   1, 24000)
on conflict (id) do nothing;

-- ============================================================
-- DRIVER ONBOARDING
-- ============================================================
insert into driver_onboarding (id, user_id, full_name, phone, aadhaar_last4,
                                ocr_status, selfie_status, background_check_status,
                                bank_account_last4, upi_id, approval_status, created_at)
values
  ('40000001-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333',
   'Vikram Singh', '+919999000003', '7842',
   'verified', 'verified', 'clear', '9521', 'vikram@upi', 'approved',
   now() - interval '15 days'),
  ('40000002-0000-4000-8000-000000000002', '55555555-5555-4555-8555-555555555555',
   'Deepak Yadav', '+919999000005', '3317',
   'verified', 'verified', 'clear', '4401', 'deepak@upi', 'approved',
   now() - interval '10 days')
on conflict (user_id) do nothing;

-- ============================================================
-- WALLET ACCOUNTS & EARNINGS
-- ============================================================
insert into wallet_accounts (user_id, balance_paise, total_earnings_paise, total_payouts_paise, updated_at)
values
  ('33333333-3333-4333-8333-333333333333', 184000, 1240000, 1056000, now()),
  ('55555555-5555-4555-8555-555555555555',  92000,  450000,  358000, now())
on conflict (user_id) do update
  set balance_paise        = excluded.balance_paise,
      total_earnings_paise = excluded.total_earnings_paise,
      total_payouts_paise  = excluded.total_payouts_paise,
      updated_at           = now();

insert into driver_earnings (id, driver_id, order_id, amount_paise, status, created_at)
values
  ('e1000001-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333',
   'd1000008-0000-4000-8000-000000000008', 8980, 'earned', now() - interval '2 hours'),
  ('e1000002-0000-4000-8000-000000000002', '33333333-3333-4333-8333-333333333333',
   'd1000010-0000-4000-8000-000000000010', 3190, 'paid',   now() - interval '6 hours'),
  ('e1000003-0000-4000-8000-000000000003', '55555555-5555-4555-8555-555555555555',
   'd1000011-0000-4000-8000-000000000011', 6780, 'earned', now() - interval '8 hours'),
  ('e1000004-0000-4000-8000-000000000004', '33333333-3333-4333-8333-333333333333',
   'd1000012-0000-4000-8000-000000000012', 5780, 'paid',   now() - interval '1 day')
on conflict (order_id) do nothing;

-- ============================================================
-- DRIVER INCENTIVES
-- ============================================================
insert into driver_incentives (id, driver_id, title, target_deliveries, reward_paise, starts_at, ends_at, status, created_at)
values
  ('c1000001-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333',
   'Weekend Warrior - 20 deliveries',
   20, 50000, now() - interval '2 days', now() + interval '5 days', 'active', now() - interval '2 days'),
  ('c1000002-0000-4000-8000-000000000002', '33333333-3333-4333-8333-333333333333',
   'Night Shift Bonus - 10 late deliveries',
   10, 30000, now() - interval '5 days', now() + interval '2 days', 'active', now() - interval '5 days'),
  ('c1000003-0000-4000-8000-000000000003', '55555555-5555-4555-8555-555555555555',
   'Launch Sprint - 15 deliveries',
   15, 40000, now() - interval '7 days', now() + interval '7 days', 'active', now() - interval '7 days'),
  ('c1000004-0000-4000-8000-000000000004', '33333333-3333-4333-8333-333333333333',
   'May Day Special - 30 deliveries',
   30, 80000, now() - interval '30 days', now() - interval '1 day', 'earned', now() - interval '30 days')
on conflict (id) do nothing;

-- ============================================================
-- PAYOUTS (for admin review)
-- ============================================================
insert into payouts (id, user_id, amount_paise, method, upi_id, status, created_at, updated_at)
values
  -- pending (driver 1 — needs admin approval)
  ('f0000001-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333',
   100000, 'upi', 'vikram@upi', 'requested', now() - interval '2 hours', now() - interval '2 hours'),
  -- pending (driver 2)
  ('f0000002-0000-4000-8000-000000000002', '55555555-5555-4555-8555-555555555555',
   50000, 'upi', 'deepak@upi', 'requested', now() - interval '1 hour', now() - interval '1 hour'),
  -- approved (processed)
  ('f0000003-0000-4000-8000-000000000003', '33333333-3333-4333-8333-333333333333',
   200000, 'upi', 'vikram@upi', 'approved', now() - interval '2 days', now() - interval '2 days'),
  -- rejected
  ('f0000004-0000-4000-8000-000000000004', '55555555-5555-4555-8555-555555555555',
   75000, 'bank', null, 'rejected', now() - interval '3 days', now() - interval '3 days')
on conflict (id) do nothing;

-- ============================================================
-- PAYMENTS (for admin payments view)
-- ============================================================
insert into payments (id, order_id, amount_paise, provider, status, created_at)
values
  ('ab000001-0000-4000-8000-000000000001', 'd1000008-0000-4000-8000-000000000008', 89800, 'razorpay', 'paid',     now() - interval '2 hours'),
  ('ab000002-0000-4000-8000-000000000002', 'd1000010-0000-4000-8000-000000000010', 31900, 'razorpay', 'paid',     now() - interval '6 hours'),
  ('ab000003-0000-4000-8000-000000000003', 'd1000011-0000-4000-8000-000000000011', 67800, 'phonepe',  'paid',     now() - interval '8 hours'),
  ('ab000004-0000-4000-8000-000000000004', 'd1000012-0000-4000-8000-000000000012', 57800, 'paytm',    'paid',     now() - interval '1 day'),
  ('ab000005-0000-4000-8000-000000000005', 'd1000009-0000-4000-8000-000000000009', 29900, 'razorpay', 'refunded', now() - interval '4 hours')
on conflict (id) do nothing;

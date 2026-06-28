#!/usr/bin/env node
/**
 * Seed 2 fully-approved dummy drivers per restaurant for manual testing.
 *
 * Each driver is linked to its restaurant (owner_restaurant_id) and has BOTH
 * approval gates satisfied — owner_approved = true AND driver_onboarding
 * approval_status = 'approved' — so they're immediately "active" and can take
 * that restaurant's orders WITHOUT going through Aadhaar KYC.
 *
 * Idempotent: find-or-create by phone; onboarding upserted by user_id.
 * Run:  cd backend && node -r dotenv/config ../database/seeds/seed-dummy-drivers.mjs
 */
import pg from 'pg';

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL required');
  await client.connect();
  try {
    const rests = (await client.query(
      `select id, name from restaurants order by name`
    )).rows;

    let n = 0;
    const out = [];
    for (const r of rests) {
      const slug = r.name.split(/\s+/)[0]; // first word for the driver name
      for (let i = 1; i <= 2; i++) {
        n += 1;
        const phone = String(9320000000 + n);          // 9320000001, 9320000002, …
        const name = `${slug} Rider ${i}`;

        // find-or-create the driver user, linked to this restaurant
        let userId;
        const existing = await client.query('select id from users where phone = $1 order by created_at desc limit 1', [phone]);
        if (existing.rows[0]) {
          userId = existing.rows[0].id;
          await client.query(
            `update users set role='driver', name=$2, owner_restaurant_id=$3 where id=$1`,
            [userId, name, r.id]
          );
        } else {
          userId = (await client.query(
            `insert into users (phone, name, role, owner_restaurant_id) values ($1,$2,'driver',$3) returning id`,
            [phone, name, r.id]
          )).rows[0].id;
        }

        // both approval gates passed — no Aadhaar KYC needed for test drivers
        await client.query(
          `insert into driver_onboarding
             (user_id, full_name, phone, aadhaar_last4, ocr_status, selfie_status,
              background_check_status, bank_account_last4, approval_status,
              approved_at, owner_approved, owner_approved_at)
           values ($1,$2,$3,'0000','verified','verified','clear','1234','approved',
                   now(), true, now())
           on conflict (user_id) do update set
             full_name = excluded.full_name,
             approval_status = 'approved',
             approved_at = coalesce(driver_onboarding.approved_at, now()),
             owner_approved = true,
             owner_approved_at = coalesce(driver_onboarding.owner_approved_at, now()),
             updated_at = now()`,
          [userId, name, phone]
        );
        out.push({ restaurant: r.name, name, phone });
      }
    }
    console.table(out);
    console.log(`Seeded ${out.length} dummy drivers across ${rests.length} restaurants.`);
  } finally {
    await client.end();
  }
}
main().catch(e => { console.error('SEED ERROR:', e.message); process.exit(1); });

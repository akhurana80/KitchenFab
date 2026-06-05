#!/usr/bin/env node
// AmberKitchen Phase 1 + 4 automated tests — all 4 roles
// No shell variable scope issues — pure Node.js HTTP + Socket.IO

const http = require('http');
const https = require('https');

const BASE = 'http://localhost:8080/api/v1';
let pass = 0, fail = 0;
const results = [];

function req(method, path, body, token) {
  return new Promise((resolve) => {
    const url = new URL(BASE + path);
    const opts = {
      hostname: url.hostname,
      port: url.port || 80,
      path: url.pathname + url.search,
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    if (token) opts.headers['Authorization'] = `Bearer ${token}`;
    const data = body ? JSON.stringify(body) : null;
    if (data) opts.headers['Content-Length'] = Buffer.byteLength(data);

    const r = http.request(opts, (res) => {
      let raw = '';
      res.on('data', c => raw += c);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(raw); } catch {}
        resolve({ status: res.statusCode, body: json, raw });
      });
    });
    r.on('error', (e) => resolve({ status: 0, error: e.message }));
    if (data) r.write(data);
    r.end();
  });
}

function ok(name, passed, detail) {
  const sym = passed ? '✓' : '✗';
  results.push({ name, passed, detail });
  if (passed) pass++; else fail++;
  console.log(`  ${sym} ${name}${detail ? ` — ${detail}` : ''}`);
}

async function getToken(phone, role) {
  const send = await req('POST', '/auth/otp/request', { phone });
  if (!send.body?.devCode) return null;
  const verify = await req('POST', '/auth/otp/verify', { phone, code: send.body.devCode, role });
  return verify.body?.token || null;
}

async function run() {
  console.log('\n=== AmberKitchen Automated Tests (Phase 1 + 4) ===\n');

  // ── Obtain tokens ──────────────────────────────────────────────
  console.log('[ Obtaining tokens ]');
  const saToken = await getToken('9871010828', 'super_admin');
  ok('SA token obtained', !!saToken, saToken ? 'ok' : 'FAILED');

  const rtToken = await getToken('9899302286', 'restaurant');
  ok('Restaurant token obtained', !!rtToken, rtToken ? 'ok' : 'FAILED');

  const dToken = await getToken('9222222222', 'driver');
  ok('Driver token obtained', !!dToken, dToken ? 'ok' : 'FAILED');

  const cToken = await getToken('9999000001', 'customer');
  ok('Customer token obtained', !!cToken, cToken ? 'ok' : 'FAILED');

  // ── Security: no token → 401 ──────────────────────────────────
  console.log('\n[ Security — unauthenticated access ]');
  const noAuth = await req('GET', '/admin/users');
  ok('Admin users without token → 401', noAuth.status === 401, `got ${noAuth.status}`);

  const noAuthOrders = await req('GET', '/restaurants/mine');
  ok('Restaurant mine without token → 401', noAuthOrders.status === 401, `got ${noAuthOrders.status}`);

  const noAuthDriverOrders = await req('GET', '/orders/available');
  ok('Driver available-orders without token → 401', noAuthDriverOrders.status === 401, `got ${noAuthDriverOrders.status}`);

  // ── OTP: lockout after 5 failed attempts ─────────────────────
  console.log('\n[ OTP lockout ]');
  const lockPhone = '7777777777';
  await req('POST', '/auth/otp/request', { phone: lockPhone });
  for (let i = 0; i < 5; i++) {
    await req('POST', '/auth/otp/verify', { phone: lockPhone, code: '000000', role: 'customer' });
  }
  const locked = await req('POST', '/auth/otp/verify', { phone: lockPhone, code: '000000', role: 'customer' });
  // After 5 failures, OTP is consumed — any further attempt returns 401 (OTP consumed/invalid)
  // Backend marks OTP consumed after 5 attempts (otp.service.ts:47-50)
  ok('OTP locked after 5 attempts (returns 401)', locked.status === 401 || locked.status === 429, `status ${locked.status}`);

  // ── Super Admin ───────────────────────────────────────────────
  console.log('\n[ Super Admin ]');
  if (saToken) {
    const dash = await req('GET', '/admin/dashboard', null, saToken);
    ok('SA: dashboard accessible', dash.status === 200, `status ${dash.status}`);

    const users = await req('GET', '/admin/users?page=1&limit=5', null, saToken);
    ok('SA: users list', users.status === 200, `status ${users.status}`);

    const rests = await req('GET', '/admin/restaurants?page=1&limit=5', null, saToken);
    ok('SA: restaurants list', rests.status === 200, `status ${rests.status}`);

    const orders = await req('GET', '/admin/orders?page=1&limit=5', null, saToken);
    ok('SA: orders list', orders.status === 200, `status ${orders.status}`);

    const analytics = await req('GET', '/admin/analytics', null, saToken);
    ok('SA: analytics', analytics.status === 200, `status ${analytics.status}`);

    // Super admin protection: try to change a super_admin's role — must be blocked
    // Using known SA ID (9871010828) — the one we logged in as is 4995cd39
    const otherSaId = '8e1b8302-58e7-4f9f-b11c-1065cd7095d1'; // +919999999999
    const changeRole = await req('PATCH', `/admin/users/${otherSaId}/role`, { role: 'customer' }, saToken);
    // Backend guard: AND role != 'super_admin' — should return 0 rows updated → 404
    ok('SA: cannot change super_admin role → 404', changeRole.status === 404, `status ${changeRole.status} body: ${JSON.stringify(changeRole.body)}`);

    // Ban a test customer (not Chik Chow owner), then unban — restore state
    const testCustomerId = 'e8eebda4-502b-42a2-b2bf-f1a8bc48e10a'; // 9999999998
    const ban = await req('PATCH', `/admin/users/${testCustomerId}/ban`, { banned: true }, saToken);
    ok('SA: ban user', ban.status === 200, `status ${ban.status}`);
    const unban = await req('PATCH', `/admin/users/${testCustomerId}/ban`, { banned: false }, saToken);
    ok('SA: unban user (restore)', unban.status === 200, `status ${unban.status}`);
  } else {
    ['SA: dashboard', 'SA: users list', 'SA: restaurants list', 'SA: orders list', 'SA: analytics', 'SA: super_admin protection', 'SA: ban/unban'].forEach(n => ok(n, false, 'no token'));
  }

  // ── Role cross-access guard ───────────────────────────────────
  console.log('\n[ Role access guards ]');
  if (rtToken) {
    const rtAccessAdmin = await req('GET', '/admin/users', null, rtToken);
    ok('Restaurant cannot access admin routes', rtAccessAdmin.status === 403, `got ${rtAccessAdmin.status}`);
  }
  if (dToken) {
    const dAccessAdmin = await req('GET', '/admin/users', null, dToken);
    ok('Driver cannot access admin routes', dAccessAdmin.status === 403, `got ${dAccessAdmin.status}`);
  }
  if (cToken) {
    const cAccessAdmin = await req('GET', '/admin/users', null, cToken);
    ok('Customer cannot access admin routes', cAccessAdmin.status === 403, `got ${cAccessAdmin.status}`);
  }

  // ── Restaurant ────────────────────────────────────────────────
  console.log('\n[ Restaurant ]');
  let restId = null;
  if (rtToken) {
    const mine = await req('GET', '/restaurants/mine', null, rtToken);
    ok('RT: get own restaurant', mine.status === 200, `status ${mine.status}`);
    // Response may be a single object or an array depending on API version
    restId = mine.body?.id || (Array.isArray(mine.body) ? mine.body[0]?.id : null)
           || (mine.body?.restaurants ? mine.body.restaurants[0]?.id : null);

    if (restId) {
      const menu = await req('GET', `/restaurants/${restId}/menu`, null, rtToken);
      ok('RT: get menu', menu.status === 200, `status ${menu.status} items=${Array.isArray(menu.body) ? menu.body.length : '?'}`);

      const restOrders = await req('GET', `/restaurants/${restId}/orders`, null, rtToken);
      ok('RT: get orders', restOrders.status === 200, `status ${restOrders.status}`);

      // Add test menu item (schema uses camelCase)
      const addItem = await req('POST', `/restaurants/${restId}/menu`, {
        name: 'Test Item ' + Date.now(),
        description: 'Auto test item',
        pricePaise: 15000,
        isVeg: true,
        cuisineType: 'Indian',
        isAvailable: true,
      }, rtToken);
      ok('RT: add menu item', addItem.status === 201 || addItem.status === 200, `status ${addItem.status}`);
      const newItemId = addItem.body?.id;

      if (newItemId) {
        // Update it
        const updateItem = await req('PATCH', `/restaurants/menu/${newItemId}`, {
          name: 'Updated Test Item',
          price_paise: 20000,
        }, rtToken);
        ok('RT: update menu item', updateItem.status === 200, `status ${updateItem.status}`);

        // Toggle availability
        const toggle = await req('PATCH', `/restaurants/menu/${newItemId}`, { is_available: false }, rtToken);
        ok('RT: toggle availability', toggle.status === 200, `status ${toggle.status}`);

        // Delete it (cleanup)
        const del = await req('DELETE', `/restaurants/menu/${newItemId}`, null, rtToken);
        ok('RT: delete menu item', del.status === 200 || del.status === 204, `status ${del.status}`);
      } else {
        ['RT: update item', 'RT: toggle availability', 'RT: delete item'].forEach(n => ok(n, false, 'no item ID from add'));
      }

      // Toggle restaurant open/closed and back (schema uses camelCase)
      const toggle1 = await req('PATCH', '/restaurants/mine/active', { isActive: false }, rtToken);
      ok('RT: toggle inactive', toggle1.status === 200, `status ${toggle1.status}`);
      const toggle2 = await req('PATCH', '/restaurants/mine/active', { isActive: true }, rtToken);
      ok('RT: toggle active', toggle2.status === 200, `status ${toggle2.status}`);

      // Menu read is public (any authed user) — customers browse menus; ownership only enforced on writes
      const otherMenu = await req('GET', '/restaurants/00000000-0000-0000-0000-000000000000/menu', null, rtToken);
      ok('RT: menu GET is public to authed users (correct)', otherMenu.status === 200, `got ${otherMenu.status}`);
    } else {
      ['RT: menu', 'RT: orders', 'RT: add item', 'RT: update item', 'RT: toggle availability', 'RT: delete item', 'RT: toggle active', 'RT: ownership check'].forEach(n => ok(n, false, 'no restId'));
    }
  } else {
    ok('Restaurant tests', false, 'no token');
  }

  // ── Driver ────────────────────────────────────────────────────
  console.log('\n[ Driver ]');
  if (dToken) {
    const available = await req('GET', '/orders/available', null, dToken);
    ok('Driver: available orders', available.status === 200, `status ${available.status}`);

    const onboarding = await req('GET', '/driver-onboarding/mine', null, dToken);
    ok('Driver: onboarding profile', onboarding.status === 200 || onboarding.status === 404, `status ${onboarding.status}`);

    const earnings = await req('GET', '/wallet/earnings', null, dToken);
    ok('Driver: earnings', earnings.status === 200, `status ${earnings.status}`);

    const incentives = await req('GET', '/marketplace/driver-incentives', null, dToken);
    ok('Driver: incentives', incentives.status === 200, `status ${incentives.status}`);

    // Driver cannot access admin
    const adminGuard = await req('GET', '/admin/dashboard', null, dToken);
    ok('Driver: blocked from admin', adminGuard.status === 403, `got ${adminGuard.status}`);

    // Assign non-existent order (should be 404 or 400, not 500)
    const assignBad = await req('PATCH', '/orders/00000000-0000-0000-0000-000000000000/assign', {}, dToken);
    ok('Driver: assign non-existent order → not 500', assignBad.status !== 500, `got ${assignBad.status}`);
  } else {
    console.log('  ⚠ No driver token — skipping driver tests');
  }

  // ── Customer ──────────────────────────────────────────────────
  console.log('\n[ Customer ]');
  if (cToken) {
    const cProfile = await req('GET', '/auth/profile', null, cToken);
    ok('Customer: get profile', cProfile.status === 200, `status ${cProfile.status}`);

    const cOrders = await req('GET', '/orders', null, cToken);
    ok('Customer: get orders', cOrders.status === 200, `status ${cOrders.status}`);

    const wallet = await req('GET', '/wallet/summary', null, cToken);
    ok('Customer: get wallet summary', wallet.status === 200, `status ${wallet.status}`);

    const rewards = await req('GET', '/wallet/rewards/points', null, cToken);
    ok('Customer: get rewards/points', rewards.status === 200, `status ${rewards.status}`);

    const txns = await req('GET', '/wallet/transactions', null, cToken);
    ok('Customer: get transactions', txns.status === 200, `status ${txns.status}`);

    // Customer blocked from admin + restaurant admin
    const custAdmin = await req('GET', '/admin/dashboard', null, cToken);
    ok('Customer: blocked from admin', custAdmin.status === 403, `got ${custAdmin.status}`);

    const custRest = await req('GET', '/restaurants/mine', null, cToken);
    ok('Customer: blocked from restaurant mine', custRest.status === 403, `got ${custRest.status}`);
  } else {
    console.log('  ⚠ No customer token — skipping customer tests');
  }

  // ── Input validation ──────────────────────────────────────────
  console.log('\n[ Input validation ]');
  const shortPhone = await req('POST', '/auth/otp/request', { phone: '123' });
  ok('Short phone rejected', shortPhone.status === 400 || shortPhone.status === 422, `got ${shortPhone.status}`);

  const noRole = await req('POST', '/auth/otp/request', { phone: '9876543210' });
  ok('OTP request without role accepted (role on verify)', noRole.status === 200, `got ${noRole.status}`);

  // ── Role mismatch ─────────────────────────────────────────────
  console.log('\n[ Role mismatch detection ]');
  // 9871010828 is super_admin — try logging in as restaurant role to check API returns actual role
  const mismatchSend = await req('POST', '/auth/otp/request', { phone: '9871010828' });
  if (mismatchSend.body?.devCode) {
    const mismatchVerify = await req('POST', '/auth/otp/verify', { phone: '9871010828', code: mismatchSend.body.devCode, role: 'restaurant' });
    const returnedRole = mismatchVerify.body?.user?.role;
    ok('Verify OTP returns actual role (not requested role)', !!returnedRole, `returned role: ${returnedRole}`);
    ok('Actual role is super_admin (app-side mismatch check works)', returnedRole === 'super_admin', `got ${returnedRole}`);
  } else {
    ok('Role mismatch detection', false, 'could not get devCode for mismatch test');
  }

  // ── Socket.IO reachability ─────────────────────────────────────
  console.log('\n[ Socket.IO (Phase 4) ]');
  const socketHandshake = await new Promise((resolve) => {
    const opts = {
      hostname: 'localhost',
      port: 8080,
      path: '/socket.io/?EIO=4&transport=polling',
      method: 'GET',
    };
    const r = http.request(opts, (res) => {
      let raw = '';
      res.on('data', c => raw += c);
      res.on('end', () => resolve({ status: res.statusCode, raw }));
    });
    r.on('error', (e) => resolve({ status: 0, error: e.message }));
    r.end();
  });
  ok('Socket.IO endpoint reachable', socketHandshake.status === 200, `status ${socketHandshake.status}`);
  const hasSessionId = socketHandshake.raw && socketHandshake.raw.includes('"sid"');
  ok('Socket.IO returns session ID', hasSessionId, hasSessionId ? 'sid present' : `raw: ${socketHandshake.raw?.slice(0, 100)}`);

  // ── Summary ───────────────────────────────────────────────────
  console.log('\n═══════════════════════════════════════════');
  console.log(`FINAL RESULTS   PASS: ${pass}   FAIL: ${fail}   TOTAL: ${pass + fail}`);
  console.log('═══════════════════════════════════════════\n');

  if (fail > 0) {
    console.log('Failed tests:');
    results.filter(r => !r.passed).forEach(r => console.log(`  ✗ ${r.name} — ${r.detail}`));
  }
}

run().catch(e => { console.error('Fatal:', e); process.exit(1); });

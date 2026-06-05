/**
 * AmberKitchen Watchdog
 *
 * Runs every 60 seconds:
 *  - Checks if backend port 8080 is alive
 *  - Auto-restarts the backend if it's down
 *  - Alerts on 5xx error spikes
 *  - Alerts on stuck orders (active for 45+ min)
 *  - Sends push notifications to any super_admin with a registered device token
 *
 * Run via PM2:
 *   pm2 start watchdog.js --name amberkitchen-watchdog
 */

const { execSync, spawn } = require('child_process');
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const BACKEND_DIR = __dirname;
const BACKEND_LOG = '/tmp/amberkitchen-backend.log';
const WATCHDOG_LOG = '/tmp/amberkitchen-watchdog.log';
const CHECK_INTERVAL_MS = 60 * 1000;
const DB = 'amberkitchen';

// Alert cooldown — don't spam the same alert more than once per 10 minutes
const ALERT_COOLDOWN_MS = 10 * 60 * 1000;
const lastAlertSent = {};

let lastCheckTime = new Date(Date.now() - 60 * 1000).toISOString(); // start from 1 min ago
let restartCount = 0;

// ── Logging ────────────────────────────────────────────────────────────────

function log(msg) {
  // PM2 captures stdout to WATCHDOG_LOG automatically — just console.log
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

// ── Database ───────────────────────────────────────────────────────────────

function psql(sql) {
  try {
    return execSync(`psql -d ${DB} -t -A`, { input: sql, timeout: 5000 }).toString().trim();
  } catch {
    return null;
  }
}

// ── Push Notifications ─────────────────────────────────────────────────────

async function sendPush(title, body, alertKey) {
  // Cooldown: skip if same alert was sent recently
  const now = Date.now();
  if (alertKey && lastAlertSent[alertKey] && (now - lastAlertSent[alertKey]) < ALERT_COOLDOWN_MS) {
    log(`SKIP (cooldown): ${title}`);
    return;
  }
  if (alertKey) lastAlertSent[alertKey] = now;

  // Get all super_admin device tokens
  const raw = psql(`SELECT dt.token FROM device_tokens dt JOIN users u ON u.id = dt.user_id WHERE u.role = 'super_admin'`);
  const tokens = (raw || '').split('\n').map(t => t.trim()).filter(t => t.startsWith('ExponentPushToken['));

  if (tokens.length === 0) {
    log(`ALERT (no push token — log only): ${title} | ${body}`);
    log('  → Login to KREW app as super_admin on your phone to enable push alerts');
    return;
  }

  const messages = tokens.map(to => ({ to, title, body, sound: 'default', priority: 'high', data: { type: 'watchdog_alert' } }));
  const payload = JSON.stringify(messages);

  return new Promise((resolve) => {
    const req = https.request({
      hostname: 'exp.host',
      path: '/--/api/v2/push/send',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
    }, (res) => {
      let raw = '';
      res.on('data', c => raw += c);
      res.on('end', () => {
        log(`Push sent: "${title}" → ${tokens.length} device(s) [HTTP ${res.statusCode}]`);
        resolve();
      });
    });
    req.on('error', (e) => { log(`Push HTTP error: ${e.message}`); resolve(); });
    req.write(payload);
    req.end();
  });
}

// ── Port Check ─────────────────────────────────────────────────────────────

function checkPort8080() {
  return new Promise((resolve) => {
    const req = http.request(
      { hostname: 'localhost', port: 8080, path: '/socket.io/?EIO=4&transport=polling', method: 'GET' },
      (res) => resolve(res.statusCode === 200)
    );
    req.on('error', () => resolve(false));
    req.setTimeout(4000, () => { req.destroy(); resolve(false); });
    req.end();
  });
}

// ── Backend Restart ────────────────────────────────────────────────────────

// PM2 binary — try common locations
function findPm2() {
  const candidates = [
    `${process.env.HOME}/.npm-global/bin/pm2`,
    '/usr/local/bin/pm2',
    '/usr/bin/pm2',
  ];
  for (const p of candidates) {
    try { execSync(`ls ${p}`, { timeout: 1000 }); return p; } catch {}
  }
  return null;
}

async function restartBackend() {
  restartCount++;
  log(`RESTART #${restartCount}...`);

  const pm2 = findPm2();
  if (pm2) {
    // PM2 is managing the backend — let it handle the restart
    try {
      execSync(`${pm2} restart amberkitchen-backend`, { timeout: 10000 });
      log('PM2 restart issued');
    } catch (e) {
      log(`PM2 restart failed: ${e.message}`);
    }
  } else {
    // No PM2 — spawn directly
    try { execSync('kill $(lsof -t -i:8080) 2>/dev/null', { shell: '/bin/bash', timeout: 5000 }); } catch {}
    await sleep(1500);
    const out = fs.openSync(BACKEND_LOG, 'a');
    const child = spawn('node', ['dist/server.js'], {
      cwd: BACKEND_DIR, detached: true,
      stdio: ['ignore', out, out],
    });
    child.unref();
    log('Spawned node dist/server.js directly');
  }

  await sleep(4000);
  const alive = await checkPort8080();
  log(`Post-restart: ${alive ? '✓ UP' : '✗ STILL DOWN'}`);
  return alive;
}

// ── Main Check ─────────────────────────────────────────────────────────────

async function runChecks() {
  const checkStart = new Date().toISOString();

  try {
    // 1. Backend alive?
    const alive = await checkPort8080();
    if (!alive) {
      log('CRITICAL: port 8080 not responding');
      await sendPush('🚨 AmberKitchen Server DOWN', 'Backend stopped responding. Auto-restarting now…', 'backend_down');
      const restored = await restartBackend();
      if (restored) {
        await sendPush('✅ Server Restored', `AmberKitchen restarted successfully (restart #${restartCount})`, 'backend_restored');
      } else {
        await sendPush('🚨 Server STILL DOWN', `Auto-restart #${restartCount} failed. Open your laptop now.`, 'backend_still_down');
      }
      lastCheckTime = checkStart;
      return;
    }

    // 2. New 5xx errors since last check?
    const errorsRaw = psql(`SELECT count(*) FROM audit_logs WHERE status_code >= 500 AND created_at > '${lastCheckTime}'`);
    const errorCount = parseInt(errorsRaw || '0');
    if (errorCount >= 3) {
      const topPath = psql(`SELECT path || ' (' || count(*) || 'x)' FROM audit_logs WHERE status_code >= 500 AND created_at > '${lastCheckTime}' GROUP BY path ORDER BY count(*) DESC LIMIT 1`);
      log(`ALERT: ${errorCount} server error(s) — ${topPath}`);
      await sendPush(`⚠️ ${errorCount} Server Errors`, topPath?.trim() || 'Check audit_logs for details', 'errors_5xx');
    }

    // 3. Stuck orders (active 45+ min)?
    const stuckRaw = psql(`SELECT count(*) FROM orders WHERE status IN ('created','accepted','preparing','table_requested') AND created_at < now() - interval '45 minutes' AND created_at > now() - interval '3 hours'`);
    const stuckCount = parseInt(stuckRaw || '0');
    if (stuckCount > 0) {
      log(`ALERT: ${stuckCount} stuck order(s)`);
      await sendPush(`⚠️ ${stuckCount} Stuck Order(s)`, 'Orders stuck for 45+ min. Check restaurant notifications.', 'stuck_orders');
    }

    // 4. Very slow queries (over 5s)?
    const slowRaw = psql(`SELECT count(*) FROM audit_logs WHERE duration_ms > 5000 AND created_at > '${lastCheckTime}'`);
    const slowCount = parseInt(slowRaw || '0');
    if (slowCount > 0) {
      log(`WARN: ${slowCount} request(s) took over 5s`);
    }

    log(`OK — errors=${errorCount} stuck=${stuckCount} slow=${slowCount}`);
  } catch (e) {
    log(`Watchdog check error: ${e.message}`);
  }

  lastCheckTime = checkStart;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ── Start ──────────────────────────────────────────────────────────────────

log('═══════════════════════════════════════════');
log('AmberKitchen Watchdog started');
log(`Checking every ${CHECK_INTERVAL_MS / 1000}s | DB: ${DB} | Backend dir: ${BACKEND_DIR}`);
log('═══════════════════════════════════════════');

runChecks();
setInterval(runChecks, CHECK_INTERVAL_MS);

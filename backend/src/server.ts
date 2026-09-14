import http from "http";
import fs from "fs";
import path from "path";
import { Socket } from "net";
import express, { ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import { config } from "./config";
import { db, query } from "./db";
import { emitOrderUpdate } from "./realtime";
import { authRoutes } from "./routes/auth.routes";
import { orderRoutes } from "./routes/order.routes";
import { paymentRoutes } from "./routes/payment.routes";
import { trackingRoutes } from "./routes/tracking.routes";
import { notificationRoutes } from "./routes/notification.routes";
import { adminRoutes } from "./routes/admin.routes";
import { restaurantRoutes } from "./routes/restaurant.routes";
import { deliveryAdminRoutes } from "./routes/delivery-admin.routes";
import { driverOnboardingRoutes } from "./routes/driver-onboarding.routes";
import { walletRoutes } from "./routes/wallet.routes";
import { favoritesRoutes } from "./routes/favorites.routes";
import { reportsRoutes } from "./routes/reports.routes";
import { operationsRoutes } from "./routes/operations.routes";
import { marketplaceRoutes } from "./routes/marketplace.routes";
import { integrationRoutes } from "./routes/integration.routes";
import { auditLog, rateLimit, requestId } from "./middleware/security";
import { attachRealtime } from "./realtime";
import { sendPushToUser } from "./services/push.service";
import { createRefundForPaidOrder } from "./services/payment.service";

const app = express();

app.set("trust proxy", 1);
app.use(requestId);
app.use(helmet());
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const isLocalhost = /^https?:\/\/localhost(:\d+)?$/.test(origin);
    if (isLocalhost && config.nodeEnv !== "production") return callback(null, true);
    if (config.corsOrigins.includes(origin)) return callback(null, true);
    // Pilot tunnels: KREW Web is served from an ephemeral cloudflare/ngrok URL
    // that calls the tunnelled backend cross-origin. Allow those tunnel domains
    // outside production so the web app works without re-listing each URL.
    const isPilotTunnel = /^https:\/\/[a-z0-9-]+\.(trycloudflare\.com|ngrok-free\.dev|ngrok\.io|ngrok\.app)$/.test(origin);
    if (isPilotTunnel && config.nodeEnv !== "production") return callback(null, true);
    return callback(new Error("CORS origin is not allowed"));
  }
}));
app.use(rateLimit);
app.use(express.json({
  limit: "10mb",
  verify: (req, _res, buf) => {
    (req as express.Request).rawBody = Buffer.from(buf);
  }
}));
app.use(auditLog);

// Public policy site (no auth): Play Console and App Store Connect require a
// publicly reachable privacy-policy URL at submission — in-app text does not
// satisfy that. The pages are generated from the apps' own LegalModal copy by
// scripts/build-legal-site.mjs, so the published policy cannot drift from what
// users see in the app. Store submission URL: <host>/legal/privacy.html
// Resolves to <repo>/legal/site from both src (ts-node-dev) and dist (built).
const LEGAL_SITE_DIR = path.resolve(__dirname, "..", "..", "legal", "site");
if (fs.existsSync(LEGAL_SITE_DIR)) {
  app.use("/legal", express.static(LEGAL_SITE_DIR, { extensions: ["html"], maxAge: "1h" }));
} else {
  console.warn(JSON.stringify({
    level: "warn", service: "og-backend",
    message: "legal_site_missing",
    hint: "run `npm run legal:build` to generate the public policy pages",
  }));
}

app.get("/health", async (_req, res) => {
  try {
    await query("select 1");
    res.json({
      ok: true,
      service: "og-backend",
      database: "ok",
      azure: {
        storageConfigured: Boolean(config.azure.storageConnectionString),
        communicationConfigured: Boolean(config.azure.communicationConnectionString),
        monitoringConfigured: Boolean(config.azure.applicationInsightsConnectionString)
      }
    });
  } catch {
    res.status(503).json({ ok: false, service: "og-backend", database: "error" });
  }
});

function registerRoutes(prefix: string) {
  app.use(`${prefix}/auth`, authRoutes);
  app.use(`${prefix}/orders`, orderRoutes);
  app.use(`${prefix}/payments`, paymentRoutes);
  app.use(`${prefix}/tracking`, trackingRoutes);
  app.use(`${prefix}/notifications`, notificationRoutes);
  app.use(`${prefix}/admin`, adminRoutes);
  app.use(`${prefix}/restaurants`, restaurantRoutes);
  app.use(`${prefix}/delivery-admin`, deliveryAdminRoutes);
  app.use(`${prefix}/driver-onboarding`, driverOnboardingRoutes);
  app.use(`${prefix}/wallet`, walletRoutes);
  app.use(`${prefix}/favorites`, favoritesRoutes);
  app.use(`${prefix}/reports`, reportsRoutes);
  app.use(`${prefix}/operations`, operationsRoutes);
  app.use(`${prefix}/marketplace`, marketplaceRoutes);
  app.use(`${prefix}/integrations`, integrationRoutes);
}

registerRoutes("/api");
registerRoutes("/api/v1");

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  // Errors that carry an explicit HTTP status (e.g. OTP rate-limit -> 429)
  if (typeof error?.status === "number") {
    return res.status(error.status).json({ error: error.message ?? "Request failed" });
  }
  // Zod validation errors
  if (error.name === "ZodError") {
    return res.status(400).json({ error: "Validation error", details: error.errors });
  }
  // PostgreSQL unique constraint violation (e.g. duplicate offer code)
  if (error.code === "23505") {
    const detail: string = error.detail ?? error.message ?? "";
    const match = detail.match(/\(([^)]+)\)=\(([^)]+)\)/);
    const friendly = match ? `${match[1]} '${match[2]}' already exists.` : "A record with that value already exists.";
    return res.status(409).json({ error: friendly });
  }
  // PostgreSQL foreign key violation
  if (error.code === "23503") {
    return res.status(400).json({ error: "Invalid reference: the related record does not exist." });
  }
  // PostgreSQL invalid input / bad UUID format
  if (error.code === "22P02" || error.code === "22003") {
    return res.status(400).json({ error: "Invalid ID or value format provided." });
  }
  // PostgreSQL feature not supported (e.g. FOR UPDATE on outer join)
  if (error.code === "0A000") {
    console.error("[ERROR] Unsupported SQL feature:", error?.message);
    return res.status(500).json({ error: "Database query error. Contact support." });
  }
  console.error("[ERROR]", error?.message, error?.stack?.split("\n")[1]);
  res.status(500).json({ error: "Internal server error" });
};

app.use(errorHandler);

async function runMigrations() {
  const migrationsDir = path.join(__dirname, "../../database/migrations");
  if (!fs.existsSync(migrationsDir)) return;

  const files = fs.readdirSync(migrationsDir)
    .filter(f => f.endsWith(".up.sql"))
    .sort()
    .map(f => ({ id: f.replace(/\.up\.sql$/, ""), filePath: path.join(migrationsDir, f) }));

  const client = await db.connect();
  try {
    await client.query(`
      create table if not exists schema_migrations (
        id text primary key,
        applied_at timestamptz not null default now()
      )
    `);
    for (const migration of files) {
      const { rows } = await client.query("select 1 from schema_migrations where id = $1", [migration.id]);
      if (rows[0]) continue;
      await client.query(fs.readFileSync(migration.filePath, "utf8"));
      await client.query("insert into schema_migrations (id) values ($1)", [migration.id]);
      console.log(JSON.stringify({ level: "info", service: "og-backend", message: `migration applied: ${migration.id}` }));
    }
  } finally {
    client.release();
  }
}

const server = http.createServer(app);
attachRealtime(server);

const sockets = new Set<Socket>();
server.on("connection", socket => {
  sockets.add(socket);
  socket.on("close", () => sockets.delete(socket));
});

runMigrations()
  .then(() => {
    server.listen(config.port, () => {
      console.log(JSON.stringify({ level: "info", service: "og-backend", port: config.port, message: "listening" }));
    });
  })
  .catch(err => {
    console.error(JSON.stringify({ level: "error", service: "og-backend", message: "migration failed, refusing to start", error: String(err) }));
    process.exit(1);
  });

// Auto-cancel orders restaurant didn't accept within 10 minutes — runs every 2 minutes
setInterval(async () => {
  try {
    const cancelled = await query<{ id: string; customer_id: string }>(
      `update orders
       set status = 'cancelled',
           cancellation_reason = 'Restaurant did not accept in time',
           cancelled_at = now(),
           updated_at = now()
       where status = 'created'
         and auto_cancel_at <= now()
       returning id, customer_id`
    );
    for (const order of cancelled.rows) {
      await query(
        `insert into order_status_history (order_id, status, changed_by, note)
         values ($1, 'cancelled', null, 'Auto-cancelled: restaurant did not accept in time')`,
        [order.id]
      );
      // Refund whatever was paid (wallet credits + any online payment) back to
      // the wallet. Runs AFTER the cancel UPDATE has committed (autocommit), so
      // no FK-lock deadlock. No-op for unpaid/COD orders. Covers delivery,
      // pickup and quick dine-in (instant table) — every 'created' order type.
      await createRefundForPaidOrder(order.id, "Auto-cancel refund: restaurant did not accept in time");
      emitOrderUpdate(order.id, { id: order.id, status: "cancelled" });
      sendPushToUser(
        order.customer_id,
        "Order Cancelled",
        "The restaurant couldn't accept your order in time. Any amount paid has been refunded to your OG wallet.",
        { orderId: order.id, type: "auto_cancelled" }
      ).catch(() => {});
    }
    if (cancelled.rows.length > 0) {
      console.log(JSON.stringify({ level: "info", service: "og-backend", message: "auto_cancel_cron", count: cancelled.rows.length }));
    }
  } catch (err) {
    console.error(JSON.stringify({ level: "error", service: "og-backend", message: "auto_cancel_cron_error", error: String(err) }));
  }
}, 5 * 60 * 1000);

// Privacy-policy data retention: driver GPS breadcrumbs are kept for 90 days,
// then purged. Runs at boot and daily thereafter (deletes are idempotent; a
// restart simply re-runs the sweep).
async function purgeExpiredDriverLocations() {
  try {
    const purged = await query<{ count: string }>(
      `with deleted as (
         delete from driver_locations
         where created_at < now() - interval '90 days'
         returning 1
       )
       select count(*) as count from deleted`
    );
    const count = Number(purged.rows[0]?.count ?? 0);
    if (count > 0) {
      console.log(JSON.stringify({ level: "info", service: "og-backend", message: "driver_locations_purge", count }));
    }
  } catch (err) {
    console.error(JSON.stringify({ level: "error", service: "og-backend", message: "driver_locations_purge_error", error: String(err) }));
  }
}
setTimeout(purgeExpiredDriverLocations, 30 * 1000); // shortly after boot (migrations settle first)
setInterval(purgeExpiredDriverLocations, 24 * 60 * 60 * 1000);

// Forfeit no-show pickup deposits every 5 minutes
setInterval(async () => {
  try {
    const expired = await query<{ id: string; customer_id: string }>(
      `update orders
       set status = 'cancelled',
           cancellation_reason = 'No-show: customer did not arrive within 45 minutes',
           cancelled_at = now(),
           updated_at = now()
       where order_type = 'pickup'
         and status = 'on_the_way'
         and on_the_way_expires_at <= now()
       returning id, customer_id`
    );
    for (const order of expired.rows) {
      await query(
        `insert into order_status_history (order_id, status, changed_by, note)
         values ($1, 'cancelled', null, 'Auto-cancelled: no-show after 45 minutes')`,
        [order.id]
      );
      emitOrderUpdate(order.id, { id: order.id, status: "cancelled" });
      sendPushToUser(
        order.customer_id,
        "Order Cancelled — Deposit Forfeited",
        "You did not arrive within 45 minutes. Your 50% deposit has been forfeited.",
        { orderId: order.id, type: "pickup_no_show" }
      ).catch(() => {});
    }
    if (expired.rows.length > 0) {
      console.log(JSON.stringify({ level: "info", service: "og-backend", message: "pickup_no_show_forfeit", count: expired.rows.length }));
    }
  } catch (err) {
    console.error(JSON.stringify({ level: "error", service: "og-backend", message: "pickup_forfeit_job_error", error: String(err) }));
  }
}, 5 * 60 * 1000);

// Dine-in cron: runs every 2 minutes, handles three cases
setInterval(async () => {
  try {
    // 1. Auto-cancel table requests not confirmed within 15 min
    const noConfirm = await query<{ id: string; customer_id: string }>(
      `update orders set status = 'cancelled',
         cancellation_reason = 'Restaurant did not confirm table within 15 minutes',
         cancelled_at = now(), updated_at = now()
       where order_type = 'dine_in' and status = 'table_requested'
         and created_at <= now() - interval '15 minutes'
       returning id, customer_id`
    );
    for (const o of noConfirm.rows) {
      await query(`insert into order_status_history (order_id, status, changed_by, note) values ($1, 'cancelled', null, 'Auto-cancelled: no table confirmation in 15 min')`, [o.id]);
      emitOrderUpdate(o.id, { id: o.id, status: "cancelled" });
      sendPushToUser(o.customer_id, "Table Request Expired", "The restaurant didn't confirm in time. No charge made.", { orderId: o.id, type: "dine_in_expired" }).catch(() => {});
    }

    // 2. No-show: deposit_paid but customer never arrived within 3 hours → 50/50 forfeit
    const noShow = await query<{ id: string; customer_id: string }>(
      `update orders set status = 'cancelled',
         cancellation_reason = 'No-show: customer did not arrive within 3 hours of paying deposit',
         cancelled_at = now(), updated_at = now()
       where order_type = 'dine_in' and status = 'deposit_paid'
         and no_show_expires_at <= now()
       returning id, customer_id`
    );
    for (const o of noShow.rows) {
      await query(`insert into order_status_history (order_id, status, changed_by, note) values ($1, 'cancelled', null, 'Auto-cancelled: dine-in no-show after 3 hours')`, [o.id]);
      emitOrderUpdate(o.id, { id: o.id, status: "cancelled" });
      sendPushToUser(o.customer_id, "No-Show — Deposit Partially Forfeited", "You didn't arrive within 3 hours. 50% of your deposit is refunded; 50% goes to the restaurant.", { orderId: o.id, type: "dine_in_no_show" }).catch(() => {});
    }

    // 3. Auto-charge: bill_sent but customer hasn't paid within 15 min
    const unpaidBills = await query<{ id: string; customer_id: string; total_paise: number; bill_extra_paise: number }>(
      `select id, customer_id, total_paise, bill_extra_paise from orders
       where order_type = 'dine_in' and status = 'bill_sent'
         and bill_sent_at <= now() - interval '15 minutes'`
    );
    for (const o of unpaidBills.rows) {
      // Mark completed and notify — actual charge attempt happens via payment service
      await query(`update orders set status = 'completed', updated_at = now() where id = $1`, [o.id]);
      await query(`insert into order_status_history (order_id, status, changed_by, note) values ($1, 'completed', null, 'Auto-charged: bill unpaid after 15 minutes')`, [o.id]);
      emitOrderUpdate(o.id, { id: o.id, status: "completed" });
      sendPushToUser(o.customer_id, "Bill Auto-Charged", "Your remaining balance was automatically charged.", { orderId: o.id, type: "dine_in_auto_charged" }).catch(() => {});
    }

    const total = noConfirm.rows.length + noShow.rows.length + unpaidBills.rows.length;
    if (total > 0) {
      console.log(JSON.stringify({ level: "info", service: "og-backend", message: "dine_in_cron", noConfirm: noConfirm.rows.length, noShow: noShow.rows.length, autoBilled: unpaidBills.rows.length }));
    }
  } catch (err) {
    console.error(JSON.stringify({ level: "error", service: "og-backend", message: "dine_in_cron_error", error: String(err) }));
  }
}, 5 * 60 * 1000);

function shutdown(signal: string) {
  console.log(JSON.stringify({ level: "info", service: "og-backend", signal, message: "shutdown_started" }));
  server.close(async () => {
    await db.end();
    console.log(JSON.stringify({ level: "info", service: "og-backend", signal, message: "shutdown_complete" }));
    process.exit(0);
  });

  setTimeout(() => {
    for (const socket of sockets) {
      socket.destroy();
    }
    console.error(JSON.stringify({ level: "error", service: "og-backend", signal, message: "shutdown_forced" }));
    process.exit(1);
  }, 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

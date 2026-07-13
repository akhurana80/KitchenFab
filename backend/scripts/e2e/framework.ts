/**
 * Tiny dependency-free E2E assertion + HTTP framework.
 *
 * Drives the live backend over HTTP exactly as the OG / KREW apps do. Tokens
 * are minted directly with the server's JWT secret so every role can be
 * exercised deterministically (the OTP/guest/refresh flows are themselves
 * tested as a suite in run.ts).
 */
import jwt from "jsonwebtoken";

export const BASE = process.env.E2E_BASE_URL ?? "http://localhost:8099/api/v1";
const JWT_SECRET = process.env.JWT_SECRET ?? "e2e-test-secret-1234567890-abcdefghij";

export type Role =
  | "customer" | "driver" | "restaurant" | "admin" | "super_admin" | "delivery_admin";

export function mintToken(id: string, role: Role): string {
  return jwt.sign({ id, role }, JWT_SECRET, { expiresIn: "1h" });
}

export type ApiResult<T = any> = { status: number; ok: boolean; body: T };

export async function api<T = any>(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { "content-type": "application/json", ...(opts.headers ?? {}) };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  let body: any = null;
  const text = await res.text();
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: res.status, ok: res.status >= 200 && res.status < 300, body };
}

// ── Reporting ────────────────────────────────────────────────────────────────
type Result = { suite: string; name: string; ok: boolean; detail?: string };
const results: Result[] = [];
let currentSuite = "";

export function suite(name: string) { currentSuite = name; console.log(`\n\x1b[1m▸ ${name}\x1b[0m`); }

export function check(name: string, cond: boolean, detail?: string) {
  results.push({ suite: currentSuite, name, ok: cond, detail });
  const mark = cond ? "\x1b[32m✓\x1b[0m" : "\x1b[31m✗\x1b[0m";
  console.log(`  ${mark} ${name}${cond ? "" : `  \x1b[31m→ ${detail ?? ""}\x1b[0m`}`);
  return cond;
}

/** Assert a 2xx; on failure records the status + body for debugging. */
export function ok2xx(name: string, r: ApiResult, extra?: (b: any) => boolean) {
  const good = r.ok && (extra ? extra(r.body) : true);
  return check(name, good, good ? undefined : `status ${r.status} body ${JSON.stringify(r.body).slice(0, 240)}`);
}

/** Assert an exact status (for negative / authz tests). */
export function expectStatus(name: string, r: ApiResult, status: number) {
  return check(name, r.status === status, r.status === status ? undefined : `expected ${status}, got ${r.status}: ${JSON.stringify(r.body).slice(0, 200)}`);
}

export function summarize(): number {
  const pass = results.filter(r => r.ok).length;
  const fail = results.filter(r => !r.ok).length;
  console.log(`\n\x1b[1m──────── E2E SUMMARY ────────\x1b[0m`);
  const bySuite = new Map<string, { p: number; f: number }>();
  for (const r of results) {
    const s = bySuite.get(r.suite) ?? { p: 0, f: 0 };
    r.ok ? s.p++ : s.f++;
    bySuite.set(r.suite, s);
  }
  for (const [s, { p, f }] of bySuite) {
    const mark = f === 0 ? "\x1b[32m✓\x1b[0m" : "\x1b[31m✗\x1b[0m";
    console.log(`  ${mark} ${s}: ${p} passed${f ? `, \x1b[31m${f} failed\x1b[0m` : ""}`);
  }
  if (fail) {
    console.log(`\n\x1b[31m\x1b[1mFAILURES:\x1b[0m`);
    for (const r of results.filter(r => !r.ok)) console.log(`  \x1b[31m✗ [${r.suite}] ${r.name}\x1b[0m — ${r.detail ?? ""}`);
  }
  console.log(`\n\x1b[1mTotal: ${pass} passed, ${fail} failed (${results.length} checks)\x1b[0m`);
  return fail;
}

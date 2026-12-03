import { getDb } from "@/db";

/**
 * Shared fixed-window rate limiter backed by the `rate_limits` table (R1).
 * Works across serverless instances sharing one DB. Best-effort, not a
 * hard guarantee under extreme concurrency.
 */
export async function rateLimit(key: string, limit = 10, windowMs = 60_000): Promise<boolean> {
  const db = getDb();
  const now = Date.now();

  const row = await db
    .prepare("SELECT count, reset_at FROM rate_limits WHERE key = ?")
    .get<{ count: number; reset_at: number }>(key);

  if (!row || row.reset_at < now) {
    await db
      .prepare(
        `INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)
         ON CONFLICT(key) DO UPDATE SET count = 1, reset_at = excluded.reset_at`
      )
      .run(key, now + windowMs);
    return true;
  }

  if (row.count >= limit) return false;

  await db.prepare("UPDATE rate_limits SET count = count + 1 WHERE key = ?").run(key);
  return true;
}

/**
 * Client IP for rate-limit keys.
 *
 * Trust order follows Vercel's request-header docs: Vercel *overwrites*
 * `x-forwarded-for` with the real client IP (anti-spoofing) and stamps
 * `x-vercel-forwarded-for` itself, so neither can be forged by the client —
 * preferring Vercel's own header keeps us correct even if a proxy on top of
 * Vercel later rewrites `x-forwarded-for`.
 *
 * For any comma-separated proxy chain we take the RIGHTMOST entry (the one
 * appended by the proxy nearest to us); entries to its left are client-claimed
 * and must not pick the bucket — otherwise one attacker rotating a forged
 * leftmost value gets a fresh rate-limit bucket per request.
 *
 * No header at all (local dev) falls back to one shared "local" bucket.
 */
export function clientIp(req: Request): string {
  const raw =
    req.headers.get("x-vercel-forwarded-for") ??
    req.headers.get("x-forwarded-for") ??
    req.headers.get("x-real-ip") ??
    "";
  const chain = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return chain.at(-1) || "local";
}

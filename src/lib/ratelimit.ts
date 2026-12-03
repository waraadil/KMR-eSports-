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

export function clientIp(req: Request): string {
  // shortcut: trusts x-forwarded-for; restrict to known proxies / set a trusted-proxy header in production.
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local"
  );
}

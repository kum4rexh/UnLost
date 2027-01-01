import { database } from "./test-context";

/** Best-effort client IP for unauthenticated route limiting. */
export function clientIp(r: Request): string {
  return (
    r.headers.get("cf-connecting-ip") ||
    r.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "local"
  );
}

/**
 * Fixed-window D1 rate limiter. Returns true when allowed, false when over limit.
 * Fails open only if D1 is somehow unavailable so legitimate campus users aren't locked out.
 */
export async function checkRateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const db = database();
  if (!db) return true;
  const now = Date.now();
  const bucketStart = Math.floor(now / windowMs) * windowMs;
  const bucketKey = `${key}:${bucketStart}`;
  try {
    const row = await db
      .prepare(
        `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
         ON CONFLICT(key) DO UPDATE SET count = count + 1
         RETURNING count`
      )
      .bind(bucketKey, bucketStart)
      .first<{ count: number }>();

    // Occasional lightweight cleanup of expired buckets (> 2h old)
    if (Math.random() < 0.02) {
      await db.prepare(`DELETE FROM rate_limits WHERE window_start < ?`).bind(now - 7_200_000).run();
    }
    return (row?.count ?? 1) <= limit;
  } catch {
    return true;
  }
}

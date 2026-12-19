/**
 * Small in-memory sliding-window limiter for sensitive server actions.
 * It is per server instance (serverless instances do not share memory), so it is a
 * first line of defence only; some sensitive writes also have database-side limits.
 */
type Bucket = { hits: number[]; windowMs: number };
const MAX_BUCKETS = 5000;
const buckets = new Map<string, Bucket>();

function pruneExpired(now: number): void {
  for (const [key, bucket] of buckets) {
    bucket.hits = bucket.hits.filter((hit) => now - hit < bucket.windowMs);
    if (!bucket.hits.length) buckets.delete(key);
  }
}

function capacityRetryAfter(now: number): number {
  let nextExpiry = Number.POSITIVE_INFINITY;
  for (const bucket of buckets.values()) nextExpiry = Math.min(nextExpiry, bucket.hits[0] + bucket.windowMs);
  return Number.isFinite(nextExpiry) ? Math.max(1, nextExpiry - now) : 1;
}

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): { ok: boolean; retryAfterMs: number } {
  const bucket = buckets.get(key);
  const hits = (bucket?.hits ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    buckets.set(key, { hits, windowMs });
    return { ok: false, retryAfterMs: Math.max(1, windowMs - (now - hits[0])) };
  }
  if (!bucket && buckets.size >= MAX_BUCKETS) {
    pruneExpired(now);
    if (buckets.size >= MAX_BUCKETS) return { ok: false, retryAfterMs: capacityRetryAfter(now) };
  }
  hits.push(now);
  buckets.set(key, { hits, windowMs });
  return { ok: true, retryAfterMs: 0 };
}

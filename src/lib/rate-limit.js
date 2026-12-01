/**
 * A small in-memory rate limiter for the auth endpoints.
 *
 * This is deliberately simple: a fixed window per IP and action. The limit is
 * a speed bump for guessing attacks, not a durable security control. A server
 * restart clears the buckets; running more than one API instance would need a
 * shared store.
 */

/** @type {Map<string, { count: number, resetAt: number }>} */
const buckets = new Map();

const MAX_BUCKETS = 5_000;

/**
 * @param {string} key
 * @param {{ limit?: number, windowMs?: number }} [options]
 * @returns {{ allowed: boolean, remaining: number, retryAfter: number }}
 */
export function consume(key, { limit = 20, windowMs = 15 * 60 * 1000 } = {}) {
	const now = Date.now();
	let bucket = buckets.get(key);

	if (!bucket || now >= bucket.resetAt) {
		bucket = { count: 0, resetAt: now + windowMs };
		buckets.set(key, bucket);
	}

	bucket.count += 1;

	if (buckets.size > MAX_BUCKETS) {
		for (const [storedKey, stored] of buckets) {
			if (now >= stored.resetAt) buckets.delete(storedKey);
		}
	}

	return {
		allowed: bucket.count <= limit,
		remaining: Math.max(0, limit - bucket.count),
		retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
	};
}

/**
 * Build a bucket key from the client address and an action name. Render and
 * most proxies put the original address first in x-forwarded-for.
 *
 * @param {import('hono').Context} c
 * @param {string} scope
 * @returns {string}
 */
export function clientKey(c, scope) {
	const forwarded = c.req.header('x-forwarded-for');
	const address =
		forwarded?.split(',')[0]?.trim() || c.req.header('x-real-ip') || 'unknown-address';

	return `${scope}:${address}`;
}

import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { describe, it } from 'node:test';

import { consume } from '../src/lib/rate-limit.js';

describe('consume', () => {
	it('allows up to the limit and then reports a retry delay', () => {
		const key = `test-limit-${Math.random()}`;

		assert.equal(consume(key, { limit: 2 }).allowed, true);
		assert.equal(consume(key, { limit: 2 }).allowed, true);

		const blocked = consume(key, { limit: 2 });
		assert.equal(blocked.allowed, false);
		assert.ok(blocked.retryAfter > 0);
	});

	it('keeps separate keys independent', () => {
		const first = `test-a-${Math.random()}`;
		const second = `test-b-${Math.random()}`;

		consume(first, { limit: 1 });
		assert.equal(consume(first, { limit: 1 }).allowed, false);
		assert.equal(consume(second, { limit: 1 }).allowed, true);
	});

	it('starts a fresh window after it expires', async () => {
		const key = `test-window-${Math.random()}`;

		assert.equal(consume(key, { limit: 1, windowMs: 20 }).allowed, true);
		assert.equal(consume(key, { limit: 1, windowMs: 20 }).allowed, false);

		await delay(30);
		assert.equal(consume(key, { limit: 1, windowMs: 20 }).allowed, true);
	});
});

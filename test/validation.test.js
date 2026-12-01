import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { HttpError } from '../src/lib/http.js';
import {
	requireEmail,
	requireGameId,
	requirePassword,
	requireShotCoordinates
} from '../src/lib/validation.js';

/**
 * @param {() => unknown} call
 * @param {number} status
 */
function expectHttpError(call, status) {
	assert.throws(call, (error) => error instanceof HttpError && error.status === status);
}

describe('requireEmail', () => {
	it('trims and lower-cases a valid address', () => {
		assert.equal(requireEmail('  Player@Example.COM '), 'player@example.com');
	});

	it('rejects non-strings, including Mongo operator objects', () => {
		expectHttpError(() => requireEmail({ $ne: null }), 400);
		expectHttpError(() => requireEmail(['a@b.co']), 400);
		expectHttpError(() => requireEmail(null), 400);
	});

	it('rejects malformed and oversized addresses', () => {
		expectHttpError(() => requireEmail('not-an-email'), 400);
		expectHttpError(() => requireEmail(`${'a'.repeat(250)}@b.co`), 400);
	});
});

describe('requirePassword', () => {
	it('accepts 8 to 128 characters exactly as typed', () => {
		assert.equal(requirePassword('  spaces  '), '  spaces  ');
		assert.equal(requirePassword('12345678'), '12345678');
	});

	it('rejects short, long, and non-string passwords', () => {
		expectHttpError(() => requirePassword('short'), 400);
		expectHttpError(() => requirePassword('x'.repeat(129)), 400);
		expectHttpError(() => requirePassword({ $ne: null }), 400);
	});
});

describe('requireShotCoordinates', () => {
	it('accepts whole numbers from 0 to 9', () => {
		assert.deepEqual(requireShotCoordinates({ x: 0, y: 9 }), { x: 0, y: 9 });
	});

	it('rejects strings, objects, fractions, and out-of-range numbers', () => {
		expectHttpError(() => requireShotCoordinates({ x: '1', y: 2 }), 400);
		expectHttpError(() => requireShotCoordinates({ x: { $gt: -1 }, y: 2 }), 400);
		expectHttpError(() => requireShotCoordinates({ x: 1.5, y: 2 }), 400);
		expectHttpError(() => requireShotCoordinates({ x: 10, y: 2 }), 400);
		expectHttpError(() => requireShotCoordinates({ x: -1, y: 2 }), 400);
		expectHttpError(() => requireShotCoordinates({}), 400);
	});
});

describe('requireGameId', () => {
	it('accepts a 24-character hex id', () => {
		assert.equal(
			requireGameId('6B0DEE8F90E40480213B5806'),
			'6B0DEE8F90E40480213B5806'
		);
	});

	it('returns 404 for invalid ids instead of letting ObjectId throw a 500', () => {
		expectHttpError(() => requireGameId('banana'), 404);
		expectHttpError(() => requireGameId('123456789012'), 404);
		expectHttpError(() => requireGameId('zzzzzzzzzzzzzzzzzzzzzzzz'), 404);
		expectHttpError(() => requireGameId({ $ne: null }), 404);
	});
});

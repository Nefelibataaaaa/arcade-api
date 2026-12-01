import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

// Keep the test fast while still exercising real bcrypt.
process.env.BCRYPT_ROUNDS = '10';

const {
	reallyReallySecureHashPassword,
	reallyReallySecureVerifyPassword,
	reallyReallySecureWastePasswordTime,
	reallyReallySecureCreateSessionToken,
	reallyReallySecureHashSessionToken
} = await import('../src/lib/password.js');

describe('bcrypt helpers', () => {
	it('hashes a password and verifies the right one only', async () => {
		const hash = await reallyReallySecureHashPassword('correct-horse-battery');

		assert.notEqual(hash, 'correct-horse-battery');
		assert.equal(hash.startsWith('$2'), true);
		assert.equal(await reallyReallySecureVerifyPassword('correct-horse-battery', hash), true);
		assert.equal(await reallyReallySecureVerifyPassword('wrong-password', hash), false);
	});

	it('can burn time on a missing account without throwing', async () => {
		await assert.doesNotReject(reallyReallySecureWastePasswordTime('anything'));
	});
});

describe('session tokens', () => {
	it('creates long random tokens and stores only a stable digest', () => {
		const first = reallyReallySecureCreateSessionToken();
		const second = reallyReallySecureCreateSessionToken();

		assert.equal(typeof first, 'string');
		assert.ok(first.length >= 40);
		assert.notEqual(first, second);
		assert.equal(
			reallyReallySecureHashSessionToken(first),
			reallyReallySecureHashSessionToken(first)
		);
		assert.notEqual(
			reallyReallySecureHashSessionToken(first),
			reallyReallySecureHashSessionToken(second)
		);
		assert.match(reallyReallySecureHashSessionToken(first), /^[0-9a-f]{64}$/);
	});
});

/**
 * Opaque server-side sessions.
 *
 * The browser only ever holds a random `sid`. The database stores a SHA-256
 * digest of that value in `_id`, along with an expiry. A TTL index removes
 * expired rows in the background, and every lookup also checks `expiresAt` so
 * a lagging TTL monitor can never authenticate a stale session.
 */

import { db } from '../db.js';
import { config } from '../config.js';
import {
	reallyReallySecureCreateSessionToken,
	reallyReallySecureHashSessionToken
} from '../lib/password.js';
import { findUserById } from './users.js';

const sessions = db.collection('sessions');

/**
 * @param {import('mongodb').ObjectId} userId
 * @returns {Promise<{ token: string, expiresAt: Date }>}
 */
export async function createSession(userId) {
	const token = reallyReallySecureCreateSessionToken();
	const now = new Date();
	const expiresAt = new Date(now.getTime() + config.sessionTtlMs);

	await sessions.insertOne({
		_id: /** @type {any} */ (reallyReallySecureHashSessionToken(token)),
		userId,
		createdAt: now,
		expiresAt
	});

	return { token, expiresAt };
}

/**
 * Resolve a raw token to the user it belongs to, or `null`.
 *
 * @param {string | null} token
 * @returns {Promise<import('./users.js').UserDocument | null>}
 */
export async function findUserBySessionToken(token) {
	if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;

	const session = await sessions.findOne({
		_id: /** @type {any} */ (reallyReallySecureHashSessionToken(token)),
		expiresAt: { $gt: new Date() }
	});

	if (!session) return null;

	return findUserById(session.userId);
}

/**
 * Delete one session. Deleting a missing or expired session is not an error:
 * logout stays idempotent and always returns 200.
 *
 * @param {string | null} token
 * @returns {Promise<void>}
 */
export async function deleteSession(token) {
	if (typeof token !== 'string' || token.length === 0) return;

	await sessions.deleteOne({
		_id: /** @type {any} */ (reallyReallySecureHashSessionToken(token))
	});
}

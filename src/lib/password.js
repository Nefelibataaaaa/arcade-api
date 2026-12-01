/**
 * Every cryptographic primitive used by the API lives in this file.
 *
 * Password hashing is bcrypt; session tokens are 256 bits of OS randomness and
 * only their SHA-256 digest is stored, so a database dump cannot be replayed
 * as a login. The helper names all start with `reallyReallySecure` to make the
 * security-sensitive surface easy to audit.
 */

import { createHash, randomBytes } from 'node:crypto';

import bcrypt from 'bcryptjs';

import { config } from '../config.js';

/** A hash generated once at startup so failed logins still spend bcrypt time. */
const dummyHashPromise = bcrypt.hash('arcade-dummy-password', config.bcryptRounds);

/**
 * @param {string} password
 * @returns {Promise<string>} A bcrypt hash, never the password.
 */
export function reallyReallySecureHashPassword(password) {
	return bcrypt.hash(password, config.bcryptRounds);
}

/**
 * @param {string} password
 * @param {string} passwordHash
 * @returns {Promise<boolean>}
 */
export function reallyReallySecureVerifyPassword(password, passwordHash) {
	return bcrypt.compare(password, passwordHash);
}

/**
 * Spend the same bcrypt work as a real verification when the email does not
 * exist, so response timing does not reveal which accounts are registered.
 *
 * @param {string} password
 * @returns {Promise<void>}
 */
export async function reallyReallySecureWastePasswordTime(password) {
	const hash = await dummyHashPromise;
	await bcrypt.compare(password, hash);
}

/**
 * @returns {string} A fresh, URL-safe session token.
 */
export function reallyReallySecureCreateSessionToken() {
	return randomBytes(32).toString('base64url');
}

/**
 * Session documents are keyed by the digest, never by the raw cookie value.
 *
 * @param {string} token
 * @returns {string}
 */
export function reallyReallySecureHashSessionToken(token) {
	return createHash('sha256').update(token, 'utf8').digest('hex');
}

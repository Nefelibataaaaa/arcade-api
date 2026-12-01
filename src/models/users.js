/**
 * User persistence. Password hashes never leave this layer except to the
 * login comparison; every response is built with `publicUser`.
 */

import { ObjectId } from 'mongodb';

import { db } from '../db.js';
import { HttpError } from '../lib/http.js';
import { reallyReallySecureHashPassword } from '../lib/password.js';

const users = db.collection('users');

/**
 * @typedef {{
 *   _id: ObjectId,
 *   email: string,
 *   passwordHash: string,
 *   name: string,
 *   avatar: string | null,
 *   createdAt: Date
 * }} UserDocument
 */

/**
 * @param {{ email: string, password: string }} input
 * @returns {Promise<UserDocument>}
 */
export async function createUser({ email, password }) {
	const passwordHash = await reallyReallySecureHashPassword(password);

	/** @type {Omit<UserDocument, '_id'>} */
	const user = {
		email,
		passwordHash,
		name: email.split('@')[0].slice(0, 40),
		avatar: null,
		createdAt: new Date()
	};

	try {
		const result = await users.insertOne(user);
		return { ...user, _id: result.insertedId };
	} catch (error) {
		// The unique index on email is the source of truth. Two simultaneous
		// sign-ups cannot both pass a check-then-insert on the handler.
		if (/** @type {any} */ (error)?.code === 11000) {
			throw new HttpError(409, 'An account with that email already exists.');
		}
		throw error;
	}
}

/**
 * Used by login only; the caller compares the bcrypt hash and then discards it.
 *
 * @param {string} email
 * @returns {Promise<UserDocument | null>}
 */
export function findUserByEmail(email) {
	return /** @type {Promise<UserDocument | null>} */ (users.findOne({ email }));
}

/**
 * @param {ObjectId} id
 * @returns {Promise<UserDocument | null>}
 */
export function findUserById(id) {
	return /** @type {Promise<UserDocument | null>} */ (
		users.findOne({ _id: id }, { projection: { passwordHash: 0 } })
	);
}

/**
 * Build the only user shape that is allowed to reach a client. No hash, no
 * session data, no database internals.
 *
 * @param {Pick<UserDocument, '_id' | 'email' | 'name' | 'avatar'>} user
 * @returns {{ id: string, email: string, name: string, avatar: string | null }}
 */
export function publicUser(user) {
	return {
		id: user._id.toHexString(),
		email: user.email,
		name: user.name,
		avatar: user.avatar ?? null
	};
}

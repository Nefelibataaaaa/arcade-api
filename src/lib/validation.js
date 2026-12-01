/**
 * Request-shape validation.
 *
 * Every value that reaches MongoDB passes through one of these parsers first.
 * Checking `typeof value === 'string'` is what stops a body such as
 * `{ "email": { "$ne": null } }` from being treated as a query operator.
 */

import { ObjectId } from 'mongodb';

import { HttpError } from './http.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;

/**
 * @param {unknown} value
 * @returns {string} A trimmed, lower-cased email address.
 */
export function requireEmail(value) {
	if (typeof value !== 'string') {
		throw new HttpError(400, 'Enter a valid email address.');
	}

	const email = value.trim().toLowerCase();

	if (email.length < 3 || email.length > 254 || !EMAIL_PATTERN.test(email)) {
		throw new HttpError(400, 'Enter a valid email address.');
	}

	return email;
}

/**
 * @param {unknown} value
 * @returns {string} The password exactly as typed (never trimmed).
 */
export function requirePassword(value) {
	if (typeof value !== 'string') {
		throw new HttpError(400, 'Enter a password.');
	}

	if (value.length < 8 || value.length > 128) {
		throw new HttpError(400, 'Password must be between 8 and 128 characters.');
	}

	return value;
}

/**
 * @param {Record<string, unknown>} body
 * @returns {{ x: number, y: number }}
 */
export function requireShotCoordinates(body) {
	const { x, y } = body;

	if (
		typeof x !== 'number' ||
		typeof y !== 'number' ||
		!Number.isInteger(x) ||
		!Number.isInteger(y) ||
		x < 0 ||
		x > 9 ||
		y < 0 ||
		y > 9
	) {
		throw new HttpError(400, 'Shot coordinates must be whole numbers from 0 to 9.');
	}

	return { x, y };
}

/**
 * Validate a game id before it is passed to `new ObjectId(...)`.
 *
 * `ObjectId.isValid` also accepts some non-hex inputs, so the API additionally
 * requires exactly 24 hexadecimal characters. A bad id is a 404, never a 500.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function requireGameId(value) {
	if (
		typeof value !== 'string' ||
		!OBJECT_ID_PATTERN.test(value) ||
		!ObjectId.isValid(value)
	) {
		throw new HttpError(404, 'Game not found.');
	}

	return value;
}

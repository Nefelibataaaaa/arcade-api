/**
 * Session resolution middleware.
 *
 * The API accepts the opaque session id as `Authorization: Bearer <sid>`.
 * SvelteKit sends it that way after reading its own first-party cookie, so the
 * browser never talks to this service directly. A `sid` cookie is also
 * accepted for direct server-to-server testing.
 */

import { HttpError } from '../lib/http.js';
import { findUserBySessionToken } from '../models/sessions.js';

/**
 * @param {import('hono').Context} c
 * @returns {string | null}
 */
function tokenFromRequest(c) {
	const authorization = c.req.header('authorization') ?? '';

	if (authorization.toLowerCase().startsWith('bearer ')) {
		const token = authorization.slice(7).trim();
		if (token) return token;
	}

	const cookie = c.req.header('cookie') ?? '';
	for (const part of cookie.split(';')) {
		const [name, ...rest] = part.trim().split('=');
		if (name !== 'sid') continue;

		const raw = rest.join('=');
		try {
			return decodeURIComponent(raw);
		} catch {
			return raw;
		}
	}

	return null;
}

/**
 * Populate `c.get('user')` when the request carries a valid session; otherwise
 * leave it undefined. Used by the game view, which is public after the game
 * ends but private while it is in progress.
 *
 * @param {import('hono').Context} c
 * @param {import('hono').Next} next
 */
export async function optionalAuth(c, next) {
	const token = tokenFromRequest(c);
	const user = token ? await findUserBySessionToken(token) : null;

	c.set('user', user ?? undefined);
	c.set('sessionToken', token ?? undefined);

	await next();
}

/**
 * Reject the request with 401 unless it carries a valid, unexpired session.
 *
 * @param {import('hono').Context} c
 * @param {import('hono').Next} next
 */
export async function requireAuth(c, next) {
	const token = tokenFromRequest(c);
	const user = token ? await findUserBySessionToken(token) : null;

	if (!user) throw new HttpError(401, 'Authentication required.');

	c.set('user', user);
	c.set('sessionToken', token ?? undefined);

	await next();
}

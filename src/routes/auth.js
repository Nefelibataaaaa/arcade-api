/**
 * Account and session endpoints.
 *
 * The API returns the raw session id exactly once, to the SvelteKit server over
 * a server-to-server request. The browser receives a first-party cookie from
 * SvelteKit and never sees this response.
 */

import { Hono } from 'hono';

import { HttpError, readJson } from '../lib/http.js';
import { clientKey, consume } from '../lib/rate-limit.js';
import { requireEmail, requirePassword } from '../lib/validation.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { createSession, deleteSession } from '../models/sessions.js';
import { createUser, findUserByEmail, publicUser } from '../models/users.js';
import {
	reallyReallySecureVerifyPassword,
	reallyReallySecureWastePasswordTime
} from '../lib/password.js';

export const authRoutes = new Hono();

/**
 * @param {import('hono').Context} c
 * @param {string} scope
 * @param {number} limit
 */
function enforceRateLimit(c, scope, limit) {
	const result = consume(clientKey(c, scope), { limit });

	if (!result.allowed) {
		throw new HttpError(429, 'Too many attempts. Please wait and try again.', {
			'Retry-After': String(result.retryAfter)
		});
	}
}

authRoutes.post('/signup', async (c) => {
	enforceRateLimit(c, 'signup', 20);

	const body = await readJson(c);
	const email = requireEmail(body.email);
	const password = requirePassword(body.password);

	const user = await createUser({ email, password });

	c.header('Location', '/api/auth/me');
	return c.json({ user: publicUser(user) }, 201);
});

authRoutes.post('/login', async (c) => {
	enforceRateLimit(c, 'login', 20);

	const body = await readJson(c);
	const email = requireEmail(body.email);
	const password = requirePassword(body.password);

	const user = await findUserByEmail(email);

	if (!user) {
		await reallyReallySecureWastePasswordTime(password);
		throw new HttpError(401, 'Invalid email or password.');
	}

	const valid = await reallyReallySecureVerifyPassword(password, user.passwordHash);
	if (!valid) {
		throw new HttpError(401, 'Invalid email or password.');
	}

	const { token, expiresAt } = await createSession(user._id);

	return c.json(
		{
			user: publicUser(user),
			sessionId: token,
			expiresAt: expiresAt.toISOString()
		},
		200
	);
});

authRoutes.post('/logout', optionalAuth, async (c) => {
	const token = c.get('sessionToken') ?? null;
	await deleteSession(token);

	// Logout is idempotent: whether the session existed or not, the caller's
	// cookie is useless after this response.
	return c.json({ ok: true }, 200);
});

authRoutes.get('/me', requireAuth, (c) => {
	const user = c.get('user');
	return c.json({ user: publicUser(user) }, 200);
});

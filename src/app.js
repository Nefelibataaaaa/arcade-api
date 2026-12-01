/**
 * The Hono application. Kept separate from server.js so the same app can be
 * mounted by a test harness or a different Node adapter.
 */

import { Hono } from 'hono';

import { HttpError } from './lib/http.js';
import { authRoutes } from './routes/auth.js';
import { gameRoutes } from './routes/games.js';

export const app = new Hono();

app.use('*', async (c, next) => {
	c.header('X-Content-Type-Options', 'nosniff');
	c.header('Referrer-Policy', 'no-referrer');
	await next();
});

app.get('/api/health', (c) => c.json({ ok: true }, 200));

app.route('/api/auth', authRoutes);
app.route('/api/games', gameRoutes);

app.notFound((c) => c.json({ error: 'Not found.' }, 404));

app.onError((error, c) => {
	if (error instanceof HttpError) {
		for (const [name, value] of Object.entries(error.headers)) {
			c.header(name, value);
		}

		return c.json({ error: error.message }, error.status);
	}

	// Never leak stack traces, connection strings, or password material to a
	// client. The full error goes to the server log only.
	console.error('[arcade-api] unhandled error:', error);

	return c.json({ error: 'Internal server error.' }, 500);
});

/**
 * Node entry point for the Hono API.
 *
 * Importing the app also imports db.js, which opens the single MongoDB
 * connection and creates indexes before the first request is served.
 */

import { serve } from '@hono/node-server';

import { app } from './src/app.js';
import { config } from './src/config.js';
import { closeDb } from './src/db.js';

const server = serve(
	{
		fetch: app.fetch,
		port: config.port
	},
	(info) => {
		console.log(`arcade-api listening on http://localhost:${info.port}`);
	}
);

let shuttingDown = false;

/**
 * @param {string} signal
 */
async function shutdown(signal) {
	if (shuttingDown) return;
	shuttingDown = true;

	console.log(`arcade-api received ${signal}; closing server and database connection.`);
	server.close();
	await closeDb();
	process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

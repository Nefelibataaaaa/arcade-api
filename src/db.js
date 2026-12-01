/**
 * The one MongoDB connection for the whole process.
 *
 * Importing this module connects once, pings the server, and creates the
 * indexes the API relies on. Route handlers and models import the exported
 * `db` instead of opening their own clients. If MONGODB_URI is missing or the
 * cluster is unreachable, startup fails loudly rather than serving requests
 * that cannot be persisted.
 */

import { MongoClient } from 'mongodb';

import { config } from './config.js';

if (!config.mongoUri) {
	throw new Error(
		'MONGODB_URI is not set. Copy .env.example to .env and add your MongoDB Atlas connection string.'
	);
}

/**
 * Pull the database name from a mongodb:// or mongodb+srv:// URI. Atlas URIs
 * often end in `/?retryWrites=true`, in which case the caller can set
 * MONGODB_DB explicitly.
 *
 * @param {string} uri
 * @returns {string}
 */
function databaseNameFromUri(uri) {
	const match = uri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/);
	const name = match?.[1]?.trim();
	return name ? decodeURIComponent(name) : '';
}

const client = new MongoClient(config.mongoUri, {
	appName: 'nefelibataaaaa-arcade-api',
	serverSelectionTimeoutMS: 15_000
});

await client.connect();

const database = client.db(config.mongoDbName || databaseNameFromUri(config.mongoUri) || 'arcade');

await database.command({ ping: 1 });

await Promise.all([
	database.collection('users').createIndex({ email: 1 }, { unique: true, name: 'email_unique' }),
	database
		.collection('sessions')
		.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'session_ttl' }),
	database.collection('sessions').createIndex({ userId: 1 }, { name: 'sessions_by_user' }),
	database.collection('games').createIndex({ status: 1, createdAt: -1 }, { name: 'games_by_status' }),
	database
		.collection('games')
		.createIndex({ 'players.userId': 1, updatedAt: -1 }, { name: 'games_by_player' }),
	database
		.collection('boards')
		.createIndex({ gameId: 1, userId: 1 }, { unique: true, name: 'board_per_player' })
]);

/** The shared database handle. Import this; do not call `new MongoClient` elsewhere. */
export const db = database;

/**
 * Close the connection on shutdown or at the end of a test run.
 *
 * @returns {Promise<void>}
 */
export async function closeDb() {
	await client.close();
}

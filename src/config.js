/**
 * Environment configuration for the API.
 *
 * Only this module reads process.env. Everything else imports `config`, which
 * keeps the required variables in one place and makes accidental credential
 * logging easy to avoid.
 */

const DEFAULT_PORT = 3000;
const parsedPort = Number(process.env.PORT);
const parsedRounds = Number(process.env.BCRYPT_ROUNDS);

export const config = Object.freeze({
	port: Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : DEFAULT_PORT,
	mongoUri: process.env.MONGODB_URI ?? '',
	mongoDbName: process.env.MONGODB_DB ?? '',
	bcryptRounds:
		Number.isInteger(parsedRounds) && parsedRounds >= 10 && parsedRounds <= 15
			? parsedRounds
			: 12,
	sessionTtlMs: 7 * 24 * 60 * 60 * 1000
});

/**
 * Small HTTP helpers shared by every route.
 */

/** An error that maps directly to a JSON response. */
export class HttpError extends Error {
	/**
	 * @param {number} status HTTP status code.
	 * @param {string} message Safe, user-facing message.
	 * @param {Record<string, string>} [headers] Extra response headers.
	 */
	constructor(status, message, headers = {}) {
		super(message);
		this.name = 'HttpError';
		this.status = status;
		this.headers = headers;
	}
}

/**
 * Read a JSON object body. The API never trusts the shape of client data:
 * arrays, primitives, malformed JSON, and non-JSON content types are rejected
 * with 400 before any handler sees them.
 *
 * @param {import('hono').Context} c
 * @returns {Promise<Record<string, unknown>>}
 */
export async function readJson(c) {
	const contentType = c.req.header('content-type') ?? '';

	if (!contentType.toLowerCase().includes('application/json')) {
		throw new HttpError(400, 'Send the request body as application/json.');
	}

	/** @type {unknown} */
	let body;
	try {
		body = await c.req.json();
	} catch {
		throw new HttpError(400, 'Request body must be valid JSON.');
	}

	if (!body || typeof body !== 'object' || Array.isArray(body)) {
		throw new HttpError(400, 'Request body must be a JSON object.');
	}

	return /** @type {Record<string, unknown>} */ (body);
}

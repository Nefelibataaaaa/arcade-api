/**
 * Create the two grading accounts on a running API.
 *
 * Usage:
 *   node scripts/seed-test-users.mjs https://your-api.onrender.com
 *
 * The default credentials are printed at the end. Change them in the Canvas
 * submission if you prefer different values. This script only calls the public
 * signup/login endpoints; it never touches MongoDB directly.
 */

const baseArg = process.argv[2] ?? process.env.API_URL ?? 'http://localhost:3000';
const base = baseArg.replace(/\/+$/, '');

const accounts = [
	{ email: 'grader1@example.com', password: 'ArcadeGrade1!' },
	{ email: 'grader2@example.com', password: 'ArcadeGrade2!' }
];

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown }} [options]
 */
async function request(path, { method = 'GET', body } = {}) {
	const headers = {};
	if (body !== undefined) headers['content-type'] = 'application/json';

	return fetch(`${base}${path}`, {
		method,
		headers,
		body: body === undefined ? undefined : JSON.stringify(body)
	});
}

for (const account of accounts) {
	const signup = await request('/api/auth/signup', {
		method: 'POST',
		body: account
	});

	if (signup.status === 201) {
		console.log(`created  ${account.email}`);
	} else if (signup.status === 409) {
		console.log(`exists   ${account.email}`);
	} else {
		const body = await signup.json().catch(() => null);
		console.error(`failed   ${account.email}: ${signup.status} ${body?.error ?? ''}`);
		process.exitCode = 1;
		continue;
	}

	const login = await request('/api/auth/login', {
		method: 'POST',
		body: account
	});

	if (login.status !== 200) {
		console.error(`login failed for ${account.email}: ${login.status}`);
		process.exitCode = 1;
		continue;
	}

	console.log(`verified ${account.email}`);
}

console.log('\nGrading accounts:');
for (const account of accounts) {
	console.log(`  email: ${account.email}  password: ${account.password}`);
}
console.log(`\nAPI: ${base}`);

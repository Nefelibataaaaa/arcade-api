# arcade-api

The Battleship API for **Cheney Gong's Arcade**. It is a Node 22+ service built
with [Hono](https://hono.dev), the official MongoDB driver, and
[`@nefelibataaaaa/arcade-core`](https://www.npmjs.com/package/@nefelibataaaaa/arcade-core)
for the shared Battleship rules.

The API is the only place that knows where either fleet is. The SvelteKit
frontend never receives a ship that has not already been sunk, and the browser
never calls this service directly: SvelteKit forwards the first-party session
server-to-server.

## Local development

```bash
npm install
cp .env.example .env        # then edit MONGODB_URI
npm run dev                 # http://localhost:3000
```

Scripts:

| Script | Command | Purpose |
|---|---|---|
| `npm start` | `node server.js` | Production start (Render uses this). |
| `npm run dev` | `node --watch --env-file=.env server.js` | Restart on change, load `.env`. |
| `npm test` | `node --test` | Run the Node test suite. |

The server listens on `Number(process.env.PORT) || 3000`. Importing `src/db.js`
connects to MongoDB once, pings the cluster, and creates all indexes before the
first request is accepted.

## Environment variables

| Variable | Required | Meaning |
|---|---|---|
| `MONGODB_URI` | yes | MongoDB Atlas connection string. |
| `MONGODB_DB` | no | Database name when the URI does not contain one; defaults to `arcade`. |
| `PORT` | no | Defaults to 3000. Render sets it. |
| `NODE_ENV` | no | Set to `production` on Render. |
| `BCRYPT_ROUNDS` | no | 10-15; defaults to 12. |

`.env` is git-ignored. Never commit a connection string, session secret, or
password.

## Endpoints

All paths are prefixed with `/api`. Authenticated routes expect
`Authorization: Bearer <sessionId>`. Errors are JSON: `{ "error": "message" }`.

| # | Method and path | Auth | Request body | Success | Failure statuses |
|---|---|---|---|---|---|
| 1 | `POST /api/auth/signup` | none | `{ "email", "password" }` | `201 { user }` | 400 invalid input, 409 email taken, 429 rate limited |
| 2 | `POST /api/auth/login` | none | `{ "email", "password" }` | `200 { user, sessionId, expiresAt }` | 400, 401 invalid credentials, 429 |
| 3 | `POST /api/auth/logout` | optional | none | `200 { ok: true }` | — |
| 4 | `GET /api/auth/me` | bearer | none | `200 { user }` | 401 |
| 5 | `GET /api/games` | bearer | none | `200 { waiting, mine }` | 401 |
| 6 | `POST /api/games` | bearer | none | `201 { game }` | 401 |
| 7 | `GET /api/games/:id` | optional | none | `200 { game, yourBoard, opponentBoard, ... }` | 401 anonymous + active, 403 non-player + active, 404 |
| 8 | `POST /api/games/:id/players` | bearer | none | `200 { game }` | 401, 404, 409 already full / already joined |
| 9 | `POST /api/games/:id/shots` | bearer | `{ "x": 0-9, "y": 0-9 }` | `200 { shot, game }` | 400 bad coordinates, 401, 403, 404, 409 repeat shot / not your turn / finished |

`GET /api/games` returns two arrays:

- `waiting` — games waiting for a second player that the caller can join.
- `mine` — every game the caller is in, newest first, with `opponent`, `turn`,
  `yourTurn`, `winner`, and `result` fields.

`GET /api/games/:id` returns the caller's own board in full and the opponent's
board through `toPublicBoard()`: shots and already-sunk ships only. Finished
games are readable by anonymous spectators, but no un-sunk ship is ever sent.
While a game is in progress, only its two players can read it.

`POST /api/games/:id/shots` is the only endpoint that resolves a shot. It
checks, in order: the session, game existence, participation, status, turn,
coordinate bounds, and duplicate shots. It then uses the shared
`isValidShot()` / `updateBoard()` / `isGameComplete()` functions and advances
the turn or declares a winner.

### Coordinates

`x` is the column, `0-9`, displayed as **A-J**. `y` is the row, `0-9`,
displayed as **1-10**. The board is always 10 by 10 with this fleet:

| Ship | Length |
|---|---|
| Carrier | 5 |
| Battleship | 4 |
| Cruiser | 3 |
| Submarine | 3 |
| Destroyer | 2 |

Fleets are always placed by the server. The API never accepts a board from a
client.

## Data model

- `users` — `{ email, passwordHash, name, avatar, createdAt }`, unique index on
  `email`. The hash is bcrypt; no response ever includes it.
- `sessions` — `{ _id: sha256(token), userId, createdAt, expiresAt }` with a
  TTL index on `expiresAt`. The database never stores the raw token. Every
  lookup also requires `expiresAt > now`.
- `games` — public metadata only: players, status (`waiting | active |
  finished`), whose turn it is, winner, revision, last shot summary, timestamps.
  No fleet data.
- `boards` — one document per game and player: `{ gameId, userId, board }`, with
  a unique index on `(gameId, userId)`. This separation is what lets the API
  load only the boards a response actually needs.

Indexes are created in `src/db.js` at startup: unique email, unique board per
player, game status, games by player, and the session TTL.

## Security notes

- Passwords are hashed with bcrypt; all cryptographic helpers live in
  `src/lib/password.js` and are named `reallyReallySecure*`.
- Login failures return the same `401` message whether the email or the
  password was wrong, and a missing account still spends bcrypt time.
- Signup relies on the unique index (MongoDB error 11000 → 409), not on a
  check-then-insert race.
- Sessions expire after seven days; logout deletes the database record, so a
  replayed cookie is useless.
- Auth rate limits: 20 requests per IP per 15 minutes, returning `429` with a
  `Retry-After` header.
- Request bodies are shape-checked (`typeof`, integer ranges, 24-hex game ids)
  before any value is used in a Mongo query, which blocks operator injection.
- CORS is intentionally not enabled. Browsers must talk to SvelteKit; only the
  SvelteKit server calls this API.
- Unhandled errors are logged on the server and return a generic `500` JSON
  response.

## Test accounts for grading

After the API is deployed, two accounts can be created with the included script:

```bash
node scripts/seed-test-users.mjs https://your-api.onrender.com
```

It registers and verifies `grader1@example.com` / `ArcadeGrade1!` and
`grader2@example.com` / `ArcadeGrade2!`. Change these in the Canvas submission
if you prefer different credentials. The script uses the public signup and
login endpoints, so it also confirms the deployed API is reachable.

## Deploying to Render

1. Push this repository to GitHub.
2. Create a **Web Service** on Render pointing at the repo.
3. Runtime: Node; Node version: 24 (`NODE_VERSION=24`).
4. Build command: `npm install`.
5. Start command: `npm start`.
6. Environment variables: `MONGODB_URI`, `NODE_ENV=production`.
7. In MongoDB Atlas → **Network Access**, allow `0.0.0.0/0`, because Render's
   outbound addresses are not fixed on the free tier.
8. The free Render service sleeps after inactivity; the first request after a
   sleep can take about a minute. This is expected.

The dependency on `@nefelibataaaaa/arcade-core` is a normal semver range
(`^1.2.0`), not a `file:` or `npm link` path, so Render installs the published
package.

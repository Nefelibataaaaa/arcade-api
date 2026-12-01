/**
 * Battleship game endpoints.
 *
 * Routes only parse HTTP, call the model layer, and choose status codes. Fleet
 * placement, turn order, hit/miss/sunk resolution, and game completion live in
 * models/games.js and the shared @nefelibataaaaa/arcade-core package.
 */

import { Hono } from 'hono';

import { readJson } from '../lib/http.js';
import { requireShotCoordinates } from '../lib/validation.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { createGame, fireShot, getGameView, joinGame, listGames } from '../models/games.js';

export const gameRoutes = new Hono();

gameRoutes.get('/', requireAuth, async (c) => {
	const user = c.get('user');
	const result = await listGames(user);
	return c.json(result, 200);
});

gameRoutes.post('/', requireAuth, async (c) => {
	const user = c.get('user');
	const game = await createGame(user);

	c.header('Location', `/api/games/${game.id}`);
	return c.json({ game }, 201);
});

gameRoutes.get('/:gameId', optionalAuth, async (c) => {
	const viewer = c.get('user') ?? null;
	const gameId = c.req.param('gameId');
	const view = await getGameView(gameId, viewer);
	return c.json(view, 200);
});

gameRoutes.post('/:gameId/players', requireAuth, async (c) => {
	const user = c.get('user');
	const gameId = c.req.param('gameId');
	const game = await joinGame(gameId, user);
	return c.json({ game }, 200);
});

gameRoutes.post('/:gameId/shots', requireAuth, async (c) => {
	const user = c.get('user');
	const gameId = c.req.param('gameId');
	const body = await readJson(c);
	const { x, y } = requireShotCoordinates(body);
	const result = await fireShot(gameId, user, x, y);

	return c.json(result, 200);
});

/**
 * Game and board persistence plus every server-authoritative Battleship rule.
 *
 * The game document deliberately contains no fleet data. Each player's fleet
 * lives in its own document in the `boards` collection. That separation is the
 * main privacy boundary: a response can be assembled from the viewer's board,
 * a masked view of the opponent's board, and the public game metadata, without
 * ever loading the opponent's hidden ships into the response object.
 */

import { ObjectId } from 'mongodb';

import {
	createRandomBoard,
	isGameComplete,
	isValidShot,
	remainingShipCount,
	toPublicBoard,
	updateBoard
} from '@nefelibataaaaa/arcade-core';

import { db } from '../db.js';
import { HttpError } from '../lib/http.js';
import { requireGameId } from '../lib/validation.js';

const games = db.collection('games');
const boards = db.collection('boards');

/**
 * @typedef {{ userId: ObjectId, email: string }} GamePlayer
 * @typedef {{
 *   _id: ObjectId,
 *   status: 'waiting' | 'active' | 'finished',
 *   players: GamePlayer[],
 *   turn: ObjectId | null,
 *   winnerId: ObjectId | null,
 *   revision: number,
 *   lastShot: {
 *     by: ObjectId,
 *     x: number,
 *     y: number,
 *     result: 'hit' | 'miss' | 'sunk',
 *     shipName: string | null,
 *     at: Date
 *   } | null,
 *   createdAt: Date,
 *   updatedAt: Date
 * }} GameDocument
 * @typedef {{ gameId: ObjectId, userId: ObjectId, board: any, updatedAt: Date }} BoardDocument
 */

/**
 * @param {unknown} value
 * @returns {ObjectId}
 */
function toGameObjectId(value) {
	return new ObjectId(requireGameId(value));
}

/**
 * @param {GamePlayer} player
 * @returns {{ id: string, email: string }}
 */
function playerView(player) {
	return { id: player.userId.toHexString(), email: player.email };
}

/**
 * @param {GameDocument['lastShot']} shot
 */
function lastShotView(shot) {
	if (!shot) return null;

	return {
		by: shot.by.toHexString(),
		x: shot.x,
		y: shot.y,
		result: shot.result,
		shipName: shot.shipName ?? null,
		at: shot.at.toISOString()
	};
}

/**
 * The public shape of a game. It contains no fleet, no board, and no password
 * hash. `viewerId` is used only to label the opponent and the result.
 *
 * @param {GameDocument} game
 * @param {ObjectId | null} viewerId
 */
export function gameSummary(game, viewerId) {
	const viewerKey = viewerId ? viewerId.toHexString() : null;
	const players = game.players.map(playerView);
	const opponent = viewerKey ? players.find((player) => player.id !== viewerKey) ?? null : null;
	const winner = game.winnerId
		? players.find((player) => player.id === game.winnerId?.toHexString()) ?? null
		: null;

	return {
		id: game._id.toHexString(),
		status: game.status,
		players,
		host: players[0] ?? null,
		opponent,
		turn: game.turn ? game.turn.toHexString() : null,
		yourTurn: Boolean(
			viewerKey &&
				game.status === 'active' &&
				game.turn &&
				game.turn.toHexString() === viewerKey
		),
		winner,
		result: winner ? (viewerKey ? (winner.id === viewerKey ? 'won' : 'lost') : 'finished') : null,
		lastShot: lastShotView(game.lastShot),
		createdAt: game.createdAt.toISOString(),
		updatedAt: game.updatedAt.toISOString()
	};
}

/**
 * Create a waiting game and place the creator's fleet immediately. The fleet
 * is generated here, on the server, and never accepted from a client.
 *
 * @param {import('./users.js').UserDocument} user
 * @returns {Promise<ReturnType<typeof gameSummary>>}
 */
export async function createGame(user) {
	const now = new Date();

	/** @type {Omit<GameDocument, '_id'>} */
	const game = {
		status: 'waiting',
		players: [{ userId: user._id, email: user.email }],
		turn: null,
		winnerId: null,
		revision: 0,
		lastShot: null,
		createdAt: now,
		updatedAt: now
	};

	const result = await games.insertOne(game);
	const gameId = result.insertedId;

	await boards.insertOne({
		gameId,
		userId: user._id,
		board: createRandomBoard(),
		updatedAt: now
	});

	return gameSummary({ ...game, _id: gameId }, user._id);
}

/**
 * @param {import('./users.js').UserDocument} user
 * @returns {Promise<{ waiting: ReturnType<typeof gameSummary>[], mine: ReturnType<typeof gameSummary>[] }>}
 */
export async function listGames(user) {
	const [waiting, mine] = await Promise.all([
		games
			.find({ status: 'waiting', 'players.userId': { $ne: user._id } })
			.sort({ createdAt: -1 })
			.limit(25)
			.toArray(),
		games
			.find({ 'players.userId': user._id })
			.sort({ updatedAt: -1 })
			.limit(25)
			.toArray()
	]);

	return {
		waiting: /** @type {GameDocument[]} */ (waiting).map((game) => gameSummary(game, user._id)),
		mine: /** @type {GameDocument[]} */ (mine).map((game) => gameSummary(game, user._id))
	};
}

/**
 * Build the full response for GET /api/games/:id.
 *
 * Participants get:
 *   - `yourBoard`: their own fleet and every shot, revealed in full.
 *   - `opponentBoard`: shots plus only the ships that are already sunk.
 * Finished games are visible to spectators, who get both boards masked.
 *
 * @param {string} rawGameId
 * @param {import('./users.js').UserDocument | null} viewer
 */
export async function getGameView(rawGameId, viewer) {
	const gameId = toGameObjectId(rawGameId);
	const game = /** @type {GameDocument | null} */ (await games.findOne({ _id: gameId }));

	if (!game) throw new HttpError(404, 'Game not found.');

	const viewerIsPlayer = viewer
		? game.players.some((player) => player.userId.equals(viewer._id))
		: false;

	if (!viewerIsPlayer && game.status !== 'finished') {
		throw new HttpError(
			viewer ? 403 : 401,
			viewer
				? 'This battle is only visible to its players until it ends.'
				: 'Sign in to view this battle.'
		);
	}

	if (viewerIsPlayer && viewer) {
		const opponentPlayer = game.players.find((player) => !player.userId.equals(viewer._id));

		const [ownBoard, opponentBoard] = await Promise.all([
			boards.findOne({ gameId, userId: viewer._id }),
			opponentPlayer
				? boards.findOne({ gameId, userId: opponentPlayer.userId })
				: Promise.resolve(null)
		]);

		if (!ownBoard) {
			throw new HttpError(500, 'Your board could not be loaded.');
		}

		return {
			spectator: false,
			game: gameSummary(game, viewer._id),
			yourBoard: /** @type {BoardDocument} */ (ownBoard).board,
			opponentBoard: opponentBoard
				? toPublicBoard(/** @type {BoardDocument} */ (opponentBoard).board)
				: null,
			opponentShipsRemaining: opponentBoard
				? remainingShipCount(/** @type {BoardDocument} */ (opponentBoard).board)
				: null,
			canPlay: Boolean(
				game.status === 'active' && game.turn && game.turn.equals(viewer._id)
			)
		};
	}

	// A finished game viewed by someone who is not a player. Neither board
	// reveals a ship that is still afloat.
	const boardDocuments = /** @type {BoardDocument[]} */ (
		await boards.find({ gameId }).toArray()
	);

	return {
		spectator: true,
		game: gameSummary(game, null),
		boards: boardDocuments.map((document) => {
			const player = game.players.find((candidate) =>
				candidate.userId.equals(document.userId)
			);
			return {
				player: player ? playerView(player) : null,
				board: toPublicBoard(document.board)
			};
		}),
		yourBoard: null,
		opponentBoard: null,
		opponentShipsRemaining: null,
		canPlay: false
	};
}

/**
 * Join a waiting game as the second player. The conditional update is the
 * race guard: only one request can move the game from waiting to active.
 *
 * @param {string} rawGameId
 * @param {import('./users.js').UserDocument} user
 */
export async function joinGame(rawGameId, user) {
	const gameId = toGameObjectId(rawGameId);
	const existing = /** @type {GameDocument | null} */ (await games.findOne({ _id: gameId }));

	if (!existing) throw new HttpError(404, 'Game not found.');

	if (existing.players.some((player) => player.userId.equals(user._id))) {
		throw new HttpError(409, 'You are already in this battle.');
	}

	if (existing.status !== 'waiting') {
		throw new HttpError(409, 'This battle already has two players.');
	}

	const now = new Date();
	const updated = /** @type {GameDocument | null} */ (
		await games.findOneAndUpdate(
			{
				_id: gameId,
				status: 'waiting',
				'players.1': { $exists: false },
				'players.userId': { $ne: user._id }
			},
			{
				$set: {
					status: 'active',
					turn: existing.players[0].userId,
					updatedAt: now
				},
				$push: { players: { userId: user._id, email: user.email } },
				$inc: { revision: 1 }
			},
			{ returnDocument: 'after' }
		)
	);

	if (!updated) {
		const current = await games.findOne({ _id: gameId });
		if (!current) throw new HttpError(404, 'Game not found.');
		throw new HttpError(409, 'This battle already has two players.');
	}

	await boards.updateOne(
		{ gameId, userId: user._id },
		{ $setOnInsert: { board: createRandomBoard(), updatedAt: now } },
		{ upsert: true }
	);

	return gameSummary(updated, user._id);
}

/**
 * Resolve exactly one shot.
 *
 * The order matters:
 *   1. Check the game, player, turn, and duplicate shot on the server.
 *   2. Compute the new board with the shared, pure core functions.
 *   3. Claim the turn with a revision-guarded update so two rapid requests
 *      cannot both fire.
 *   4. Persist the opponent's updated board.
 *
 * @param {string} rawGameId
 * @param {import('./users.js').UserDocument} user
 * @param {number} x
 * @param {number} y
 */
export async function fireShot(rawGameId, user, x, y) {
	const gameId = toGameObjectId(rawGameId);
	const game = /** @type {GameDocument | null} */ (await games.findOne({ _id: gameId }));

	if (!game) throw new HttpError(404, 'Game not found.');

	const isPlayer = game.players.some((player) => player.userId.equals(user._id));
	if (!isPlayer) throw new HttpError(403, 'Only players in this battle can fire.');

	if (game.status === 'finished') {
		throw new HttpError(409, 'This battle has already ended.');
	}

	if (game.status !== 'active') {
		throw new HttpError(409, 'This battle is still waiting for an opponent.');
	}

	if (!game.turn || !game.turn.equals(user._id)) {
		throw new HttpError(409, 'It is not your turn yet.');
	}

	const opponent = game.players.find((player) => !player.userId.equals(user._id));
	if (!opponent) throw new HttpError(409, 'This battle does not have an opponent yet.');

	const opponentBoardDocument = /** @type {BoardDocument | null} */ (
		await boards.findOne({ gameId, userId: opponent.userId })
	);

	if (!opponentBoardDocument) {
		throw new HttpError(409, 'The opponent board is not ready.');
	}

	const currentBoard = opponentBoardDocument.board;

	if (!isValidShot(currentBoard, x, y)) {
		throw new HttpError(409, 'That square has already been fired at.');
	}

	const nextBoard = updateBoard(currentBoard, x, y);
	const shot = nextBoard.shots[nextBoard.shots.length - 1];
	// Only a sinking shot names the ship. A regular hit on a ship that is still
	// afloat must not reveal which vessel it was.
	const shipName =
		shot.result !== 'sunk' || shot.shipId === null
			? null
			: (nextBoard.ships.find((ship) => ship.id === shot.shipId)?.name ?? null);
	const complete = isGameComplete(nextBoard);
	const now = new Date();

	const claimed = /** @type {GameDocument | null} */ (
		await games.findOneAndUpdate(
			{
				_id: gameId,
				status: 'active',
				turn: user._id,
				revision: game.revision
			},
			{
				$set: {
					status: complete ? 'finished' : 'active',
					turn: complete ? null : opponent.userId,
					winnerId: complete ? user._id : null,
					lastShot: {
						by: user._id,
						x,
						y,
						result: shot.result,
						shipName,
						at: now
					},
					updatedAt: now
				},
				$inc: { revision: 1 }
			},
			{ returnDocument: 'after' }
		)
	);

	if (!claimed) {
		throw new HttpError(409, 'The battle changed while you were firing. Reload and try again.');
	}

	await boards.updateOne(
		{ gameId, userId: opponent.userId },
		{ $set: { board: nextBoard, updatedAt: now } }
	);

	return {
		shot: {
			x,
			y,
			result: shot.result,
			shipName
		},
		game: gameSummary(claimed, user._id)
	};
}

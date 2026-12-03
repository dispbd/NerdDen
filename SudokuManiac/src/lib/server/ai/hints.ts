/**
 * AI hint service — explains the next move for the current board using the Vercel AI SDK
 * (provider chosen and failed over by runAi).
 *
 * Prompt v4 (evals/README.md): when the solver can name the next move — a naked or hidden
 * single — the code picks it and computes why it is forced, and the model only explains it.
 * The evals showed models invent reasons when left to analyse the board themselves.
 * Otherwise (a harder position, the player's own mistakes on the board, a non-9×9 grid) the
 * original free-text prompt answers, as before.
 */

import { generateText } from 'ai';
import { runAi } from './provider';
import type { Grid } from '$lib/server/games/sudoku/generator';
import { solve } from '$lib/server/games/sudoku/solver';
import { findSingles, type Move } from '$lib/games/sudoku/singles';
import {
	buildHintPrompt,
	buildSolverHintPrompt,
	HINT_MAX_OUTPUT_TOKENS,
	SOLVER_HINT_MAX_OUTPUT_TOKENS
} from './prompts/hints';

/**
 * The move v4 explains, or null when the solver path does not apply. A wrong digit on the
 * board would make the "proof" cite it, so a board with mistakes goes to the old prompt.
 */
export function pickSolverMove(puzzle: Grid, playerGrid: Grid): Move | null {
	const is9x9 = (g: Grid) => g.length === 9 && g.every((row) => row.length === 9);
	if (!is9x9(puzzle) || !is9x9(playerGrid)) return null;
	const solution = solve(puzzle);
	if (!solution) return null;
	for (let r = 0; r < 9; r++)
		for (let c = 0; c < 9; c++)
			if (playerGrid[r][c] !== 0 && playerGrid[r][c] !== solution[r][c]) return null;
	return findSingles(playerGrid).find((m) => solution[m.row - 1][m.col - 1] === m.digit) ?? null;
}

function hintPrompt(
	puzzle: Grid,
	playerGrid: Grid
): { prompt: string; maxOutputTokens: number; version: 'v1' | 'v4' } {
	const move = pickSolverMove(puzzle, playerGrid);
	if (move) {
		try {
			return {
				prompt: buildSolverHintPrompt(playerGrid, move),
				maxOutputTokens: SOLVER_HINT_MAX_OUTPUT_TOKENS,
				version: 'v4'
			};
		} catch (e) {
			// moveProof refused the move — should not happen for a single from findSingles.
			console.warn('[ai/hint] v4 proof failed, using v1:', (e as Error).message);
		}
	}
	// See HINT_MAX_OUTPUT_TOKENS: reasoning shares this cap with the answer.
	return {
		prompt: buildHintPrompt(puzzle, playerGrid),
		maxOutputTokens: HINT_MAX_OUTPUT_TOKENS,
		version: 'v1'
	};
}

/**
 * Ask the AI tutor for a hint. Throws when no provider produces a complete answer —
 * callers must not charge the player in that case.
 */
export async function getAiHint(puzzle: Grid, playerGrid: Grid): Promise<string> {
	const { prompt, maxOutputTokens, version } = hintPrompt(puzzle, playerGrid);
	const { text } = await runAi(
		async (model, call) => {
			const res = await generateText({ model, prompt, maxOutputTokens, ...call });
			// A truncated or empty answer is a failure of this provider, so throw and let
			// runAi fail over rather than show the player half a sentence.
			if (!res.text.trim() || res.finishReason === 'length') {
				throw new Error(
					`incomplete hint (${version}, finish=${res.finishReason}, ${res.text.length} chars)`
				);
			}
			return res;
		},
		// The player is waiting on a button press, but leave room to fail over once.
		{ deadlineMs: 15_000, attemptMs: 8_000 }
	);

	return text.trim();
}

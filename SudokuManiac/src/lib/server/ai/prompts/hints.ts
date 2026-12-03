/**
 * Prompts for the AI Sudoku tutor. Pure module (no `$env`), so the offline evals
 * (evals/hints) run exactly the prompts production sends.
 */
import type { Grid } from '$lib/games/sudoku/shared';
// Relative, not $lib: the evals load this file through tsx, which has no $lib alias.
import { describeMove, labelledBoard, moveProof, type Move } from '../../../games/sudoku/singles';

/**
 * v4 answers are short and need no analysis of the board: p95 2.0–2.5 s in the evals.
 * The cap only guards against a runaway answer; reasoning models still spend some of it.
 */
export const SOLVER_HINT_MAX_OUTPUT_TOKENS = 1500;

const CONVENTIONS = `Rows r1–r9 go top to bottom, columns c1–c9 left to right. Boxes 1–9 are numbered left to right, top to bottom (box 1 is top-left, box 9 bottom-right). "." is an empty cell.`;

/**
 * Prompt v4: the solver picked the move and computed why it is forced; the model only
 * explains it. In the evals (evals/README.md) this cut explanations with false claims about
 * the board from 67% to 20% for gpt-oss-120b, compared with v3, where the model found the
 * reasons itself. Throws if `move` is not a single on `grid` (moveProof).
 */
export function buildSolverHintPrompt(grid: Grid, move: Move): string {
	return `You are a Sudoku tutor. ${CONVENTIONS}

${labelledBoard(grid)}

The next move, found by a solver: ${describeMove(move)}.
Why it is forced (computed from the board, all true):
${moveProof(grid, move)
	.map((f) => `- ${f}`)
	.join('\n')}

Explain this move to the player in 2-4 sentences, using only the facts above: point to where to look and what rules out the other options.
Do not state anything about the board that is not in the list. Name cells as "row R, column C". Do NOT reveal any other digit.`;
}

/**
 * Analysing a board is reasoning-heavy even at low effort: measured 397–936
 * reasoning tokens for the same board, which share this cap with the answer.
 * At 150 the hint came back empty; at 1000 one in three was cut mid-sentence.
 */
export const HINT_MAX_OUTPUT_TOKENS = 2500;

export function buildHintPrompt(puzzle: Grid, playerGrid: Grid): string {
	const rows = playerGrid
		.map((row, r) =>
			row
				.map((cell, c) => {
					if (puzzle[r][c] !== 0) return cell.toString(); // given
					return cell === 0 ? '.' : cell.toString(); // player-filled or empty
				})
				.join(' ')
		)
		.join('\n');

	return `You are a Sudoku tutor. Here is the current board state (. = empty, numbers = filled):

${rows}

Analyze the board and provide the next logical move using a concise step-by-step explanation (2-4 sentences max).
Point out which row/column/box to focus on and why. Do NOT reveal more than one digit.`;
}

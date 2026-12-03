/**
 * Deterministic Sudoku helpers for scoring hints (9×9 only). They live in the app now
 * (src/lib/games/sudoku/singles.ts), because prompt v4 ships them to production; the
 * evals re-export them so both use the same code.
 */
export {
	boxOf,
	candidates,
	findSingles,
	describeMove,
	labelledBoard,
	type Move,
	type Technique
} from '../../src/lib/games/sudoku/singles.ts';

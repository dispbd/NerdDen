/**
 * Singles on a 9×9 board and the argument that forces each one — the deterministic half of
 * the AI tutor (prompt v4): the code finds the move and why it is forced, the model only
 * puts that into words. Shared by production (server/ai/hints.ts) and the offline evals
 * (evals/hints), so what was measured is what ships.
 *
 * A single is a naked single (the cell has one candidate) or a hidden single (a digit fits
 * only one cell of a row, column or box).
 */
import type { Grid } from './shared';

export type Technique =
	'naked-single' | 'hidden-single-row' | 'hidden-single-col' | 'hidden-single-box';
export type Unit = 'row' | 'col' | 'box';

export interface Move {
	/** 1-based, as players and prompts count */
	row: number;
	col: number;
	digit: number;
	technique: Technique;
	/** 1-based index of the row / column / box that makes it a hidden single */
	unit?: number;
}

const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export const boxOf = (r: number, c: number) => Math.floor(r / 3) * 3 + Math.floor(c / 3);

/** 0-based cells of a unit; index is 1-based like everywhere players see. */
export function unitCells(unit: Unit, index: number): [number, number][] {
	const i = index - 1;
	if (unit === 'row') return DIGITS.map((_, c) => [i, c]);
	if (unit === 'col') return DIGITS.map((_, r) => [r, i]);
	const br = Math.floor(i / 3) * 3;
	const bc = (i % 3) * 3;
	return DIGITS.map((_, k) => [br + Math.floor(k / 3), bc + (k % 3)]);
}

export function candidates(grid: Grid, r: number, c: number): number[] {
	if (grid[r][c] !== 0) return [];
	const used = new Set<number>();
	for (let i = 0; i < 9; i++) {
		used.add(grid[r][i]);
		used.add(grid[i][c]);
	}
	const br = Math.floor(r / 3) * 3;
	const bc = Math.floor(c / 3) * 3;
	for (let i = br; i < br + 3; i++) for (let j = bc; j < bc + 3; j++) used.add(grid[i][j]);
	return DIGITS.filter((n) => !used.has(n));
}

/** All singles available on the board, deduplicated per cell (first technique wins). */
export function findSingles(grid: Grid): Move[] {
	const cand: number[][][] = grid.map((row, r) => row.map((_, c) => candidates(grid, r, c)));
	const moves = new Map<string, Move>();
	const add = (m: Move) => {
		const key = `${m.row},${m.col}`;
		if (!moves.has(key)) moves.set(key, m);
	};

	// Hidden singles first: they are the moves people usually spot.
	const units: { technique: Technique; unit: Unit }[] = [
		{ technique: 'hidden-single-box', unit: 'box' },
		{ technique: 'hidden-single-row', unit: 'row' },
		{ technique: 'hidden-single-col', unit: 'col' }
	];
	for (const { technique, unit } of units) {
		for (let u = 1; u <= 9; u++) {
			for (const d of DIGITS) {
				const spots = unitCells(unit, u).filter(([r, c]) => cand[r][c].includes(d));
				if (spots.length === 1) {
					const [r, c] = spots[0];
					add({ row: r + 1, col: c + 1, digit: d, technique, unit: u });
				}
			}
		}
	}
	for (let r = 0; r < 9; r++)
		for (let c = 0; c < 9; c++)
			if (cand[r][c].length === 1)
				add({ row: r + 1, col: c + 1, digit: cand[r][c][0], technique: 'naked-single' });

	return [...moves.values()];
}

export function describeMove(m: Move): string {
	const cell = `row ${m.row}, column ${m.col}`;
	switch (m.technique) {
		case 'naked-single':
			return `${m.digit} at ${cell}: it is the only digit that fits this cell (naked single)`;
		case 'hidden-single-row':
			return `${m.digit} at ${cell}: in row ${m.unit}, ${m.digit} fits only this cell (hidden single)`;
		case 'hidden-single-col':
			return `${m.digit} at ${cell}: in column ${m.unit}, ${m.digit} fits only this cell (hidden single)`;
		case 'hidden-single-box':
			return `${m.digit} at ${cell}: in box ${m.unit}, ${m.digit} fits only this cell (hidden single)`;
	}
}

/** Board with 1-based row/column labels and box separators. */
export function labelledBoard(grid: Grid): string {
	const header = '     c1 c2 c3   c4 c5 c6   c7 c8 c9';
	const lines = grid.map((row, r) => {
		const cells = row.map((v) => (v === 0 ? '.' : String(v)).padStart(2, ' '));
		const groups = [cells.slice(0, 3), cells.slice(3, 6), cells.slice(6, 9)].map((g) =>
			g.join(' ')
		);
		return `r${r + 1}  ${groups.join(' | ')}`;
	});
	const sep = '    ' + '-'.repeat(header.length - 4);
	return [header, ...lines.slice(0, 3), sep, ...lines.slice(3, 6), sep, ...lines.slice(6)].join(
		'\n'
	);
}

// ------------------------------------------------------------------ proof
const NAME: Record<Unit, string> = { row: 'row', col: 'column', box: 'box' };
const cellName = (r: number, c: number) => `r${r + 1}c${c + 1}`;

function unitsOf(r: number, c: number): [Unit, number][] {
	return [
		['row', r + 1],
		['col', c + 1],
		['box', boxOf(r, c) + 1]
	];
}

/** The first of the cell's row, column, box that already holds `d`, with the cell holding it. */
function blocker(g: Grid, r: number, c: number, d: number, skip?: [Unit, number]) {
	for (const [u, i] of unitsOf(r, c)) {
		if (skip && skip[0] === u && skip[1] === i) continue;
		const at = unitCells(u, i).find(([rr, cc]) => g[rr][cc] === d);
		if (at) return { unit: u, index: i, at };
	}
	return null;
}

/**
 * Why a single is forced, as a short list of facts computed from the board. Every fact
 * names where the blocking digit stands, so the model has nothing to work out (or invent).
 *
 * Hidden single in a unit: every other empty cell of that unit is ruled out for the digit,
 * grouped by the row/column/box that rules it out.
 * Naked single: every other digit is already in the cell's row, column or box.
 * Throws when the move is not a single on this board.
 */
export function moveProof(g: Grid, m: Move): string[] {
	const r0 = m.row - 1;
	const c0 = m.col - 1;

	if (m.technique === 'naked-single') {
		// group the other eight digits by the unit that already holds them
		const groups = new Map<string, string[]>();
		for (const d of DIGITS) {
			if (d === m.digit) continue;
			const b = blocker(g, r0, c0, d);
			if (!b) throw new Error(`not a naked single: ${d} is possible at ${cellName(r0, c0)}`);
			const key = `${NAME[b.unit]} ${b.index}`;
			groups.set(key, [...(groups.get(key) ?? []), `${d} (${cellName(...b.at)})`]);
		}
		return [
			`Cell ${cellName(r0, c0)} is empty.`,
			...[...groups].map(
				([unit, ds]) => `${unit[0].toUpperCase() + unit.slice(1)} already has ${ds.join(', ')}.`
			),
			`So the only digit left for ${cellName(r0, c0)} is ${m.digit}.`
		];
	}

	const unit: Unit =
		m.technique === 'hidden-single-row'
			? 'row'
			: m.technique === 'hidden-single-col'
				? 'col'
				: 'box';
	const index = m.unit!;
	const empty = unitCells(unit, index).filter(([r, c]) => g[r][c] === 0);
	const others = empty.filter(([r, c]) => !(r === r0 && c === c0));
	// group the other empty cells by what rules the digit out of them
	const groups = new Map<string, string[]>();
	for (const [r, c] of others) {
		const b = blocker(g, r, c, m.digit, [unit, index]);
		if (!b) throw new Error(`not a hidden single: ${m.digit} is possible at ${cellName(r, c)}`);
		const key = `${NAME[b.unit]} ${b.index} already has a ${m.digit} (${cellName(...b.at)})`;
		groups.set(key, [...(groups.get(key) ?? []), cellName(r, c)]);
	}
	return [
		`${m.digit} is not yet in ${NAME[unit]} ${index}. Its empty cells: ${empty.map(([r, c]) => cellName(r, c)).join(', ')}.`,
		...[...groups].map(
			([why, cells]) =>
				`${why[0].toUpperCase() + why.slice(1)}, so ${m.digit} cannot go in ${cells.join(', ')}.`
		),
		others.length
			? `So ${cellName(r0, c0)} is the only cell of ${NAME[unit]} ${index} left for ${m.digit}.`
			: `${cellName(r0, c0)} is the last empty cell of ${NAME[unit]} ${index}, so it takes the missing ${m.digit}.`
	];
}

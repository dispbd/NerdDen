import { beforeEach, describe, expect, it, vi } from 'vitest';

const generateText = vi.fn();
vi.mock('ai', () => ({ generateText }));
// runAi just runs the attempt once with a dummy model.
vi.mock('./provider', () => ({
	runAi: (attempt: (m: unknown, c: object) => unknown) => attempt('model', {})
}));

const { getAiHint, pickSolverMove } = await import('./hints');

// A puzzle with a unique solution, and that solution (the classic Wikipedia example).
const PUZZLE = [
	[5, 3, 0, 0, 7, 0, 0, 0, 0],
	[6, 0, 0, 1, 9, 5, 0, 0, 0],
	[0, 9, 8, 0, 0, 0, 0, 6, 0],
	[8, 0, 0, 0, 6, 0, 0, 0, 3],
	[4, 0, 0, 8, 0, 3, 0, 0, 1],
	[7, 0, 0, 0, 2, 0, 0, 0, 6],
	[0, 6, 0, 0, 0, 0, 2, 8, 0],
	[0, 0, 0, 4, 1, 9, 0, 0, 5],
	[0, 0, 0, 0, 8, 0, 0, 7, 9]
];
const SOLUTION = [
	[5, 3, 4, 6, 7, 8, 9, 1, 2],
	[6, 7, 2, 1, 9, 5, 3, 4, 8],
	[1, 9, 8, 3, 4, 2, 5, 6, 7],
	[8, 5, 9, 7, 6, 1, 4, 2, 3],
	[4, 2, 6, 8, 5, 3, 7, 9, 1],
	[7, 1, 3, 9, 2, 4, 8, 5, 6],
	[9, 6, 1, 5, 3, 7, 2, 8, 4],
	[2, 8, 7, 4, 1, 9, 6, 3, 5],
	[3, 4, 5, 2, 8, 6, 1, 7, 9]
];
const copy = (g: number[][]) => g.map((r) => [...r]);

describe('pickSolverMove', () => {
	it('names a single that matches the solution', () => {
		const m = pickSolverMove(PUZZLE, PUZZLE);
		expect(m).not.toBeNull();
		expect(SOLUTION[m!.row - 1][m!.col - 1]).toBe(m!.digit);
	});

	it('steps aside when the player has a wrong digit on the board', () => {
		const board = copy(PUZZLE);
		board[0][2] = 1; // the solution has 4 here
		expect(pickSolverMove(PUZZLE, board)).toBeNull();
	});

	it('steps aside for a non-9×9 grid', () => {
		const small = [
			[1, 0, 0, 0],
			[0, 0, 0, 0],
			[0, 0, 0, 0],
			[0, 0, 0, 0]
		];
		expect(pickSolverMove(small, small)).toBeNull();
	});
});

describe('getAiHint', () => {
	beforeEach(() => generateText.mockReset());

	it('sends the v4 prompt with the solver move and its proof', async () => {
		generateText.mockResolvedValue({ text: 'Look at box 1.', finishReason: 'stop' });
		expect(await getAiHint(PUZZLE, PUZZLE)).toBe('Look at box 1.');
		const { prompt, maxOutputTokens } = generateText.mock.calls[0][0];
		expect(prompt).toContain('The next move, found by a solver:');
		expect(prompt).toContain('Why it is forced');
		expect(maxOutputTokens).toBeLessThan(2500);
	});

	it('falls back to the original prompt when the board has mistakes', async () => {
		generateText.mockResolvedValue({ text: 'Check row 1.', finishReason: 'stop' });
		const board = copy(PUZZLE);
		board[0][2] = 1;
		await getAiHint(PUZZLE, board);
		const { prompt } = generateText.mock.calls[0][0];
		expect(prompt).not.toContain('found by a solver');
		expect(prompt).toContain('Analyze the board');
	});

	it('treats a cut-off answer as a provider failure', async () => {
		generateText.mockResolvedValue({ text: 'Look at', finishReason: 'length' });
		await expect(getAiHint(PUZZLE, PUZZLE)).rejects.toThrow(/incomplete hint \(v4/);
	});
});

/**
 * Scoring, shared by group games, leagues and solo.
 *
 *   Solve bonus   400  for getting the word at all (any number of guesses)
 *   Speed         0–300, falling in a straight line from 300 (instant) to 0 (at the time limit)
 *   Attempts      300 / 250 / 200 / 150 / 100 / 50 for solving on guess 1 / 2 / 3 / 4 / 5 / 6
 *
 *   Maximum 1,000 per word. Not solving scores 0.
 */
export const SOLVE_POINTS = 400;
export const SPEED_MAX = 300;
export const ATTEMPT_MAX = 300;
export const ATTEMPT_STEP = 50;

export type Breakdown = { solve: number; speed: number; attempts: number; total: number };

export const ZERO: Breakdown = { solve: 0, speed: 0, attempts: 0, total: 0 };

export function scoreWord(solved: boolean, guesses: number, timeMs: number | null, limitMs: number): Breakdown {
  if (!solved || timeMs === null) return { ...ZERO };
  const solve = SOLVE_POINTS;
  const speed = Math.round(SPEED_MAX * Math.max(0, 1 - timeMs / limitMs));
  const attempts = Math.max(0, ATTEMPT_MAX - (guesses - 1) * ATTEMPT_STEP);
  return { solve, speed, attempts, total: solve + speed + attempts };
}

import answersData from "./data/answers.json";
import validData from "./data/valid.json";

export const ANSWERS: string[] = answersData as string[];
const VALID = new Set<string>([...(validData as string[]), ...ANSWERS]);

export type Tile = "correct" | "present" | "absent";

export const vowelCount = (w: string) => (w.match(/[aeiou]/g) || []).length;

export function isValidWord(w: string) {
  return /^[a-z]{5}$/.test(w) && VALID.has(w);
}

/** Pick `n` distinct random answers. vowels = null means any vowel count. */
export function pickWords(n: number, vowels: number | null = null): string[] {
  // Local testing only: WR_TEST_WORDS=crane,lymph,... fixes the word order. Never set in production.
  const fixed = typeof process !== "undefined" ? process.env.WR_TEST_WORDS : undefined;
  if (fixed) {
    const list = fixed.split(",");
    return Array.from({ length: n }, (_, i) => list[i % list.length]);
  }
  let pool = vowels === null ? ANSWERS : ANSWERS.filter((w) => vowelCount(w) === vowels);
  if (pool.length === 0) pool = ANSWERS;
  const copy = [...pool];
  const out: string[] = [];
  while (out.length < n) {
    if (copy.length === 0) copy.push(...pool);
    const i = Math.floor(Math.random() * copy.length);
    out.push(copy.splice(i, 1)[0]);
  }
  return out;
}

/** Wordle-style scoring, handling repeated letters correctly. */
export function evaluate(guess: string, answer: string): Tile[] {
  const res: Tile[] = Array(5).fill("absent");
  const left: Record<string, number> = {};
  for (let i = 0; i < 5; i++) {
    if (guess[i] === answer[i]) res[i] = "correct";
    else left[answer[i]] = (left[answer[i]] || 0) + 1;
  }
  for (let i = 0; i < 5; i++) {
    if (res[i] === "correct") continue;
    const c = guess[i];
    if (left[c] > 0) {
      res[i] = "present";
      left[c]--;
    }
  }
  return res;
}

export const VOWEL_OPTIONS: { label: string; value: number | null }[] = [
  { label: "Any", value: null },
  { label: "No vowels", value: 0 },
  { label: "1 vowel", value: 1 },
  { label: "2 vowels", value: 2 },
  { label: "3 vowels", value: 3 },
  { label: "4 vowels", value: 4 },
];

export function formatTime(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  const tenth = Math.floor((ms % 1000) / 100);
  return `${m}:${String(s % 60).padStart(2, "0")}.${tenth}`;
}

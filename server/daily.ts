// The daily board: which match a day gets, and how a score compares with everyone else's.
export const seedOf = (day: number) => Math.imul(day, 0x9e3779b1) ^ 0x5bd1e995;   // only the server has this, so tomorrow's board can't be read out of the page

/** `counts[14]` is how many people scored 14. No names, nothing else. */
export const add = (counts: number[], score: number) => { const c = Array.from({ length: Math.max(counts.length, score + 1) }, (_, i) => counts[i] ?? 0); c[score]++; return c; };
const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
export const standing = (counts: number[], score: number) => ({ players: sum(counts), beat: sum(counts.slice(0, score)) });

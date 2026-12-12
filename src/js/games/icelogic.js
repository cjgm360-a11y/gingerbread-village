// Ice-lake lantern puzzle rules, solver and level generator (pure, testable).
// Lanterns slide in a straight line until they hit a block, another lantern or
// the edge. A lantern that slides over a glowing ice hole drops in and lights up.
import { rng } from '../util.js';

export const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const DLIST = Object.values(DIRS);

export function slide(lv, lanterns, i, [dx, dz]) {
  const { n } = lv;
  const lit = lanternsLit(lv, lanterns);
  if (lit[i]) return null;
  let x = lanterns[i] % n, z = Math.floor(lanterns[i] / n);
  const occ = new Set(lanterns);
  const path = [];
  for (;;) {
    const nx = x + dx, nz = z + dz;
    if (nx < 0 || nz < 0 || nx >= n || nz >= n) break;
    const c = nz * n + nx;
    if (lv.blocks.has(c) || occ.has(c)) break;
    x = nx; z = nz; path.push(c);
    if (lv.targets.includes(c)) break;
  }
  if (!path.length) return null;
  return { to: z * n + x, path };
}
export function lanternsLit(lv, lanterns) { return lanterns.map(c => lv.targets.includes(c)); }
export function solved(lv, lanterns) { return lv.targets.every(t => lanterns.includes(t)); }

const keyOf = (ls) => ls.slice().sort((a, b) => a - b).join(',');
// Breadth-first search; returns the minimum number of pushes or -1.
export function solve(lv, start = lv.start, maxDepth = 16, maxStates = 60000) {
  const seen = new Set([keyOf(start)]);
  let frontier = [start];
  for (let depth = 0; depth <= maxDepth; depth++) {
    const next = [];
    for (const s of frontier) {
      if (solved(lv, s)) return depth;
      for (let i = 0; i < s.length; i++) for (const d of DLIST) {
        const r = slide(lv, s, i, d);
        if (!r) continue;
        const ns = s.slice(); ns[i] = r.to;
        const k = keyOf(ns);
        if (seen.has(k)) continue;
        seen.add(k); next.push(ns);
        if (seen.size > maxStates) return -1;
      }
    }
    frontier = next;
    if (!frontier.length) break;
  }
  return -1;
}
// Hint: the first push of an optimal solution from the current position.
export function hint(lv, start) {
  const seen = new Map([[keyOf(start), null]]);
  let frontier = [start];
  for (let depth = 0; depth < 18 && frontier.length; depth++) {
    const next = [];
    for (const s of frontier) {
      if (solved(lv, s)) {
        let k = keyOf(s), first = null;
        while (seen.get(k)) { first = seen.get(k); k = first.prev; }
        return first ? first.move : null;
      }
      for (let i = 0; i < s.length; i++) for (const [name, d] of Object.entries(DIRS)) {
        const r = slide(lv, s, i, d); if (!r) continue;
        const ns = s.slice(); ns[i] = r.to; const k = keyOf(ns);
        if (seen.has(k)) continue;
        seen.set(k, { prev: keyOf(s), move: { from: s[i], dir: name } }); next.push(ns);
      }
    }
    frontier = next;
  }
  return null;
}

export function generate(seed, { n = 7, lanterns = 2, blocks = [7, 11], par = [4, 7] } = {}) {
  const R = rng(seed);
  const cells = n * n;
  const pick = (used) => { for (;;) { const c = Math.floor(R() * cells); if (!used.has(c)) { used.add(c); return c; } } };
  const used = new Set();
  const nb = blocks[0] + Math.floor(R() * (blocks[1] - blocks[0] + 1));
  const bl = new Set();
  for (let i = 0; i < nb; i++) bl.add(pick(used));
  const targets = [], start = [];
  for (let i = 0; i < lanterns; i++) targets.push(pick(used));
  for (let i = 0; i < lanterns; i++) start.push(pick(used));
  const lv = { n, blocks: bl, targets, start, seed };
  const p = solve(lv, start, par[1] + 1);
  if (p < par[0] || p > par[1]) return null;
  lv.par = p;
  return lv;
}
export function findLevel(seed, opts, tries = 400) {
  for (let k = 0; k < tries; k++) { const lv = generate(seed + k * 7919, opts); if (lv) return lv; }
  return null;
}
export const LEVEL_SPECS = [
  { lanterns: 1, blocks: [5, 7], par: [2, 2] },
  { lanterns: 1, blocks: [6, 9], par: [3, 4] },
  { lanterns: 2, blocks: [6, 9], par: [3, 4] },
  { lanterns: 2, blocks: [7, 10], par: [4, 5] },
  { lanterns: 2, blocks: [8, 11], par: [5, 6] },
  { lanterns: 3, blocks: [7, 10], par: [5, 6] },
  { lanterns: 3, blocks: [8, 11], par: [6, 8] },
  { lanterns: 3, blocks: [8, 12], par: [7, 9] },
];
// Fixed seeds so every player gets the same eight lakes (verified solvable in tests).
export const LEVEL_SEEDS = [11, 23, 37, 41, 59, 61, 73, 89];
export function campaignLevel(i) {
  const lv = findLevel(LEVEL_SEEDS[i] * 1000 + 17, LEVEL_SPECS[i]);
  lv.index = i;
  return lv;
}
export function dailyLevel(dateKeyStr) {
  let h = 0; for (const ch of dateKeyStr) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const lv = findLevel(h % 1000000, { lanterns: 2 + (h % 2), blocks: [8, 11], par: [5, 8] });
  if (lv) lv.daily = dateKeyStr;
  return lv;
}

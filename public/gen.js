// Levels: a generator and a solver. No drawing, no DOM: the same code runs in the page, in a worker and in the tests.
//
// A level is a w×h board with pairs of valves; the player joins every pair with a pipe so that the pipes fill the
// whole board. A good level has exactly one solution, or it is solved by guessing. How a level is made:
//  1. the board is covered with pipes: a snake through every row, then random moves (a pipe's end steps into the end
//     of its neighbour, two pipes join end to end, a long pipe is split, a pipe's tail turns back on itself);
//  2. the layout is polished until no pipe runs alongside itself (two cells of one pipe side by side that are not
//     next to each other along it) and no pipe is shorter than 3: such places are where second solutions hide;
//  3. the solver counts the solutions of the valves alone, up to two; only a level with exactly one is kept.
// The pipes of step 1–2 are then the solution (the hint shows them).
//
// Everything is driven by a seeded random generator and counted in steps, never in time: the same seed makes the
// same level on every device. Any change here changes the levels: bump GEN_VERSION (saved games of another version
// start their level afresh), and the fingerprints in test/gen.test.js will say so.
export const GEN_VERSION = 1;

export function rng(seed) {   // mulberry32
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashSeed(str) {   // FNV-1a
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

export function neighbours(w, h) {
  const nb = [];
  for (let i = 0; i < w * h; i++) {
    const x = i % w, y = (i / w) | 0, a = [];
    if (x > 0) a.push(i - 1);
    if (x < w - 1) a.push(i + 1);
    if (y > 0) a.push(i - w);
    if (y < h - 1) a.push(i + w);
    nb.push(a);
  }
  return nb;
}

// One random change of a layout (a new array; the old one is left alone), or null when the move does not apply.
function mutate(paths, nb, rnd, kmin, kmax, maxLen) {
  const P = paths.map((p) => p.slice());
  const owner = new Map();
  P.forEach((p, i) => p.forEach((c) => owner.set(c, i)));
  const pi = (rnd() * P.length) | 0, p = P[pi], r = rnd();
  if (r < 0.08 && P.length < kmax && p.length >= 6) {   // split a long pipe
    P.push(p.splice(3 + ((rnd() * (p.length - 5)) | 0)));
    return P;
  }
  if (rnd() < 0.5) p.reverse();   // work at its tail
  const a = p[p.length - 1], b = nb[a][(rnd() * nb[a].length) | 0], qi = owner.get(b), q = P[qi];
  if (qi === pi) {   // the tail turns back on its own pipe: the part after b is walked backwards
    const i = p.indexOf(b);
    if (i < p.length - 2) { const tail = p.splice(i + 1).reverse(); p.push(...tail); return P; }
    return null;
  }
  const bHead = q[0] === b, bTail = q[q.length - 1] === b;
  if (!bHead && !bTail) return null;
  if (r < 0.16 && P.length > kmin && p.length + q.length <= maxLen) {   // join two pipes end to end
    if (bTail) q.reverse();
    p.push(...q); P.splice(qi, 1);
    return P;
  }
  if (q.length > 3 && p.length < maxLen) {   // take the neighbour's end cell
    if (bHead) q.shift(); else q.pop();
    p.push(b);
    return P;
  }
  return null;
}

// how far a layout is from a good one: cells of a pipe side by side that are not neighbours along it, short pipes
function badness(paths, w, n, nb) {
  const owner = new Int32Array(n), pos = new Int32Array(n);
  paths.forEach((p, i) => p.forEach((c, k) => { owner[c] = i; pos[c] = k; }));
  let bad = 0;
  for (let c = 0; c < n; c++) for (const d of nb[c]) if (d > c && owner[d] === owner[c] && Math.abs(pos[d] - pos[c]) !== 1) bad++;
  for (const p of paths) if (p.length < 3) bad += 2;
  return bad;
}

function layout(w, h, kmin, kmax, rnd, nb) {
  const n = w * h, maxLen = Math.max(8, Math.ceil((n / kmin) * 1.8));
  let paths = [];
  for (let y = 0; y < h; y++) paths.push(Array.from({ length: w }, (_, x) => y * w + (y % 2 ? w - 1 - x : x)));
  // a free shuffle first (any move), then a polish that only takes moves that make it no worse
  const kTop = Math.max(kmax, h);
  for (let it = 0; it < n * 80; it++) { const m = mutate(paths, nb, rnd, kmin, kTop, maxLen); if (m) paths = m; }
  let bad = badness(paths, w, n, nb);
  for (let it = 0; it < n * 400 && (bad > 0 || paths.length > kmax || paths.length < kmin); it++) {
    const m = mutate(paths, nb, rnd, kmin, kTop, maxLen);
    if (!m) continue;
    const mb = badness(m, w, n, nb);
    const off = (p) => Math.max(0, p.length - kmax) + Math.max(0, kmin - p.length);
    if (mb + off(m) * 3 <= bad + off(paths) * 3) { paths = m; bad = mb; }
  }
  return bad === 0 && paths.length >= kmin && paths.length <= kmax ? paths : null;
}

// Count the solutions of a board with these valves, up to `limit`, in at most `budget` search steps.
// A solution: every cell is used, a valve has one pipe, any other cell two, pipes join valves of one colour, no rings.
// The cells are filled row by row; each decides its links to the right and down. Chains are tracked by their ends
// (mate) and the colour they carry, so a ring or two colours meeting is refused at once.
export function countSolutions(w, h, ends, limit = 2, budget = 3e6) {
  const n = w * h, col = new Int8Array(n).fill(-1);
  ends.forEach(([a, b], c) => { col[a] = c; col[b] = c; });
  const mate = new Int32Array(n), pc = new Int8Array(n), deg = new Int8Array(n);
  for (let i = 0; i < n; i++) { mate[i] = i; pc[i] = col[i]; }
  let found = 0, steps = 0, out = false;
  const need = (i) => (col[i] >= 0 ? 1 : 2);
  const undo = [];
  function link(u, v) {
    if (deg[u] >= need(u) || deg[v] >= need(v)) return false;
    const a = mate[u], b = mate[v];
    if (a === v) return false;   // a ring
    const ca = pc[a], cb = pc[b];
    if (ca >= 0 && cb >= 0 && ca !== cb) return false;
    undo.push(u, mate[u], pc[u], v, mate[v], pc[v], a, mate[a], pc[a], b, mate[b], pc[b]);
    deg[u]++; deg[v]++;
    const c = ca >= 0 ? ca : cb;
    mate[a] = b; mate[b] = a; pc[a] = c; pc[b] = c;
    return true;
  }
  function unlink(u, v) {
    deg[u]--; deg[v]--;
    for (let k = 0; k < 4; k++) { const p = undo.pop(), m = undo.pop(), i = undo.pop(); mate[i] = m; pc[i] = p; }
  }
  function go(i) {
    if (out || found >= limit) return;
    if (++steps > budget) { out = true; return; }
    if (i === n) { found++; return; }
    const x = i % w, y = (i / w) | 0, miss = need(i) - deg[i];
    if (miss < 0) return;
    if (miss === 0) { go(i + 1); return; }
    const R = x < w - 1 ? i + 1 : -1, D = y < h - 1 ? i + w : -1;
    if (miss === 1) {
      if (R >= 0 && link(i, R)) { go(i + 1); unlink(i, R); }
      if (D >= 0 && link(i, D)) { go(i + 1); unlink(i, D); }
      return;
    }
    if (R >= 0 && D >= 0 && link(i, R)) {
      if (link(i, D)) { go(i + 1); unlink(i, D); }
      unlink(i, R);
    }
  }
  go(0);
  return { found, steps, out };
}

// A level: { w, h, ends: [[a, b], …] (cells, a < b), solution: [[a, …, b], …], steps (the solver's work), tries }.
// The pipes are ordered by their first cell (row by row), so the colours spread over the board the same way on
// every level.
export function generate({ w, h, colors: [kmin, kmax], seed, maxTries = 400 }) {
  const rnd = rng(seed), nb = neighbours(w, h);
  for (let tries = 1; tries <= maxTries; tries++) {
    const paths = layout(w, h, kmin, kmax, rnd, nb);
    if (!paths) continue;
    const ends = paths.map((p) => [Math.min(p[0], p[p.length - 1]), Math.max(p[0], p[p.length - 1])]);
    const r = countSolutions(w, h, ends);
    if (r.out || r.found !== 1) continue;
    const order = ends.map((e, i) => i).sort((i, j) => ends[i][0] - ends[j][0]);
    const solution = order.map((i) => (paths[i][0] === ends[i][0] ? paths[i] : paths[i].slice().reverse()));
    return { w, h, ends: order.map((i) => ends[i]), solution, steps: r.steps, tries };
  }
  throw new Error(`no level for ${w}x${h} ${kmin}-${kmax} seed ${seed}`);
}

// The path: the size of the board and the number of colours grow with the level. The boards stand upright (a phone is
// held upright) and keep a cell big enough for a finger on a phone: at most 9 across.
export const LADDER = [
  { upTo: 10, w: 5, h: 5, colors: [4, 5] },
  { upTo: 30, w: 6, h: 6, colors: [5, 6] },
  { upTo: 60, w: 6, h: 8, colors: [6, 8] },
  { upTo: 100, w: 7, h: 9, colors: [7, 9] },
  { upTo: 150, w: 8, h: 10, colors: [9, 11] },
  { upTo: Infinity, w: 9, h: 12, colors: [11, 13] },
];
export const levelSpec = (n) => LADDER.find((s) => n <= s.upTo);
export const levelSeed = (n) => hashSeed(`level:${GEN_VERSION}:${n}`);
export function makeLevel(n) {
  const s = levelSpec(n);
  return { ...generate({ w: s.w, h: s.h, colors: s.colors, seed: levelSeed(n) }), id: `L${n}` };
}

// The puzzle of the day: the same for everybody on that date (the device's own calendar day), one size.
export const DAILY = { w: 7, h: 9, colors: [7, 9] };
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function makeDaily(key) {
  return { ...generate({ ...DAILY, seed: hashSeed(`daily:${GEN_VERSION}:${key}`) }), id: `D${key}` };
}

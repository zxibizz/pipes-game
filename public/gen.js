// Levels: a generator and a solver. No drawing, no DOM: the same code runs in the page, in a worker and in the tests.
//
// A level is a board (topo.js: a grid, perhaps with holes, walls, bridges and edges that lead round) with pairs of
// valves; the player joins every pair with a pipe so that the pipes fill the whole board. A good level has exactly one
// solution, or it is solved by guessing. How a level is made:
//  1. the board's features come first, at random, by the rule of its chapter;
//  2. the board is covered with pipes: links laid at random, then random moves (a pipe's end steps into the end of its
//     neighbour, two pipes join end to end, a long pipe is split, a pipe's tail turns back on itself);
//  3. the layout is polished until no pipe runs alongside itself (two places of one pipe side by side that are not
//     next to each other along it; a wall between them is fine), no pipe is shorter than 3, crosses itself or ends on
//     a bridge: such places are where second solutions hide;
//  4. the solver counts the solutions of the valves alone, up to two; only a level with exactly one is kept, and only
//     if its pipes really go round an edge, when it has such edges. Of a few such levels a hard step of the path takes
//     the one the solver worked on longest, an easy step the one it solved quickest.
// The pipes of step 3 are then the solution (the hint shows them).
//
// Everything is driven by a seeded random generator and counted in steps, never in time: the same seed makes the
// same level on every device. Any change here changes the levels: bump GEN_VERSION (saved games of another version
// start their level afresh), and the fingerprints in test/gen.test.js will say so.
import { makeTopo } from './topo.js';
import { packLevel, packDay } from './pack.js';

export const GEN_VERSION = 2;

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

// One random change of a layout (a new array; the old one is left alone), or null when the move does not apply.
export function mutate(paths, nb, rnd, kmin, kmax, maxLen) {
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

// how far a layout is from a good one: see step 3 above
function badness(paths, topo) {
  const owner = new Int32Array(topo.size).fill(-1), pos = new Int32Array(topo.size);
  paths.forEach((p, i) => p.forEach((c, k) => { owner[c] = i; pos[c] = k; }));
  let bad = 0;
  for (const c of topo.order) for (const d of topo.nb[c]) if (d > c && owner[d] === owner[c] && Math.abs(pos[d] - pos[c]) !== 1) bad++;
  for (let k = topo.n; k < topo.size; k++) if (owner[k] === owner[topo.cell[k]]) bad++;
  for (const p of paths) {
    if (p.length < 3) bad += 2;
    for (const e of [p[0], p[p.length - 1]]) if (topo.isBridge(e)) bad += 2;
  }
  return bad;
}

// links laid at random wherever they make no ring and no fork: pipes of all lengths that cover the board
function scatter(topo, rnd, maxLen) {
  const links = [];
  for (const a of topo.order) for (const b of topo.nb[a]) if (b > a) links.push([a, b]);
  for (let i = links.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [links[i], links[j]] = [links[j], links[i]]; }
  const of = new Map(topo.order.map((c) => [c, [c]]));
  for (const [a, b] of links) {
    const p = of.get(a), q = of.get(b);
    if (p === q || p.length + q.length > maxLen) continue;
    if ((p[0] !== a && p[p.length - 1] !== a) || (q[0] !== b && q[q.length - 1] !== b)) continue;
    if (p[p.length - 1] !== a) p.reverse();
    if (q[0] !== b) q.reverse();
    for (const c of q) { p.push(c); of.set(c, p); }
  }
  return [...new Set(topo.order.map((c) => of.get(c)))];
}

export function layout(topo, kmin, kmax, rnd) {
  const n = topo.count, nb = topo.nb, maxLen = Math.max(8, Math.ceil((n / kmin) * 1.8));
  let paths = scatter(topo, rnd, maxLen);
  const off = (p) => Math.max(0, p.length - kmax) + Math.max(0, kmin - p.length);
  let bad = badness(paths, topo) + off(paths) * 3;
  for (let it = 0; it < n * 400 && bad > 0; it++) {   // only moves that make it no worse
    const m = mutate(paths, nb, rnd, kmin, kmax + 6, maxLen);
    if (!m) continue;
    const mb = badness(m, topo) + off(m) * 3;
    if (mb <= bad) { paths = m; bad = mb; }
  }
  return bad === 0 ? paths : null;
}

// Count the solutions of a board with these valves, up to `limit`, in at most `budget` search steps.
// A solution: every place is used, a valve has one link, any other place two, pipes join valves of one colour, no
// rings. The places are filled in reading order; each decides its links to the places after it. Chains are tracked by
// their ends (mate) and the colour they carry, so a ring or two colours meeting is refused at once.
export function countSolutions(topo, ends, limit = 2, budget = 1e6) {
  const n = topo.size, order = topo.order, col = new Int8Array(n).fill(-1);
  ends.forEach(([a, b], c) => { col[a] = c; col[b] = c; });
  const at = new Int32Array(n), mate = new Int32Array(n), pc = new Int8Array(n), deg = new Int8Array(n);
  order.forEach((i, k) => { at[i] = k; });
  const later = topo.nb.map((list, i) => list.filter((j) => at[j] > at[i]).sort((a, b) => at[a] - at[b]));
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
  function go(k) {
    if (out || found >= limit) return;
    if (++steps > budget) { out = true; return; }
    if (k === order.length) { found++; return; }
    const i = order[k];
    pick(k, i, 0, need(i) - deg[i]);
  }
  // `miss` more links for place i, out of its later neighbours from the j-th on
  function pick(k, i, j, miss) {
    if (miss === 0) { go(k + 1); return; }
    const L = later[i];
    for (; j <= L.length - miss; j++) if (link(i, L[j])) { pick(k, i, j + 1, miss - 1); unlink(i, L[j]); }
  }
  go(0);
  return { found, steps, out };
}

// ---------- the features of a board, by the rules of the chapters ----------
const shuffled = (list, rnd) => {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
// Boards of a shape: is the cell there? x, y from 0; every one is the same left to right.
const SHAPES = [
  (x, y, w, h) => Math.min(x, w - 1 - x) + Math.min(y, h - 1 - y) >= 2,                                   // corners cut
  (x, y, w, h) => !(Math.abs(x - (w - 1) / 2) <= 1 && Math.abs(y - (h - 1) / 2) <= 1),                    // a window
  (x, y, w, h) => !(Math.min(x, w - 1 - x) < 2 && Math.min(y, h - 1 - y) < 2),                            // a cross
  (x, y, w, h) => !(Math.min(x, w - 1 - x) < 1.5 && Math.abs(y - (h - 1) / 2) <= 1),                      // a waist
  (x, y, w, h) => !(Math.abs(x - (w - 1) / 2) < 1 && (y < 2 || y > h - 3)),                               // the letter H
  (x, y, w, h) => !(Math.abs(x - (w - 1) / 2) < 1 && y < 2) && Math.min(x, w - 1 - x) >= y - (h - 3),     // a heart
  (x, y, w, h) => !(Math.abs(x - (w - 1) / 2) < 1 && Math.abs(Math.abs(y - (h - 1) / 2) - h / 4) < 0.8),  // two windows
];
export function connected(topo) {
  const seen = new Uint8Array(topo.size), stack = [topo.order[0]];
  seen[stack[0]] = 1;
  let k = 0;
  while (stack.length) { const c = stack.pop(); k++; for (const d of topo.nb[c]) if (!seen[d]) { seen[d] = 1; stack.push(d); } }
  return k === topo.count;
}
export function features({ w, h, rules }, rnd) {
  const n = w * h, f = {}, there = new Uint8Array(n).fill(1);
  const mixed = rules.length > 1;
  if (rules.includes('shape')) {
    const shape = SHAPES[(rnd() * SHAPES.length) | 0];
    f.holes = [];
    for (let c = 0; c < n; c++) if (!shape(c % w, (c / w) | 0, w, h)) { there[c] = 0; f.holes.push(c); }
  }
  if (rules.includes('wrap')) {
    // rows and columns whose both ends are on the board, no two side by side
    const all = [];
    for (let y = 0; y < h; y++) if (there[y * w] && there[y * w + w - 1]) all.push(['wrapRows', y]);
    for (let x = 0; x < w; x++) if (there[x] && there[(h - 1) * w + x]) all.push(['wrapCols', x]);
    f.wrapRows = []; f.wrapCols = [];
    let left = mixed ? 1 + ((rnd() * 2) | 0) : 1 + Math.round(n / 28);
    for (const [k, i] of shuffled(all, rnd)) if (left && !f[k].includes(i - 1) && !f[k].includes(i + 1)) { f[k].push(i); left--; }
    f.wrapRows.sort((a, b) => a - b); f.wrapCols.sort((a, b) => a - b);
  }
  if (rules.includes('bridge')) {
    f.bridges = [];
    const inner = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const c = y * w + x; if (there[c] && there[c - 1] && there[c + 1] && there[c - w] && there[c + w]) inner.push(c); }
    let left = mixed ? 1 + ((rnd() * 2) | 0) : Math.max(1, Math.round(n / 20));
    for (const c of shuffled(inner, rnd)) {
      if (!left) break;
      if (f.bridges.some((b) => Math.abs((b % w) - (c % w)) <= 1 && Math.abs(((b / w) | 0) - ((c / w) | 0)) <= 1)) continue;
      f.bridges.push(c); left--;
    }
  }
  if (rules.includes('wall')) {
    f.walls = [];
    let left = Math.round(n / (mixed ? 14 : 7));
    for (let guard = 0; guard < 80 && left > 0; guard++) {
      // a straight wall one to three cells long
      const down = rnd() < 0.5, len = Math.min(left, 1 + ((rnd() * 3) | 0));
      const x = (rnd() * (down ? w - 1 : w)) | 0, y = (rnd() * (down ? h : h - 1)) | 0, add = [];
      for (let k = 0; k < len; k++) {
        const cx = down ? x : x + k, cy = down ? y + k : y;
        if (cx >= w || cy >= h) break;
        const a = cy * w + cx, b = down ? a + 1 : a + w;
        if (!there[a] || !there[b] || (f.bridges && (f.bridges.includes(a) || f.bridges.includes(b))) || f.walls.some((q) => q[0] === a && q[1] === b)) break;
        add.push([a, b]);
      }
      if (!add.length) continue;
      const topo = makeTopo({ w, h, ...f, walls: [...f.walls, ...add] });
      if (topo.order.some((c) => topo.nb[c].length < 2) || !connected(topo)) continue;
      f.walls.push(...add); left -= add.length;
    }
  }
  return f;
}

// how many of the level's pipes' steps go round an edge
export function roundTrips(topo, solution) {
  let k = 0;
  for (const p of solution) for (let i = 1; i < p.length; i++) if (topo.way(p[i - 1], p[i]).over) k++;
  return k;
}

// A level: { w, h, holes?, walls?, bridges?, wrapRows?, wrapCols?, ends: [[a, b], …] (places, a < b), solution:
// [[a, …, b], …], steps (the solver's work), tries }. len: the least and the greatest mean length of a pipe — the
// longer, the fewer valves to go by. pick: how many good levels to choose from, and which of them ('hard' | 'easy').
// The pipes are ordered by their first cell (row by row), so the colours spread over the board the same way on every
// level.
export const MAX_COLORS = 13;
export function generate({ w, h, rules = [], len: [lo, hi], pick = 'easy', of = 1, seed, maxTries = 3000 }) {
  const rnd = rng(seed);
  let best = null, good = 0;
  for (let tries = 1; tries <= maxTries; tries++) {
    const f = features({ w, h, rules }, rnd), topo = makeTopo({ w, h, ...f });
    if (!connected(topo) || topo.order.some((c) => topo.nb[c].length < 2)) continue;
    const kmin = Math.min(MAX_COLORS - 1, Math.max(3, Math.floor(topo.count / hi))), kmax = Math.min(MAX_COLORS, Math.max(kmin + 1, Math.round(topo.count / lo)));
    const paths = layout(topo, kmin, kmax, rnd);
    if (!paths) continue;
    const wraps = (f.wrapRows || []).length + (f.wrapCols || []).length;
    if (wraps && roundTrips(topo, paths) < Math.ceil(wraps / 2)) continue;
    const ends = paths.map((p) => [Math.min(p[0], p[p.length - 1]), Math.max(p[0], p[p.length - 1])]);
    const r = countSolutions(topo, ends);
    if (r.out || r.found !== 1) continue;
    good++;
    if (!best || (pick === 'hard' ? r.steps > best.steps : r.steps < best.steps)) {
      const order = ends.map((e, i) => i).sort((i, j) => ends[i][0] - ends[j][0]);
      const solution = order.map((i) => (paths[i][0] === ends[i][0] ? paths[i] : paths[i].slice().reverse()));
      best = { w, h, ...f, ends: order.map((i) => ends[i]), solution, steps: r.steps, tries };
    }
    if (good >= of) return { ...best, tries };
  }
  if (best) return best;
  throw new Error(`no level for ${w}x${h} ${rules} seed ${seed}`);
}

// ---------- the path: chapters, all open from the start, each with a rule of its own ----------
// Within a chapter the levels come in waves: a couple of hard ones, then an easy one to rest on, each wave a little
// higher. The last chapter mixes the rules and never ends. The boards stand upright (a phone is held upright) and keep
// a cell big enough for a finger on a phone: at most 9 across.
const EASY = { len: [4.6, 6], pick: 'easy', of: 2 }, MID = { len: [5.6, 7.4], pick: 'easy', of: 1 }, HARD = { len: [6.6, 9], pick: 'hard', of: 3 };
const step = (size, kind) => { const [w, h] = size.split('x').map(Number); return { w, h, ...kind }; };
const FIRST = [
  step('5x5', EASY), step('5x5', MID), step('5x6', MID), step('6x6', MID), step('6x7', HARD),
  step('6x6', EASY), step('6x8', MID), step('7x8', HARD), step('7x7', EASY), step('7x8', MID),
  step('7x9', HARD), step('6x8', EASY), step('7x9', MID), step('8x9', HARD), step('8x10', HARD),
];
const RULE = [
  step('5x6', EASY), step('6x6', EASY), step('6x7', MID), step('7x7', HARD), step('6x7', EASY),
  step('7x8', MID), step('7x8', HARD), step('6x8', EASY), step('7x9', MID), step('7x9', HARD),
  step('7x8', EASY), step('8x9', MID), step('8x9', HARD), step('7x9', EASY), step('8x10', HARD),
];
const MIX = [step('7x8', EASY), step('7x9', MID), step('8x10', HARD), step('7x9', EASY), step('8x10', MID), step('9x11', HARD)];
export const CHAPTERS = [
  { id: 'plain', rules: [], steps: FIRST },
  { id: 'wall', rules: ['wall'], steps: RULE },
  { id: 'bridge', rules: ['bridge'], steps: RULE },
  { id: 'wrap', rules: ['wrap'], steps: RULE },
  { id: 'shape', rules: ['shape'], steps: RULE },
  { id: 'mix', rules: null, steps: MIX, endless: true },
];
export const chapterLength = (ch) => (CHAPTERS[ch].endless ? Infinity : CHAPTERS[ch].steps.length);
const PAIRS = [['wall', 'bridge'], ['bridge', 'wrap'], ['shape', 'bridge'], ['wall', 'wrap'], ['shape', 'wall'], ['shape', 'wrap'], ['wall', 'bridge', 'wrap']];
export function levelSpec(ch, n) {
  const c = CHAPTERS[ch];
  return { ...c.steps[(n - 1) % c.steps.length], rules: c.rules || PAIRS[(n - 1) % PAIRS.length] };
}
export const levelId = (ch, n) => `L${CHAPTERS[ch].id}-${n}`;
export function makeLevel(ch, n) {
  return { ...generate({ ...levelSpec(ch, n), seed: hashSeed(`level:${GEN_VERSION}:${CHAPTERS[ch].id}:${n}`) }), id: levelId(ch, n) };
}

// The puzzle of the day: the same for everybody on that date (the device's own calendar day), one size, each day
// another rule.
const DAY_RULES = [[], ['wall'], ['bridge'], ['wrap'], ['shape'], ['wall', 'bridge'], ['bridge', 'wrap']];
export const dailySpec = (key) => ({ w: 7, h: 9, ...MID, rules: DAY_RULES[Math.round(Date.parse(`${key}T00:00:00Z`) / 864e5) % DAY_RULES.length] });
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function makeDaily(key) {
  return { ...generate({ ...dailySpec(key), seed: hashSeed(`daily:${GEN_VERSION}:${key}`) }), id: `D${key}` };
}
export function makeById(id) {
  if (id[0] === 'D') return makeDaily(id.slice(1));
  if (id[0] === 'P') return packDay(id.slice(1));
  const [name, n] = id.slice(1).split('-');
  if (name === 'medium' || name === 'hard') return packLevel(name, Number(n));
  return makeLevel(CHAPTERS.findIndex((c) => c.id === name), Number(n));
}

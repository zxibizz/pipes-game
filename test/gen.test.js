import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { generate, countSolutions, makeLevel, makeDaily, makeById, CHAPTERS, chapterLength, dailySpec, levelSpec, roundTrips, rng, GEN_VERSION, MAX_COLORS } from '../public/gen.js';
import { makeTopo } from '../public/topo.js';
import { PACKS } from '../public/packs.js';
import { decode, encode, packLevel, packLength, packDay, rulesOf } from '../public/pack.js';
import { grade } from '../tools/logic.mjs';

const print = (l) => crypto.createHash('sha256').update(JSON.stringify([l.w, l.h, l.holes, l.walls, l.bridges, l.wrapRows, l.wrapCols, l.ends, l.solution])).digest('hex').slice(0, 12);

// A level is the same on every device. A change of these means every saved game and every puzzle of the day changes:
// bump GEN_VERSION and write the new fingerprints here.
test('levels: the same seed makes the same level (fingerprints of GEN_VERSION 2)', () => {
  assert.equal(GEN_VERSION, 2);
  const got = Object.fromEntries(CHAPTERS.map((c, ch) => [c.id, print(makeLevel(ch, 7))]));
  got.day = print(makeDaily('2026-12-01'));
  assert.deepEqual(got, FINGERPRINTS);
  assert.deepEqual(makeById('Lbridge-4'), makeLevel(2, 4));
});

function checkLevel(l, rules, name) {
  const topo = makeTopo(l), seen = new Int8Array(topo.size);
  assert.ok(l.ends.length >= 3 && l.ends.length <= MAX_COLORS, `${name}: colours ${l.ends.length}`);
  l.solution.forEach((p, c) => {
    const [a, b] = l.ends[c];
    assert.equal(p[0], a); assert.equal(p[p.length - 1], b);
    assert.ok(p.length >= 3, `${name}: a pipe of at least 3 cells`);
    for (const e of [a, b]) assert.ok(!topo.isBridge(e), `${name}: a valve on a bridge`);
    for (let i = 0; i < p.length; i++) {
      assert.equal(seen[p[i]], 0, `${name}: a place in two pipes`); seen[p[i]] = 1;
      if (i) assert.ok(topo.nb[p[i - 1]].includes(p[i]), `${name}: a pipe steps to neighbours`);
    }
    assert.ok(!topo.nb[a].includes(b), `${name}: the valves of a pair are side by side`);
  });
  assert.equal(seen.reduce((a, b) => a + b), topo.count, `${name}: the pipes fill the board`);
  const has = { wall: (l.walls || []).length, bridge: (l.bridges || []).length, wrap: roundTrips(topo, l.solution), shape: (l.holes || []).length };
  for (const k of Object.keys(has)) assert.equal(has[k] > 0, rules.includes(k), `${name}: ${k}`);
  const r = countSolutions(topo, l.ends, 2, 1e7);
  assert.equal(r.out, false);
  assert.equal(r.found, 1, `${name}: exactly one solution`);
}

CHAPTERS.forEach((c, ch) => test(`levels: chapter ${c.id} — every level is valid and has one solution`, () => {
  for (let n = 1; n <= Math.min(24, chapterLength(ch)); n++) checkLevel(makeLevel(ch, n), levelSpec(ch, n).rules, `${c.id} ${n}`);
}));
test('levels: two weeks of puzzles of the day', () => {
  for (let d = 1; d <= 14; d++) { const key = `2026-12-${String(d).padStart(2, '0')}`; checkLevel(makeDaily(key), dailySpec(key).rules, key); }
});

// The medium and hard levels. They promise not to be dull: thinking is needed on every one, and few pipes are plain to see.
for (const [mode, least, direct] of [['medium', 40, 0.5], ['hard', 180, 0.45], ['day', 40, 0.5]]) test(`packs: ${mode} — every board is valid, has one solution and makes one think`, () => {
  assert.ok(PACKS[mode].length >= 30);
  assert.equal(new Set(PACKS[mode]).size, PACKS[mode].length, 'no board twice');
  PACKS[mode].forEach((text, i) => {
    const l = decode(text), topo = makeTopo(l), seen = new Set(l.solution.flat()), name = `${mode} ${i + 1}`;
    assert.equal(encode(l), text);
    assert.equal(l.solution.flat().length, topo.count); assert.equal(seen.size, topo.count, `${name}: full`);
    l.solution.forEach((p) => { assert.ok(p.length >= 3); for (let k = 1; k < p.length; k++) assert.ok(topo.nb[p[k - 1]].includes(p[k])); assert.ok(!topo.nb[p[0]].includes(p[p.length - 1])); });
    const r = countSolutions(topo, l.ends, 2, 1e7);
    assert.ok(!r.out && r.found === 1, `${name}: exactly one solution`);
    const g = grade(l);
    assert.ok(g.work >= least && g.direct <= direct * g.k + 0.5 && g.short <= 2, `${name}: ${JSON.stringify(g)}`);
  });
});
test('packs: every rule is there from the first levels, and the day has its board on every date', () => {
  for (const mode of ['medium', 'hard']) assert.deepEqual([...new Set([1, 2, 3, 4, 5].flatMap((n) => rulesOf(packLevel(mode, n))))].sort(), ['bridge', 'shape', 'wall', 'wrap'], mode);
  assert.ok(packLength('hard') >= 30);
  assert.notDeepEqual(packDay('2026-12-22').ends, packDay('2026-12-23').ends);
  assert.deepEqual(makeById('Lhard-3'), packLevel('hard', 3));
});

// all solutions by plain search, for small boards: every pipe in turn, every simple path between its valves
function brute(topo, ends, limit = 1e9) {
  const nb = topo.nb, n = topo.size, used = new Int8Array(n), valve = new Int16Array(n).fill(-1);
  ends.forEach(([a, b], c) => { valve[a] = c; valve[b] = c; });
  let found = 0;
  const walk = (c, at) => {
    if (found >= limit) return;
    if (at === ends[c][1]) { next(c + 1); return; }
    for (const d of nb[at]) {
      if (used[d] || (valve[d] >= 0 && valve[d] !== c)) continue;
      used[d] = 1; walk(c, d); used[d] = 0;
    }
  };
  const next = (c) => { if (c === ends.length) { if (topo.order.every((x) => used[x])) found++; return; } used[ends[c][0]] = 1; walk(c, ends[c][0]); used[ends[c][0]] = 0; };
  for (const [a, b] of ends) { used[a] = 0; used[b] = 0; }
  next(0);
  return found;
}

test('solver: counts the same as plain search on small boards of every kind', () => {
  const rnd = rng(7), some = (list, k) => list.slice().sort(() => rnd() - 0.5).slice(0, k), kinds = { plain: 0, holes: 0, walls: 0, bridges: 0, wrapRows: 0, wrapCols: 0 };
  let unique = 0;
  for (let t = 0; t < 600; t++) {
    const kind = Object.keys(kinds)[t % 6], w = 3 + ((rnd() * 2) | 0), h = 3 + ((rnd() * 2) | 0), n = w * h, k = 2 + ((rnd() * 2) | 0), f = {};
    const all = Array.from({ length: n }, (_, i) => i);
    if (kind === 'holes') f.holes = some(all, 2);
    if (kind === 'walls') f.walls = some(all.filter((c) => c % w < w - 1), 2).map((c) => [c, c + 1]);
    if (kind === 'bridges') f.bridges = some(all.filter((c) => c % w > 0 && c % w < w - 1 && c >= w && c < n - w), 1);
    if (kind === 'wrapRows') f.wrapRows = [(rnd() * h) | 0];
    if (kind === 'wrapCols') f.wrapCols = [(rnd() * w) | 0];
    const topo = makeTopo({ w, h, ...f }), cells = some(topo.order.filter((c) => !topo.isBridge(c)), 2 * k);
    const ends = Array.from({ length: k }, (_, c) => [cells[2 * c], cells[2 * c + 1]]);
    const want = brute(topo, ends);
    assert.equal(countSolutions(topo, ends, 1000, 1e7).found, want, `${w}x${h} ${JSON.stringify(f)} ${JSON.stringify(ends)}`);
    if (want) kinds[kind]++;
    if (want === 1) unique++;
  }
  assert.ok(unique > 10 && Object.values(kinds).every((x) => x > 0), JSON.stringify(kinds));
});

test('generator: the biggest boards are found in a few tries', () => {
  for (let seed = 1; seed <= 4; seed++) assert.ok(generate({ ...levelSpec(5, 6), seed }).tries <= 40);
});

const FINGERPRINTS = {"plain":"e40e1b98e976","wall":"56d11096f2e0","bridge":"57e4ab2ae40c","wrap":"60b0316d0a5a","shape":"3192e2e09c86","mix":"3e26617c7410","day":"9bebce14e5e5"};

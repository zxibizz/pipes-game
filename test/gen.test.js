import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { generate, countSolutions, makeLevel, makeDaily, LADDER, levelSpec, rng, neighbours, GEN_VERSION } from '../public/gen.js';

const print = (l) => crypto.createHash('sha256').update(JSON.stringify([l.w, l.h, l.ends, l.solution])).digest('hex').slice(0, 12);

// A level is the same on every device. A change of these means every saved game and every puzzle of the day changes:
// bump GEN_VERSION and write the new fingerprints here.
test('levels: the same seed makes the same level (fingerprints of GEN_VERSION 1)', () => {
  assert.equal(GEN_VERSION, 1);
  const got = { 1: print(makeLevel(1)), 25: print(makeLevel(25)), 77: print(makeLevel(77)), 160: print(makeLevel(160)), day: print(makeDaily('2026-12-01')) };
  assert.deepEqual(got, FINGERPRINTS);
  assert.deepEqual(makeLevel(42), makeLevel(42));
});

function checkLevel(l, spec) {
  const n = l.w * l.h, seen = new Int8Array(n);
  assert.ok(l.ends.length >= spec.colors[0] && l.ends.length <= spec.colors[1], `colours ${l.ends.length}`);
  l.solution.forEach((p, c) => {
    const [a, b] = l.ends[c];
    assert.equal(p[0], a); assert.equal(p[p.length - 1], b);
    assert.ok(p.length >= 3, 'a pipe of at least 3 cells');
    for (let i = 0; i < p.length; i++) {
      assert.equal(seen[p[i]], 0, 'a cell in two pipes'); seen[p[i]] = 1;
      if (i) assert.ok(neighbours(l.w, l.h)[p[i - 1]].includes(p[i]), 'a pipe steps to neighbours');
    }
    assert.ok(!neighbours(l.w, l.h)[a].includes(b), 'the valves of a pair are not side by side');
  });
  assert.ok(seen.every((x) => x === 1), 'the pipes fill the board');
  const r = countSolutions(l.w, l.h, l.ends, 2, 1e7);
  assert.equal(r.out, false);
  assert.equal(r.found, 1, 'exactly one solution');
}

test('levels: every step of the path makes valid levels with exactly one solution', () => {
  let from = 1;
  for (const s of LADDER) {
    for (const n of [from, from + 3, from + 7]) checkLevel(makeLevel(n), levelSpec(n));
    from = s.upTo + 1;
    if (from > 400) break;
  }
  checkLevel(makeDaily('2026-11-27'), { colors: [7, 9] });
});

// all solutions by plain search, for small boards: every pipe in turn, every simple path between its valves
function brute(w, h, ends, limit = 1e9) {
  const nb = neighbours(w, h), n = w * h, used = new Int8Array(n), valve = new Int16Array(n).fill(-1);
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
  const next = (c) => { if (c === ends.length) { if (used.every((x) => x)) found++; return; } used[ends[c][0]] = 1; walk(c, ends[c][0]); used[ends[c][0]] = 0; };
  for (const [a, b] of ends) { used[a] = 0; used[b] = 0; }
  next(0);
  return found;
}

test('solver: counts the same as plain search on small boards', () => {
  const rnd = rng(7);
  let checked = 0, unique = 0;
  for (let t = 0; t < 300; t++) {
    const w = 3 + ((rnd() * 2) | 0), h = 3 + ((rnd() * 2) | 0), n = w * h, k = 2 + ((rnd() * 2) | 0);
    const cells = Array.from({ length: n }, (_, i) => i).sort(() => rnd() - 0.5).slice(0, 2 * k);
    const ends = Array.from({ length: k }, (_, c) => [cells[2 * c], cells[2 * c + 1]]);
    const want = brute(w, h, ends);
    const got = countSolutions(w, h, ends, 1000, 1e7).found;
    assert.equal(got, want, `${w}x${h} ${JSON.stringify(ends)}`);
    checked++; if (want === 1) unique++;
  }
  assert.ok(checked === 300 && unique > 5);
});

test('generator: a level is found for the hardest step in a few tries', () => {
  const s = LADDER[LADDER.length - 1];
  for (let seed = 1; seed <= 5; seed++) assert.ok(generate({ w: s.w, h: s.h, colors: s.colors, seed }).tries <= 12);
});

const FINGERPRINTS = {"1":"d9e7b828e1a0","25":"c82cc6763e83","77":"f62558e63cb7","160":"af46ab5d0e46","day":"07613206f5d3"};

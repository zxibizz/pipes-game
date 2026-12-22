#!/usr/bin/env node
// Makes the boards of the medium and hard modes and of their puzzles of the day, once, on a computer: public/packs.js.
//   node tools/craft.mjs <medium|hard|day> <from> <to> <out.jsonl> [seconds a level=40]
// A phone could never do this: thousands of boards are tried for each level, and each is graded by a solver that thinks
// like a person (logic.mjs). A board starts as any other (gen.js), then it is changed little by little — a pipe takes a
// cell from its neighbour, a wall appears, moves or goes — and a change stays when the board got closer to its goal:
// few pipes that are plain to see, no board that solves itself by forced moves, as much thinking as the mode asks for.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { rng, hashSeed, layout, mutate, connected, countSolutions, roundTrips } from '../public/gen.js';
import { makeTopo } from '../public/topo.js';
import { grade } from './logic.mjs';
import { FRAMES } from './frames.mjs';

// work: [from, to] — how much thinking; stuck — how many times a guess inside a guess may be needed; direct — the share
// of pipes that may go the shortest way; len — the mean length of a pipe
export function goal(mode, i) {
  const wave = [0, 0.35, 0.7, 0.15, 0.55, 1][i % 6];   // hard and lighter ones by turns
  if (mode === 'hard') { const p = Math.min(1, i / 30) * 0.6 + wave * 0.4; return { work: [220 + 380 * p, 520 + 900 * p], stuck: p < 0.4 ? 1 : p < 0.75 ? 2 : 4, direct: 0.34, open: 0.25, len: [7.5, 12] }; }
  const p = mode === 'day' ? wave * 0.7 + 0.2 : Math.min(1, i / 30) * 0.6 + wave * 0.4;
  return { work: [50 + 110 * p, 120 + 200 * p], stuck: 0, direct: 0.45, open: 0.36, len: [6, 9] };
}
export function parse(frame) {
  const rows = frame.map.trim().split(/\s+/), h = rows.length, w = rows[0].length, holes = [];
  rows.forEach((r, y) => { if (r.length !== w) throw new Error(`${frame.name}: row ${y}`); [...r].forEach((ch, x) => { if (ch === '#') holes.push(y * w + x); }); });
  return { w, h, holes };
}
const pick = (a, rnd) => a[(rnd() * a.length) | 0];
// bridges and edges that lead round, as the frame asks for
function dress(frame, rnd) {
  const { w, h, holes } = parse(frame), there = (c) => !holes.includes(c), f = { bridges: [], walls: [], wrapRows: [], wrapCols: [] };
  const all = [];
  for (let y = 0; y < h; y++) if (there(y * w) && there(y * w + w - 1)) all.push(['wrapRows', y]);
  for (let x = 0; x < w; x++) if (there(x) && there((h - 1) * w + x)) all.push(['wrapCols', x]);
  for (let g = 0, left = frame.wraps || 0; g < 60 && left; g++) { const [k, i] = pick(all, rnd); if (!f[k].some((j) => Math.abs(i - j) <= 1)) { f[k].push(i); left--; } }
  const inner = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const c = y * w + x; if ([c, c - 1, c + 1, c - w, c + w].every(there)) inner.push(c); }
  for (let g = 0, left = frame.bridges || 0; g < 60 && left; g++) { const c = pick(inner, rnd); if (!f.bridges.some((b) => Math.abs(b % w - c % w) <= 1 && Math.abs((b / w | 0) - (c / w | 0)) <= 1)) { f.bridges.push(c); left--; } }
  return { w, h, holes, ...f };
}
const endsOf = (paths) => paths.map((p) => [Math.min(p[0], p.at(-1)), Math.max(p[0], p.at(-1))]);
// what no level may have, whatever its grade
function sound(paths, topo) {
  for (const p of paths) {
    if (p.length < 3 || topo.isBridge(p[0]) || topo.isBridge(p.at(-1)) || topo.nb[p[0]].includes(p.at(-1))) return false;
    const cells = new Set(p.map((x) => topo.cell[x])); if (cells.size !== p.length) return false;   // over itself on a bridge
  }
  return true;
}
// the distance to the goal: 0 — there; the first digit that matters is the number of solutions
function judge(b, topo, g, log = {}) {
  log.evals++; const t0 = performance.now();
  if (!sound(b.paths, topo)) return { cost: 1e6 };
  const ends = endsOf(b.paths), r = countSolutions(topo, ends, 24, 60000);
  log.count += performance.now() - t0; if (r.out) log.late++;
  if (r.found !== 1 || r.out) return { cost: 2000 + 40 * (r.out ? 30 : r.found) };
  const t1 = performance.now(), s = grade({ ends, solution: b.paths }, topo, g.stuck + 1); log.one++; log.grade += performance.now() - t1;
  if (!s) return { cost: 1e6 };
  const over = (x, lim) => Math.max(0, x - lim);
  const cost = 500 * over(g.work[0], s.work) / g.work[0] + 200 * over(s.work, g.work[1]) / g.work[1] + 150 * over(s.stuck, g.stuck)
    + 90 * over(s.direct, Math.floor(g.direct * s.k)) + 120 * over(s.short, 1) + 400 * over(s.open, g.open) + 6 * b.walls.length;
  return { cost, s, there: s.work >= g.work[0] && s.work <= g.work[1] && s.stuck <= g.stuck && s.direct <= g.direct * s.k && s.short <= 1 && s.open <= g.open };
}
export function craft(mode, i, seconds) {
  const g = goal(mode, i), frames = FRAMES[mode], frame = frames[i % frames.length], t0 = Date.now();
  let top = null; const log = { runs: 0, evals: 0, one: 0, count: 0, grade: 0, late: 0 };
  for (let run = 0; Date.now() - t0 < seconds * 1000; run++) {
    const rnd = rng(hashSeed(`craft:${mode}:${i}:${run}`)), base = dress(frame, rnd);
    let topo = makeTopo(base);
    if (!connected(topo) || topo.order.some((c) => topo.nb[c].length < 2)) continue;
    const kmin = Math.max(4, Math.round(topo.count / g.len[1])), kmax = Math.min(12, Math.max(kmin + 1, Math.round(topo.count / g.len[0])));
    log.runs++;
    const first = layout(topo, kmin, kmax, rnd);
    if (!first) continue;
    let b = { ...base, paths: first }, j = judge(b, topo, g, log), heat = 60, still = 0;
    const until = Math.min(t0 + seconds * 1000, Date.now() + seconds * 350), maxWalls = frame.walls ?? 6;
    while (Date.now() < until && still < 900) {
      heat = Math.max(4, heat * 0.997); still++;
      let c, ct = topo;
      const r = rnd();
      if (r < 0.75) {
        let P = b.paths;
        for (let k = 1 + ((rnd() * 3) | 0); k; k--) P = mutate(P, topo.nb, rnd, kmin, kmax, Math.ceil(topo.count / kmin * 2)) || P;
        if (P === b.paths || P.length > kmax || P.length < kmin) continue;
        c = { ...b, paths: P };
      } else {   // a wall between two cells no pipe passes between: it takes other solutions away
        const walls = b.walls.slice();
        if (walls.length && (r < 0.87 || walls.length >= maxWalls)) walls.splice((rnd() * walls.length) | 0, 1);
        if (r > 0.81 && walls.length < maxWalls) {
          const x = pick(topo.order.filter((q) => q < topo.n), rnd), y = rnd() < 0.5 ? x + 1 : x + b.w;
          if (y >= topo.n || (y === x + 1 && y % b.w === 0) || b.holes.includes(y) || topo.isBridge(x) || topo.isBridge(y) || walls.some(([p, q]) => p === x && q === y)) continue;
          if (b.paths.some((p) => { const k = p.indexOf(x); return k >= 0 && (p[k - 1] === y || p[k + 1] === y); })) continue;
          walls.push([x, y]);
        }
        c = { ...b, walls }; ct = makeTopo(c);
        if (ct.order.some((q) => ct.nb[q].length < 2)) continue;
      }
      const cj = judge(c, ct, g, log);
      if (cj.cost < j.cost) still = 0;
      if (cj.cost <= j.cost || rnd() < Math.exp((j.cost - cj.cost) / heat)) { b = c; j = cj; topo = ct; }
      const wraps = b.wrapRows.length + b.wrapCols.length;
      if (j.s && (!wraps || roundTrips(topo, b.paths) >= wraps) && (!top || j.cost < top.j.cost)) top = { b, j };
      if (top && top.j.there && Date.now() - t0 > seconds * 400) break;
    }
    if (top && top.j.there && Date.now() - t0 > seconds * 400) break;
  }
  if (process.env.LOG) console.log(mode, i, JSON.stringify(log), top && top.j.cost);
  if (!top) return null;
  const { paths, ...board } = top.b, ends = endsOf(paths), order = ends.map((e, k) => k).sort((x, y) => ends[x][0] - ends[y][0]);
  // the bridges keep their order: the number of the place under a bridge comes from it (topo.js)
  for (const k of ['holes', 'walls', 'bridges', 'wrapRows', 'wrapCols']) if (!board[k].length) delete board[k]; else if (k !== 'bridges') board[k].sort((x, y) => (x[0] ?? x) - (y[0] ?? y));
  return { mode, i, name: frame.name, ok: !!top.j.there, grade: top.j.s, level: { ...board, ends: order.map((k) => ends[k]), solution: order.map((k) => (paths[k][0] === ends[k][0] ? paths[k] : paths[k].slice().reverse())) } };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, from, to, out, sec = 40] = process.argv.slice(2);
  for (let i = +from; i < +to; i++) {
    const l = craft(mode, i, +sec);
    console.log(mode, i, l ? `${l.name} ${l.level.w}x${l.level.h} ${l.ok ? 'ok' : 'MISS'} ${JSON.stringify(l.grade)} walls ${(l.level.walls || []).length}` : 'nothing');
    if (l) fs.appendFileSync(out, JSON.stringify(l) + '\n');
  }
}

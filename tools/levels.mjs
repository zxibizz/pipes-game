#!/usr/bin/env node
// Statistics of the levels, chapter by chapter, and of the puzzles of the day: how long one takes to make, how many
// colours, how hard the solver works (the more steps, the more a player has to think), how many tries it took.
//   node tools/levels.mjs [levels of the endless chapter, and days=30] [--each]
import { CHAPTERS, chapterLength, makeLevel, makeDaily, dayKey } from '../public/gen.js';

const many = Number(process.argv[2]) || 30, each = process.argv.includes('--each');
const q = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))];
const run = (name, make, n) => {
  const list = [];
  for (let i = 1; i <= n; i++) {
    const t0 = performance.now(), l = make(i), ms = performance.now() - t0;
    list.push({ ...l, ms });
    if (each) console.log(`  ${name} ${i}: ${l.w}x${l.h} colours ${l.ends.length} steps ${l.steps} tries ${l.tries} ${ms.toFixed(0)} ms`);
  }
  const ms = list.map((l) => l.ms), st = list.map((l) => l.steps), k = list.map((l) => l.ends.length), tr = list.map((l) => l.tries);
  console.log(`${name.padEnd(8)} ms p50 ${q(ms, 0.5).toFixed(0).padStart(4)} p90 ${q(ms, 0.9).toFixed(0).padStart(5)} max ${Math.max(...ms).toFixed(0).padStart(5)} | colours ${Math.min(...k)}–${Math.max(...k)} | solver steps p50 ${q(st, 0.5)} p90 ${q(st, 0.9)} | tries p50 ${q(tr, 0.5)} max ${Math.max(...tr)}`);
};
CHAPTERS.forEach((c, ch) => run(c.id, (n) => makeLevel(ch, n), Math.min(many, chapterLength(ch))));
run('daily', (i) => makeDaily(dayKey(new Date(2026, 11, i))), many);

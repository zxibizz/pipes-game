#!/usr/bin/env node
// Statistics of the levels, step by step of the path and the puzzle of the day: how long one takes to make, how many
// colours, how hard the solver works (the more steps, the more a player has to think), how many tries it took.
//   node tools/levels.mjs [levels per step=40]
import { LADDER, makeLevel, makeDaily } from '../public/gen.js';

const per = Number(process.argv[2]) || 40;
const q = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))];
const row = (name, list) => {
  const ms = list.map((l) => l.ms), st = list.map((l) => l.steps), k = list.map((l) => l.ends.length), tr = list.map((l) => l.tries);
  console.log(`${name.padEnd(22)} ms p50 ${q(ms, 0.5).toFixed(0).padStart(4)} p90 ${q(ms, 0.9).toFixed(0).padStart(4)} max ${Math.max(...ms).toFixed(0).padStart(5)} | colours ${Math.min(...k)}–${Math.max(...k)} | solver steps p50 ${q(st, 0.5)} p90 ${q(st, 0.9)} | tries p50 ${q(tr, 0.5)} max ${Math.max(...tr)}`);
};
let from = 1;
for (const s of LADDER) {
  const to = s.upTo === Infinity ? from + 200 : s.upTo, list = [];
  for (let i = 0; i < per; i++) {
    const n = from + Math.floor((i * (to - from + 1)) / per), t0 = performance.now(), l = makeLevel(n);
    list.push({ ...l, ms: performance.now() - t0 });
  }
  row(`${from}–${s.upTo === Infinity ? '…' : s.upTo} ${s.w}x${s.h}`, list);
  from = s.upTo + 1;
}
const days = [];
for (let i = 0; i < per; i++) {
  const d = new Date(2026, 11, 1 + i), key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const t0 = performance.now(), l = makeDaily(key);
  days.push({ ...l, ms: performance.now() - t0 });
}
row('daily 7x9', days);

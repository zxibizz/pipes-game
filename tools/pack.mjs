#!/usr/bin/env node
// Puts the boards made by tools/craft.mjs into the game: node tools/pack.mjs <folder with <mode>-<i>.json> <PACK_VERSION>
// Within a mode they go from lighter to harder in waves: every group of five is sorted by how much thinking it takes,
// then its lightest comes last, to rest on. A new set of levels: bump PACK_VERSION (saved boards start afresh).
import fs from 'node:fs';
import path from 'node:path';
import { encode } from '../public/pack.js';

const dir = process.argv[2], PACK_VERSION = Number(process.argv[3]), out = {};
if (!dir || !(PACK_VERSION > 0)) { console.error('node tools/pack.mjs <folder> <PACK_VERSION>'); process.exit(1); }
const weight = (l) => l.grade.work + 150 * l.grade.stuck;
for (const mode of ['medium', 'hard', 'day']) {
  let list = fs.readdirSync(dir).filter((f) => f.startsWith(`${mode}-`) && f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))).filter((l) => l.keep !== false);
  if (mode === 'day') list.sort((a, b) => a.i - b.i);
  else {
    list.sort((a, b) => weight(a) - weight(b));
    // groups overlap in weight: a wave climbs, then steps back
    const waves = []; for (let i = 0; i < list.length; i += 5) { const g = list.slice(i, i + 5); if (g.length > 2) g.push(g.shift()); waves.push(...g); }
    list = waves;
  }
  out[mode] = list.map((l) => encode(l.level));
  const w = list.map(weight);
  console.log(mode, list.length, 'thinking', w.join(' '));
}
const body = Object.entries(out).map(([k, l]) => `  ${k}: [\n${l.map((s) => `    '${s}',`).join('\n')}\n  ],`).join('\n');
fs.writeFileSync(new URL('../public/packs.js', import.meta.url), `// Made by tools/craft.mjs and tools/pack.mjs; how to read a line — pack.js. Not edited by hand.\nexport const PACK_VERSION = ${PACK_VERSION};\nexport const PACKS = {\n${body}\n};\n`);

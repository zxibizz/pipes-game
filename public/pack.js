// The levels of the medium and hard modes and their puzzles of the day: made once with tools/craft.mjs, kept in
// packs.js as short strings. No drawing, no DOM.
//   "w,h|holes|walls|bridges|wrapRows|wrapCols|pipes": numbers with commas; a wall is a cell and r (on its right) or
//   d (under it); a pipe is its first place and the directions from there, 0–3 as in topo.js.
import { makeTopo } from './topo.js';
import { PACKS, PACK_VERSION } from './packs.js';
export { PACK_VERSION };

export const packLength = (name) => PACKS[name].length;
const nums = (s) => (s ? s.split(',').map(Number) : []);
const FIELDS = ['holes', 'walls', 'bridges', 'wrapRows', 'wrapCols'];

export function encode(level) {
  const topo = makeTopo(level);
  const walls = (level.walls || []).map(([a, b]) => a + (b === a + 1 ? 'r' : 'd'));
  return [`${level.w},${level.h}`, ...FIELDS.map((k) => (k === 'walls' ? walls : level[k] || []).join(',')),
    level.solution.map((p) => `${p[0]}:${p.slice(1).map((x, i) => topo.way(p[i], x).d).join('')}`).join(' ')].join('|');
}
export function decode(text) {
  const [size, holes, walls, bridges, wrapRows, wrapCols, pipes] = text.split('|'), [w, h] = nums(size), level = { w, h };
  const put = (k, list) => { if (list.length) level[k] = list; };
  put('holes', nums(holes));
  put('walls', (walls ? walls.split(',') : []).map((s) => { const a = parseInt(s, 10); return [a, s.endsWith('r') ? a + 1 : a + w]; }));
  put('bridges', nums(bridges)); put('wrapRows', nums(wrapRows)); put('wrapCols', nums(wrapCols));
  const topo = makeTopo(level);
  level.solution = pipes.split(' ').map((s) => { const [a, dirs] = s.split(':'), p = [Number(a)]; for (const d of dirs) p.push(topo.step(p[p.length - 1], Number(d))); return p; });
  level.ends = level.solution.map((p) => [p[0], p[p.length - 1]]);
  return level;
}
// the rules a level plays by, for the line that explains them
export const rulesOf = (l) => [['bridge', l.bridges], ['wrap', l.wrapRows || l.wrapCols], ['wall', l.walls], ['shape', l.holes]].filter((r) => r[1]).map((r) => r[0]);
export const packLevel = (name, n) => ({ ...decode(PACKS[name][n - 1]), id: `L${name}-${n}` });
// every date has its board; after the last one they start again
export function packDay(key) {
  const i = Math.round(Date.parse(`${key}T00:00:00Z`) / 864e5) % PACKS.day.length;
  return { ...decode(PACKS.day[i]), id: `P${key}` };
}

// The rules of a board, without drawing: pipes, drawing them with a finger, undo, hints, the win. Runs in the tests.
//
// A pipe of colour k is a list of cells that starts at one of its two valves. Drawing:
// - begin(cell): on a valve — that colour's pipe starts afresh from it; on a pipe — it is cut back to that cell and
//   goes on from there; on an empty cell — nothing.
// - move(cell), a neighbour of the pipe's last cell: a cell of the same pipe takes it back to there; the other valve
//   completes it (and it goes no further); another colour's valve stops it; anything else is taken, and a pipe of
//   another colour there is cut. A pipe cut while drawing grows back if the drawn pipe leaves its cells again
//   (everybody is measured against the board as it was when the finger came down).
// - end(): the stroke becomes one step for undo, if it changed anything.
//
// Cells here are places of the board's graph (topo.js): walls, holes, bridges and edges that lead round are all in it.
import { makeTopo } from './topo.js';

export const UNDO_MAX = 200;

export class Board {
  constructor(level, state = null) {
    const { w, h, ends, solution } = level;
    const topo = makeTopo(level);
    Object.assign(this, { w, h, topo, n: topo.size, count: topo.count, ends, solution, k: ends.length });
    this.valve = new Int16Array(this.n).fill(-1);   // cell → colour of its valve, or -1
    ends.forEach(([a, b], c) => { this.valve[a] = c; this.valve[b] = c; });
    this.paths = ends.map(() => []);
    this.history = [];   // undo: earlier paths, newest last
    this.moves = 0;      // strokes that changed something
    this.hints = 0;
    this.drag = null;
    if (state) this.load(state);
  }

  // ---------- reading ----------
  owner() {   // cell → colour of the pipe in it, or -1
    const o = new Int16Array(this.n).fill(-1);
    this.paths.forEach((p, c) => { for (const x of p) o[x] = c; });
    return o;
  }
  other(c, cell) { const [a, b] = this.ends[c]; return cell === a ? b : a; }
  complete(c) {
    const p = this.paths[c];
    return p.length >= 2 && this.valve[p[0]] === c && p[p.length - 1] === this.other(c, p[0]);
  }
  connected() { let n = 0; for (let c = 0; c < this.k; c++) if (this.complete(c)) n++; return n; }
  filled() { return this.paths.reduce((s, p) => s + p.length, 0); }
  solved() { return this.connected() === this.k && this.filled() === this.count; }
  adjacent(a, b) { return this.topo.nb[a].includes(b); }

  // the place a finger on this cell means: on a bridge, the way that has a pipe's end on it, or else any pipe
  placeAt(cell) {
    const u = this.topo.under[cell];
    if (u < 0) return cell;
    const own = this.owner(), isEnd = (x) => own[x] >= 0 && this.paths[own[x]][this.paths[own[x]].length - 1] === x;
    if (isEnd(u) || (own[cell] < 0 && own[u] >= 0)) return u;
    return cell;
  }

  // ---------- drawing ----------
  begin(cell) {
    if (this.drag) this.end();
    const v = this.valve[cell], own = this.owner()[cell];
    let c = -1;
    const before = this.copy();
    if (v >= 0) {
      c = v;
      this.paths[c] = [cell];
    } else if (own >= 0) {
      c = own;
      const p = this.paths[c];
      p.length = p.indexOf(cell) + 1;
    } else return false;
    this.drag = { c, before, base: this.copy() };
    this.cutOthers();
    return true;
  }

  // the colour being drawn and its last cell, or null
  head() {
    if (!this.drag) return null;
    const p = this.paths[this.drag.c];
    return { c: this.drag.c, cell: p[p.length - 1] };
  }

  // one step to a neighbouring cell; returns what happened: 'back', 'grow', 'join' (the other valve), or null
  move(cell) {
    if (!this.drag) return null;
    const c = this.drag.c, p = this.paths[c], last = p[p.length - 1];
    if (cell === last || !this.adjacent(last, cell)) return null;
    const i = p.indexOf(cell);
    let what;
    if (i >= 0) { p.length = i + 1; what = 'back'; }
    else if (this.complete(c)) return null;
    else if (this.valve[cell] >= 0 && this.valve[cell] !== c) return null;
    else { p.push(cell); what = this.valve[cell] === c ? 'join' : 'grow'; }
    this.cutOthers();
    return what;
  }

  // every other pipe as it was when the stroke began, cut before its first cell that the drawn pipe now holds
  cutOthers() {
    const c = this.drag.c, mine = new Set(this.paths[c]);
    for (let j = 0; j < this.k; j++) {
      if (j === c) continue;
      const p = this.drag.base[j].slice(), i = p.findIndex((x) => mine.has(x));
      if (i >= 0) p.length = i;
      this.paths[j] = p;
    }
  }

  // the end of a stroke: { changed, joined: colours completed by it, solved }
  end() {
    if (!this.drag) return { changed: false, joined: [], solved: this.solved() };
    const { before } = this.drag;
    this.drag = null;
    const p = this.paths;
    // a lone valve is no pipe
    for (let c = 0; c < this.k; c++) if (p[c].length === 1) p[c] = [];
    const changed = JSON.stringify(before) !== JSON.stringify(p);
    const joined = [];
    if (changed) {
      this.remember(before);
      this.moves++;
      for (let c = 0; c < this.k; c++) if (this.complete(c) && !Board.completeIn(this, before, c)) joined.push(c);
    }
    return { changed, joined, solved: this.solved() };
  }
  static completeIn(b, paths, c) {
    const p = paths[c];
    return p.length >= 2 && b.valve[p[0]] === c && p[p.length - 1] === b.other(c, p[0]);
  }

  // ---------- undo, start over, hint ----------
  copy() { return this.paths.map((p) => p.slice()); }
  remember(paths) {
    this.history.push(paths);
    if (this.history.length > UNDO_MAX) this.history.shift();
  }
  undo() {
    if (this.drag || !this.history.length) return false;
    this.paths = this.history.pop();
    return true;
  }
  clear() {
    if (this.drag || this.paths.every((p) => !p.length)) return false;
    this.remember(this.copy());
    this.paths = this.ends.map(() => []);
    return true;
  }
  // One pipe of the solution, laid whole (it cuts whatever is in its way). The first colour, in order, whose pipe is
  // not already the solution's; its direction follows the pipe the player began, if any. Returns the colour or -1.
  hint() {
    if (this.drag || !this.solution) return -1;
    const same = (a, b) => a.length === b.length && (a.every((x, i) => x === b[i]) || a.every((x, i) => x === b[b.length - 1 - i]));
    for (let c = 0; c < this.k; c++) {
      if (same(this.paths[c], this.solution[c])) continue;
      const before = this.copy(), sol = this.solution[c];
      const lay = this.paths[c].length && this.paths[c][0] === sol[sol.length - 1] ? sol.slice().reverse() : sol.slice();
      const taken = new Set(lay);
      for (let j = 0; j < this.k; j++) {
        if (j === c) continue;
        const p = this.paths[j], i = p.findIndex((x) => taken.has(x));
        if (i >= 0) this.paths[j] = i > 1 ? p.slice(0, i) : [];
      }
      this.paths[c] = lay;
      this.remember(before);
      this.hints++;
      return c;
    }
    return -1;
  }

  // ---------- saving ----------
  save() { return { paths: this.copy(), history: this.history.slice(-50), moves: this.moves, hints: this.hints }; }
  load(s) {
    const ok = (paths) => Array.isArray(paths) && paths.length === this.k && paths.every((p) => Array.isArray(p) && p.every((x) => Number.isInteger(x) && x >= 0 && x < this.n));
    if (!ok(s.paths)) return;
    this.paths = s.paths.map((p) => p.slice());
    this.history = Array.isArray(s.history) ? s.history.filter(ok) : [];
    this.moves = s.moves | 0; this.hints = s.hints | 0;
  }
}

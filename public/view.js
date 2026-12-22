// Drawing the board on the canvas. Knows the colours and the signs of the valves; reads a Board (core.js) and never
// changes it. The picture is drawn only when something changed or moves (see busy()): a while after the last touch the
// water comes to rest, and a phone stays cool.
//
// The look: a plain dark sheet of paper, dots for the empty cells, one-colour pipes; the valves are round heads that
// sleep until their pair is joined. A pipe being laid is a hollow tube; joined, it fills with water of its colour from
// one head to the other, and each head wakes when the water is at it. Kept quiet on purpose: no frame, no tinted
// cells; what lives is the water.
//
// What is shown runs after the board: per colour, how much of the pipe is out (tip) and how far the water is in it
// (water), both in cells along the pipe. So a hint, an undo and a cut need no effects of their own.
//
// The board may be shown turned a quarter (`turned`: the board's rows become columns), when that gives bigger cells
// (a tall board on a phone on its side). Places are always addressed as the board's, the turning lives here only.
import { makeTopo } from './topo.js';

export const PAGE = '#26334d';
const DOT = '#42516f', EYE = '#1f2940', WALL = '#93a4c6', DECK = '#35445f', RAIL = '#6f82a8', MOUTH = '#141c2f';
// The colours go in order of how far apart they are: the first levels use the first few.
export const COLORS = ['#e8604f', '#5b93ea', '#4fae73', '#f3c044', '#f0924a', '#36c3dc', '#e07cc0', '#b98a62', '#8f6bcb', '#efe6d6', '#b3cf4f', '#f5a3b0', '#98a2b4', '#3a9e92'];

// the signs on the valves, for when colours alone are hard to tell apart: drawn in a unit box around (0, 0)
const SIGNS = [
  (g) => { g.arc(0, 0, 0.5, 0, Math.PI * 2); },
  (g) => { g.rect(-0.45, -0.45, 0.9, 0.9); },
  (g) => { g.moveTo(0, -0.55); g.lineTo(0.52, 0.42); g.lineTo(-0.52, 0.42); g.closePath(); },
  (g) => { g.moveTo(0, -0.6); g.lineTo(0.5, 0); g.lineTo(0, 0.6); g.lineTo(-0.5, 0); g.closePath(); },
  (g) => { for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.26 : 0.6, a = -Math.PI / 2 + (i * Math.PI) / 5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); },
  (g) => { g.rect(-0.16, -0.55, 0.32, 1.1); g.rect(-0.55, -0.16, 1.1, 0.32); },
  (g) => { g.moveTo(0, -0.6); g.bezierCurveTo(0.45, -0.1, 0.45, 0.5, 0, 0.5); g.bezierCurveTo(-0.45, 0.5, -0.45, -0.1, 0, -0.6); },
  (g) => { for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; g.lineTo(Math.cos(a) * 0.55, Math.sin(a) * 0.55); } g.closePath(); },
  (g) => { g.rect(-0.55, -0.4, 1.1, 0.26); g.rect(-0.55, 0.14, 1.1, 0.26); },
  (g) => { g.arc(0, 0, 0.55, 0, Math.PI * 2); g.moveTo(0.28, 0); g.arc(0, 0, 0.28, 0, Math.PI * 2, true); },
  (g) => { g.moveTo(-0.1, -0.6); g.lineTo(0.4, -0.6); g.lineTo(0.05, -0.05); g.lineTo(0.4, -0.05); g.lineTo(-0.25, 0.65); g.lineTo(0, 0.1); g.lineTo(-0.35, 0.1); g.closePath(); },
  (g) => { g.moveTo(0, 0.55); g.bezierCurveTo(-0.9, -0.1, -0.35, -0.75, 0, -0.3); g.bezierCurveTo(0.35, -0.75, 0.9, -0.1, 0, 0.55); },
  (g) => { g.arc(0, 0, 0.55, 0.5, Math.PI * 2 - 0.5); g.arc(0.25, 0, 0.42, Math.PI * 2 - 0.9, 0.9, true); g.closePath(); },
  (g) => { g.moveTo(-0.5, -0.5); g.lineTo(0.5, 0.5); g.moveTo(0.5, -0.5); g.lineTo(-0.5, 0.5); },
];

// ---------- colour helpers (cached: no new strings in a frame) ----------
const cache = new Map();
function shade(hex, k, a = 1) {   // k < 0 darker, k > 0 lighter
  const key = hex + k + a;
  let v = cache.get(key);
  if (v) return v;
  const n = parseInt(hex.slice(1), 16), ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => Math.round(k < 0 ? x * (1 + k) : x + (255 - x) * k));
  v = `rgba(${ch[0]},${ch[1]},${ch[2]},${a})`;
  cache.set(key, v);
  return v;
}
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => 1 - (1 - x) * (1 - x);

// the grain of the paper: a small tile, made once
let grain = null;
function grainTile() {
  if (grain) return grain;
  grain = document.createElement('canvas'); grain.width = grain.height = 256;
  const g = grain.getContext('2d');
  for (let i = 0; i < 6500; i++) {
    const a = Math.random();
    g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${a * 0.04})` : `rgba(255,255,255,${a * 0.08})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 1.6, 1 + Math.random());
  }
  return grain;
}

const BORE = 0.42, TUBE = 0.54;     // the widths of the water and of the tube, in cells
const EDGE = 0.4, MOUTH_AT = 0.27;  // the room past an edge that leads round, and where its mouth is
const REST = 14000;                 // the water flows this long after the last touch, ms
const CORNER = 0.42;
const VEC = [[1, 0], [0, 1], [-1, 0], [0, -1]];

export function createView() {
  const v = {
    signs: false,
    level: null, topo: null, turned: false, s: 0, x0: 0, y0: 0, cols: 0, rows: 0, W: 0, H: 0, dpr: 1,
    layer: null, dirty: true, fx: [], finger: null,
    onArrive: null,   // (colour): the water has come to the far head
  };
  let pipes = [], last = 0, touched = -1e9, moving = false, stamp = 0;

  v.color = (c) => COLORS[c % COLORS.length];

  // Lay the board out in the area (CSS px of the page: { x, y, w, h }), on a canvas of W×H device px.
  v.layout = (level, area, W, H, dpr) => {
    if (level !== v.level) { pipes = []; v.topo = level && makeTopo(level); }   // another board is shown as it is, without filling up
    Object.assign(v, { level, W, H, dpr });
    v.layer = null; v.dirty = true; stamp++;   // the still picture is made anew (with no board, just the page)
    if (!level) return;
    const padX = (level.wrapRows || []).length ? EDGE * 2 : 0, padY = (level.wrapCols || []).length ? EDGE * 2 : 0;
    const fit = (cols, rows) => Math.max(1, Math.min(area.w / cols, area.h / rows));
    const keep = fit(level.w + padX, level.h + padY), turn = fit(level.h + padY, level.w + padX);
    v.turned = turn > keep * 1.12;   // only when it is clearly bigger: a board that turns at every small change is worse
    v.cols = v.turned ? level.h : level.w; v.rows = v.turned ? level.w : level.h;
    const s = Math.max(1, Math.floor(Math.min(v.turned ? turn : keep, 84) * dpr));
    v.s = s;
    v.x0 = Math.round((area.x + area.w / 2) * dpr - (s * v.cols) / 2);
    v.y0 = Math.round((area.y + area.h / 2) * dpr - (s * v.rows) / 2);
  };

  // place → its column and row on the screen; column and row → cell
  const colRow = (i) => { const c = v.topo.cell[i], x = c % v.level.w, y = (c / v.level.w) | 0; return v.turned ? [y, v.level.w - 1 - x] : [x, y]; };
  const cellOf = (col, row) => (v.turned ? (v.level.w - 1 - row) + col * v.level.w : row * v.level.w + col);
  // a direction on the screen → the board's, and back
  v.boardDir = (d) => (v.turned ? (d + 1) & 3 : d);
  const screenDir = (d) => (v.turned ? (d + 3) & 3 : d);
  v.center = (i) => { const [c, r] = colRow(i); return [v.x0 + (c + 0.5) * v.s, v.y0 + (r + 0.5) * v.s]; };
  // the cell under a point of the page (CSS px); clamp: the nearest cell when the point is off the board
  v.cellAt = (px, py, clamp = false) => {
    if (!v.level) return -1;
    let col = Math.floor((px * v.dpr - v.x0) / v.s), row = Math.floor((py * v.dpr - v.y0) / v.s);
    if (col < 0 || row < 0 || col >= v.cols || row >= v.rows) {
      if (!clamp) return -1;
      col = Math.max(0, Math.min(v.cols - 1, col)); row = Math.max(0, Math.min(v.rows - 1, row));
    }
    return cellOf(col, row);
  };
  // the side of the board a point is out over, as a direction on the screen, or -1
  v.outside = (px, py) => {
    const x = (px * v.dpr - v.x0) / v.s, y = (py * v.dpr - v.y0) / v.s, m = 0.3;
    return x > v.cols + m ? 0 : y > v.rows + m ? 1 : x < -m ? 2 : y < -m ? 3 : -1;
  };
  v.colRow = colRow; v.cellOf = cellOf;
  v.touch = (t) => { touched = t; v.dirty = true; };
  // the pipes of a finished board fill up from empty (the home screen)
  v.pour = () => { pipes.forEach((q) => { q.water = 0; q.open = [0, 0]; }); v.pourNext = true; v.dirty = true; };

  // ---------- the still part: the page, the dots of the cells, the walls ----------
  function still() {
    const cv = v.layer || document.createElement('canvas'), s = v.s;
    cv.width = v.W; cv.height = v.H;
    const g = cv.getContext('2d');
    g.fillStyle = PAGE; g.fillRect(0, 0, v.W, v.H);
    g.fillStyle = g.createPattern(grainTile(), 'repeat'); g.fillRect(0, 0, v.W, v.H);
    v.layer = cv;
    if (!v.level) return;
    g.fillStyle = DOT;
    for (const i of v.topo.order) if (!v.topo.isBridge(i)) { const [x, y] = v.center(i); disc(g, x, y, s * 0.065); }
    // a small arrow at every edge that leads round
    g.strokeStyle = RAIL; g.lineWidth = s * 0.055; g.lineCap = g.lineJoin = 'round';
    for (const [i, d] of mouths()) {
      const [x, y] = v.center(i), [dx, dy] = VEC[d], a = 0.34, b = 0.24, k = 0.1;
      g.beginPath();
      g.moveTo(x + (dx * b - dy * k) * s, y + (dy * b + dx * k) * s); g.lineTo(x + dx * a * s, y + dy * a * s);
      g.lineTo(x + (dx * b + dy * k) * s, y + (dy * b - dx * k) * s); g.stroke();
    }
    const wall = (dy) => {
      g.beginPath();
      for (const [a, b] of v.level.walls || []) {
        const [ax, ay] = v.center(a), [bx, by] = v.center(b), mx = (ax + bx) / 2, my = (ay + by) / 2;
        const ux = ay === by ? 0 : s / 2, uy = ay === by ? s / 2 : 0;
        g.moveTo(mx - ux, my - uy + dy); g.lineTo(mx + ux, my + uy + dy);
      }
      g.stroke();
    };
    g.lineWidth = s * 0.13;
    g.strokeStyle = 'rgba(8,14,28,.35)'; wall(s * 0.04);
    g.strokeStyle = WALL; wall(0);
  }
  // [place, direction on the screen] of every open end of a row or column that leads round
  function mouths() {
    const { w, h, wrapRows = [], wrapCols = [] } = v.level, out = [];
    for (const y of wrapRows) out.push([y * w + w - 1, screenDir(0)], [y * w, screenDir(2)]);
    for (const x of wrapCols) out.push([(h - 1) * w + x, screenDir(1)], [x, screenDir(3)]);
    return out;
  }

  // ---------- the course of a pipe ----------
  // Points along the middle of the pipe with round turns: x, y (px), d (cells from the start), nx, ny (the normal),
  // brk (a new piece begins here: the pipe went out over an edge). len: the whole length in cells.
  function course(p) {
    const s = v.s, pts = [];
    let d = 0;
    const add = (x, y, brk = false) => {
      const q = pts[pts.length - 1];
      if (q && !brk) { const l = Math.hypot(x - q.x, y - q.y); if (l < 0.01) return; d += l / s; }
      pts.push({ x, y, d, nx: 0, ny: 0, brk });
    };
    const lineTo = (x, y) => {
      const q = pts[pts.length - 1], n = Math.max(1, Math.round(Math.hypot(x - q.x, y - q.y) / (s * 0.3)));
      for (let k = 1; k <= n; k++) add(q.x + ((x - q.x) * k) / n, q.y + ((y - q.y) * k) / n);
    };
    const dirs = [], over = [];
    for (let k = 1; k < p.length; k++) { const way = v.topo.way(p[k - 1], p[k]); dirs.push(VEC[screenDir(way.d)]); over.push(way.over); }
    add(...v.center(p[0]));
    for (let k = 0; k < dirs.length; k++) {
      const [ax, ay] = v.center(p[k]), [bx, by] = v.center(p[k + 1]), [dx, dy] = dirs[k];
      if (over[k]) {
        const out = (0.5 + MOUTH_AT) * s;
        lineTo(ax + dx * out, ay + dy * out);
        add(bx - dx * out, by - dy * out, true);
      }
      const turn = k + 1 < dirs.length && dirs[k + 1] !== dirs[k];
      if (!turn) { lineTo(bx, by); continue; }
      const r = CORNER * s, [ex, ey] = dirs[k + 1], x1 = bx - dx * r, y1 = by - dy * r;
      lineTo(x1, y1);
      const cx = x1 + ex * r, cy = y1 + ey * r;
      for (let i = 1; i <= 6; i++) { const a = (i / 6) * (Math.PI / 2), c = Math.cos(a), z = Math.sin(a); add(cx + (dx * z - ex * c) * r, cy + (dy * z - ey * c) * r); }
    }
    for (let k = 0; k < pts.length; k++) {
      const a = k && !pts[k].brk ? pts[k - 1] : pts[k], b = k + 1 < pts.length && !pts[k + 1].brk ? pts[k + 1] : pts[k];
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      pts[k].nx = -(b.y - a.y) / l; pts[k].ny = (b.x - a.x) / l;
    }
    return { pts, len: d };
  }
  // the path of the piece from a to b (cells along the pipe), `off` cells to its side
  function trace(g, geo, a, b, off = 0) {
    const { pts } = geo, o = off * v.s;
    g.beginPath();
    let on = false;
    for (let k = 1; k < pts.length; k++) {
      const q = pts[k - 1], r = pts[k];
      if (r.brk) { on = false; continue; }
      if (r.d < a) continue;
      if (q.d > b) break;
      const m = r.d - q.d || 1, i = Math.max(0, (a - q.d) / m), j = Math.min(1, (b - q.d) / m);
      if (!on) { g.moveTo(q.x + (r.x - q.x) * i + (q.nx + (r.nx - q.nx) * i) * o, q.y + (r.y - q.y) * i + (q.ny + (r.ny - q.ny) * i) * o); on = true; }
      g.lineTo(q.x + (r.x - q.x) * j + (q.nx + (r.nx - q.nx) * j) * o, q.y + (r.y - q.y) * j + (q.ny + (r.ny - q.ny) * j) * o);
    }
  }
  function pointAt(geo, d) {
    const { pts } = geo;
    let lo = 0, hi = pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].d <= d) lo = m; else hi = m; }
    const q = pts[lo], r = pts[hi];
    if (r.brk || r.d === q.d) return q;
    const i = clamp01((d - q.d) / (r.d - q.d));
    return { x: q.x + (r.x - q.x) * i, y: q.y + (r.y - q.y) * i, nx: q.nx + (r.nx - q.nx) * i, ny: q.ny + (r.ny - q.ny) * i };
  }

  // ---------- what is shown runs after the board ----------
  function follow(board, t, dt) {
    moving = false;
    const first = !pipes.length;
    board.paths.forEach((p, c) => {
      const done = board.complete(c), key = `${stamp}:${p.join()}`;
      let q = pipes[c];
      if (!q) q = pipes[c] = { key: '', from: -1, geo: null, tip: 0, water: 0, done: false, open: [0, 0], hop: [-1e9, -1e9] };
      if (q.key !== key) {
        if (q.from !== p[0]) { q.tip = 0; q.water = 0; }   // laid from the other valve, or taken away
        q.key = key; q.from = p.length ? p[0] : -1;
        q.geo = p.length > 1 ? course(p) : null;
      }
      const len = q.geo ? q.geo.len : 0;
      if (first) { q.tip = len; q.water = done && !v.pourNext ? len : 0; q.done = done && !v.pourNext; }
      // the pipe grows after the finger, quickly and softly; a shorter one is just shorter
      if (q.tip < len) { q.tip = Math.min(len, q.tip + Math.max(3, (len - q.tip) * 22) * dt); moving = true; }
      q.tip = Math.min(q.tip, len);
      // the water runs in once the pipe is whole, and out again when it is cut
      if (done && q.tip >= len - 0.3) {
        if (!q.done) { q.done = true; q.hop[board.valve[p[0]] === c && p[0] === board.ends[c][0] ? 0 : 1] = t; }
        if (q.water < len - 0.01) {   // (a new layout gives the same length only nearly: that is not a new arrival)
          q.water += Math.max(9, len / 0.95) * dt; moving = true;
          if (q.water >= len - 0.01) { q.water = len; arrive(board, c, q, p, t); }
        } else q.water = len;
      } else if (!done) {
        q.done = false;
        if (q.water > 0) { q.water = Math.max(0, Math.min(q.water, len) - 30 * dt); moving = true; }
      }
      q.water = Math.min(q.water, len);
      // the heads: awake with water at them; drowsy, they peep while their pipe is being drawn
      const drawn = board.drag && board.drag.c === c, near = p.length && p[0] === board.ends[c][1] ? 1 : 0;
      for (const e of [0, 1]) {
        const want = q.done && (e === near || q.water >= len - 0.01) ? 1 : drawn ? 0.62 : 0;
        if (first) q.open[e] = want;
        if (q.open[e] !== want) { const k = 9 * dt; q.open[e] = Math.abs(want - q.open[e]) <= k ? want : q.open[e] + Math.sign(want - q.open[e]) * k; moving = true; }
        if (t - q.hop[e] < 420) moving = true;
      }
    });
    if (first) v.pourNext = false;
  }
  function arrive(board, c, q, p, t) {
    const end = p[p.length - 1], [x, y] = v.center(end);
    q.hop[end === board.ends[c][1] ? 1 : 0] = t;
    v.fx.push({ kind: 'ring', c, x, y, t0: t, dur: 620 });
    for (let i = 0; i < 9; i++) v.fx.push({ kind: 'drop', c, x, y, t0: t, dur: 480 + Math.random() * 260, a: Math.random() * Math.PI * 2, sp: 0.55 + Math.random() * 0.6 });
    if (v.onArrive) v.onArrive(c);
  }
  // is any water still on its way (the win waits for it)
  v.filling = (board) => board.paths.some((_, c) => { const q = pipes[c]; return board.complete(c) && !(q && q.done && q.geo && q.water >= q.geo.len - 0.01); });
  // a ring at a place: the pipe has come out there
  v.ping = (c, place, t) => { const [x, y] = v.center(place); v.fx.push({ kind: 'ring', c, x, y, t0: t, dur: 620 }); v.dirty = true; };

  // flash: a hinted pipe glows; win: a wave of light through all the water from the place the last pipe came in
  v.flash = (c, t) => { v.fx.push({ kind: 'flash', c, t0: t, dur: 1000 }); v.dirty = true; };
  v.win = (t, place) => {
    const [x, y] = v.center(place), far = Math.hypot(v.cols, v.rows) * v.s;
    v.fx.push({ kind: 'win', t0: t, dur: 1900, x, y, speed: far / 1150 });
    for (let i = 0; i < 70; i++) {
      const px = v.x0 + Math.random() * v.cols * v.s, py = v.y0 + Math.random() * v.rows * v.s, at = v.cellAt(px / v.dpr, py / v.dpr);
      if (at < 0 || v.topo.hole[at]) continue;
      v.fx.push({ kind: 'drop', c: i, x: px, y: py, t0: t + Math.hypot(px - x, py - y) / (far / 1150), dur: 700 + Math.random() * 400, a: -Math.PI / 2 + (Math.random() - 0.5) * 1.7, sp: 1 + Math.random() });
    }
    v.touch(t);
  };
  v.clearFx = () => { v.fx = []; v.dirty = true; };
  v.busy = (t) => {
    if (v.dirty || moving || v.fx.some((f) => t < f.t0 + f.dur)) return true;
    return t - touched < REST && t - last > 30 && pipes.some((q) => q.water > 0);   // only the flow: half the frames do
  };

  // ---------- a frame ----------
  let clock = 0;
  v.draw = (g, board, t) => {
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
    last = t;
    v.fx = v.fx.filter((f) => t < f.t0 + f.dur);
    if (!v.layer) still();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.drawImage(v.layer, 0, 0);
    v.dirty = false;
    if (!board || !v.level) { moving = false; return; }
    const s = v.s, n = v.topo.n;
    follow(board, t, dt);
    const won = v.fx.find((f) => f.kind === 'win');
    clock += dt * clamp01((touched + REST - t) / 2500) * (won ? 2.2 : 1);   // the flow slows down to rest

    const shown = pipes.map((q, c) => c).filter((c) => pipes[c].geo && pipes[c].tip > 0);
    // a pipe goes into the mouth of an open edge, not past it
    const m = (MOUTH_AT + 0.04) * s;
    g.save();
    if (mouths().length) { g.beginPath(); g.rect(v.x0 - m, v.y0 - m, v.cols * s + 2 * m, v.rows * s + 2 * m); g.clip(); }
    for (const c of shown) tube(g, c);
    for (const c of shown) water(g, c);
    // a bridge: the deck over the pipe that goes down, and the pipe that goes across once more on top of it
    const owner = v.topo.size > n ? board.owner() : null;
    for (let k = n; k < v.topo.size; k++) {
      const i = v.topo.cell[k], [x, y] = v.center(i), c = owner[i];
      g.save();
      g.beginPath(); g.rect(x - s / 2, y - s / 2, s, s); g.clip();
      deck(g, x, y);
      if (c >= 0 && pipes[c].geo && pipes[c].tip > 0) { tube(g, c, false); water(g, c); }
      g.restore();
    }
    if (won) for (const c of shown) wave(g, pipes[c], (t - won.t0) * won.speed, won);
    for (const f of v.fx) {
      if (f.kind !== 'flash' || !pipes[f.c].geo) continue;
      trace(g, pipes[f.c].geo, 0, pipes[f.c].tip);
      g.strokeStyle = `rgba(255,255,255,${0.55 * (1 - (t - f.t0) / f.dur)})`; g.lineWidth = s * TUBE; g.stroke();
    }
    g.restore();
    for (const [i, d] of mouths()) mouth(g, i, d);
    // the heads on top
    board.ends.forEach((pair, c) => {
      const q = pipes[c];
      pair.forEach((i, e) => {
        const [x, y] = v.center(i);
        let since = t - q.hop[e];
        if (won) { const w = t - won.t0 - Math.hypot(x - won.x, y - won.y) / won.speed; if (w > 0) since = w; }
        const k = clamp01(since / 420), hop = k < 1 ? Math.sin(Math.PI * k) * (1 - k * 0.4) : 0;
        head(g, x, y - hop * s * 0.1, c, s * 0.37 * (1 + 0.16 * hop), q.open[e], board.drag && board.drag.c === c ? v.finger : null);
      });
    });
    // the finger: a soft disc of the colour being drawn, so it shows round the fingertip
    if (v.finger && board.drag) {
      g.fillStyle = shade(v.color(board.drag.c), 0, 0.2);
      disc(g, v.finger[0] * v.dpr, v.finger[1] * v.dpr, s * 0.95);
    }
    for (const f of v.fx) if (t >= f.t0) { if (f.kind === 'drop') drop(g, f, (t - f.t0) / f.dur); else if (f.kind === 'ring') ring(g, f, (t - f.t0) / f.dur); }
  };

  // the hollow tube, as far as it is out
  function tube(g, c, shadow = true) {
    const s = v.s, q = pipes[c], col = v.color(c);
    g.lineCap = g.lineJoin = 'round';
    trace(g, q.geo, 0, q.tip);
    if (shadow) {   // the shadow of paper: two flat strokes, not a blur (a blur over a whole board is dear on a phone)
      g.save(); g.strokeStyle = 'rgba(8,14,28,.16)';
      g.translate(s * 0.01, s * 0.035); g.lineWidth = s * (TUBE + 0.05); g.stroke();
      g.translate(0, s * 0.025); g.lineWidth = s * TUBE; g.stroke();
      g.restore();
    }
    g.strokeStyle = shade(col, q.done ? -0.12 : -0.04); g.lineWidth = s * TUBE; g.stroke();
    if (q.water >= q.geo.len - 0.01) return;   // full: no bore to be seen
    g.strokeStyle = shade(col, -0.42); g.lineWidth = s * BORE * 0.86; g.stroke();
  }
  // the water in it: its colour, a gloss from above, streaks and bubbles that go with the flow
  function water(g, c) {
    const s = v.s, q = pipes[c], col = v.color(c), to = q.water, full = to >= q.geo.len - 0.01;
    if (to <= 0) return;
    g.lineCap = g.lineJoin = 'round';
    trace(g, q.geo, 0, to);
    g.strokeStyle = shade(col, 0.07); g.lineWidth = s * BORE; g.stroke();
    g.save(); g.translate(-s * 0.03, -s * 0.1); g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = s * 0.075; g.stroke(); g.restore();
    // streaks: three lanes, each at its own pace; they fade in and out near the ends
    for (let lane = 0; lane < 3; lane++) {
      const off = [-0.1, 0.02, 0.12][lane], gap = [2.3, 2.9, 2.6][lane], long = [0.55, 0.8, 0.45][lane];
      g.lineWidth = s * [0.045, 0.055, 0.04][lane];
      for (let d = ((clock * [1.5, 1.9, 1.3][lane] + c * 0.7 + lane * 1.1) % gap) - long; d < to; d += gap) {
        const a = Math.max(0.35, d), b = Math.min(to - 0.3, d + long);
        if (b - a < 0.08) continue;
        g.strokeStyle = `rgba(255,255,255,${(0.34 * Math.min(1, (b - a) / long)).toFixed(2)})`;
        trace(g, q.geo, a, b, off); g.stroke();
      }
    }
    // bubbles
    for (let i = 0, d = (clock * 1.15 + c * 1.37) % 1.9; d < to - 0.35; d += 1.9, i++) {
      if (d < 0.4) continue;
      const m = pointAt(q.geo, d), w = Math.sin(d * 3.1 + c) * 0.1 * s, r = s * (0.034 + 0.018 * ((i + c) % 3));
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = Math.max(1, s * 0.018);
      g.beginPath(); g.arc(m.x + m.nx * w, m.y + m.ny * w, r, 0, Math.PI * 2); g.stroke();
    }
    if (!full) {   // the front of the water: foam
      g.fillStyle = 'rgba(255,255,255,.75)';
      for (let i = 0; i < 6; i++) {
        const m = pointAt(q.geo, Math.max(0, to + 0.12 - (i % 3) * 0.12)), w = ((i * 0.37) % 1 - 0.5) * BORE * 0.8 * s;
        disc(g, m.x + m.nx * w, m.y + m.ny * w, s * (0.05 + 0.02 * (i % 2)));
      }
    }
  }
  // the wave of the win: the water lights up where the ring of radius `r` crosses it
  function wave(g, q, r, f) {
    const s = v.s, { pts } = q.geo, band = s * 1.5;
    g.lineCap = 'butt'; g.lineWidth = s * BORE;   // (round ends would show where the pieces meet)
    for (let k = 1; k < pts.length; k++) {
      if (pts[k].brk) continue;
      const a = pts[k - 1], b = pts[k], away = Math.abs(Math.hypot((a.x + b.x) / 2 - f.x, (a.y + b.y) / 2 - f.y) - r);
      if (away > band) continue;
      g.strokeStyle = `rgba(255,255,255,${(0.3 * ease(1 - away / band)).toFixed(2)})`;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
  }
  function deck(g, x, y) {
    const s = v.s;
    g.save(); g.translate(x, y);
    if (v.turned) g.rotate(Math.PI / 2);
    g.fillStyle = 'rgba(8,14,28,.28)'; g.fillRect(-s / 2, -s * 0.36, s, s * 0.78);
    g.fillStyle = DECK; g.fillRect(-s / 2, -s * 0.36, s, s * 0.72);
    g.fillStyle = RAIL; g.fillRect(-s / 2, -s * 0.37, s, s * 0.05); g.fillRect(-s / 2, s * 0.32, s, s * 0.05);
    g.fillStyle = RAIL; for (const k of [-0.28, 0, 0.28]) disc(g, k * s, 0, s * 0.04);
    g.restore();
  }
  // the mouth in an edge that leads round: the pipe goes into it
  function mouth(g, i, d) {
    const s = v.s, [cx, cy] = v.center(i), [dx, dy] = VEC[d], x = cx + dx * (0.5 + MOUTH_AT + 0.03) * s, y = cy + dy * (0.5 + MOUTH_AT + 0.03) * s;
    g.save(); g.translate(x, y); if (dy) g.rotate(Math.PI / 2);
    g.lineCap = 'round';
    g.strokeStyle = RAIL; g.lineWidth = s * 0.2; g.beginPath(); g.moveTo(0, -s * 0.27); g.lineTo(0, s * 0.27); g.stroke();
    g.strokeStyle = MOUTH; g.lineWidth = s * 0.11; g.stroke();
    g.restore();
  }
  // a valve: a round head, two dot eyes; open: 0 asleep … 1 awake; look: the point (CSS px) it looks at
  function head(g, x, y, c, r, open, look) {
    const col = v.color(c);
    g.fillStyle = 'rgba(8,14,28,.18)'; disc(g, x, y + r * 0.12, r);
    g.fillStyle = col; disc(g, x, y, r);
    g.fillStyle = g.strokeStyle = EYE; g.lineCap = 'round';
    if (v.signs) {   // the sign takes the place of the eyes; a joined pair gets a pale rim instead
      const k = r * 0.68;
      if (open > 0.8) { g.strokeStyle = shade(col, 0.6); g.lineWidth = r * 0.14; g.beginPath(); g.arc(x, y, r * 0.95, 0, Math.PI * 2); g.stroke(); g.strokeStyle = EYE; }
      g.save(); g.translate(x, y); g.scale(k, k);
      g.beginPath(); SIGNS[c % SIGNS.length](g);
      if (c % SIGNS.length === SIGNS.length - 1) { g.lineWidth = 0.26; g.stroke(); } else g.fill('evenodd');
      g.restore();
      return;
    }
    let lx = 0, ly = 0;
    if (look) { const ax = look[0] * v.dpr - x, ay = look[1] * v.dpr - y, l = Math.hypot(ax, ay); if (l > r) { lx = (ax / l) * r * 0.16; ly = (ay / l) * r * 0.16; } }
    for (const e of [-1, 1]) {
      g.beginPath();
      if (open < 0.4) { g.lineWidth = r * 0.13; g.arc(x + e * r * 0.38, y - r * 0.08, r * 0.2, 0.3, Math.PI - 0.3); g.stroke(); }
      else { g.ellipse(x + e * r * 0.36 + lx, y + ly, r * 0.155, r * 0.155 * open, 0, 0, Math.PI * 2); g.fill(); }
    }
  }
  function drop(g, f, k) {
    if (k <= 0 || k >= 1) return;
    const s = v.s, d = ease(k) * s * f.sp;
    g.fillStyle = shade(v.color(f.c), 0.35, 1);
    g.globalAlpha = 1 - k * k;
    disc(g, f.x + Math.cos(f.a) * d, f.y + Math.sin(f.a) * d + k * k * s * 0.55, s * 0.075 * (1 - k * 0.5));
    g.globalAlpha = 1;
  }
  function ring(g, f, k) {
    if (k <= 0 || k >= 1) return;
    g.globalAlpha = 1 - k;
    g.strokeStyle = shade(v.color(f.c), 0.45); g.lineWidth = v.s * 0.09 * (1 - k);
    g.beginPath(); g.arc(f.x, f.y, v.s * (0.37 + 0.45 * ease(k)), 0, Math.PI * 2); g.stroke();
    g.globalAlpha = 1;
  }
  return v;
}

function disc(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }

// Drawing the board on the canvas. Knows the colours and the signs of the valves; reads a Board (core.js) and never
// changes it. The picture is drawn only when something changed or moves (see busy()): a puzzle mostly stands still,
// and a phone stays cool.
//
// The look: a plain dark sheet of paper, dots for the empty cells, one-colour pipes; the valves are round heads that
// sleep until their pair is joined. Kept quiet on purpose: no frame, no tinted cells, no highlights.
//
// The board may be shown turned a quarter (`turned`: the board's rows become columns), when that gives bigger cells
// (a tall board on a phone on its side). Cells are always addressed as the board's, the turning lives here only.

export const PAGE = '#26334d';
const DOT = '#42516f', EYE = '#1f2940';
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

export function createView() {
  const v = {
    signs: false,
    level: null, turned: false, s: 0, x0: 0, y0: 0, cols: 0, rows: 0, W: 0, H: 0, dpr: 1,
    layer: null, dirty: true, fx: [], finger: null,
  };
  let lids = [];   // by colour: is the pair shown awake (undefined: not shown yet)

  v.color = (c) => COLORS[c % COLORS.length];

  // Lay the board out in the area (CSS px of the page: { x, y, w, h }), on a canvas of W×H device px.
  v.layout = (level, area, W, H, dpr) => {
    if (level !== v.level) lids = [];   // another board: its heads are shown as they are, without waking up
    Object.assign(v, { level, W, H, dpr });
    v.layer = null; v.dirty = true;   // the still picture is made anew (with no board, just the page)
    if (!level) return;
    const fit = (cols, rows) => Math.max(1, Math.min(area.w / cols, area.h / rows));
    const keep = fit(level.w, level.h), turn = fit(level.h, level.w);
    v.turned = turn > keep * 1.12;   // only when it is clearly bigger: a board that turns at every small change is worse
    v.cols = v.turned ? level.h : level.w; v.rows = v.turned ? level.w : level.h;
    const s = Math.max(1, Math.floor(Math.min(fit(v.cols, v.rows), 84) * dpr));
    v.s = s;
    v.x0 = Math.round((area.x + area.w / 2) * dpr - (s * v.cols) / 2);
    v.y0 = Math.round((area.y + area.h / 2) * dpr - (s * v.rows) / 2);
    v.layer = null; v.dirty = true;
  };

  // board cell → its column and row on the screen, and back
  const colRow = (i) => { const x = i % v.level.w, y = (i / v.level.w) | 0; return v.turned ? [y, v.level.w - 1 - x] : [x, y]; };
  const cellOf = (col, row) => (v.turned ? (v.level.w - 1 - row) * 1 + col * v.level.w : row * v.level.w + col);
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
  // the point (CSS px) in board cells from cell `from`: which way to step to get nearer to it
  v.towards = (px, py) => [(px * v.dpr - v.x0) / v.s, (py * v.dpr - v.y0) / v.s];
  v.colRow = colRow; v.cellOf = cellOf;

  // ---------- the still part: the page and the dots of the cells ----------
  function still() {
    const cv = v.layer || document.createElement('canvas'), s = v.s;
    cv.width = v.W; cv.height = v.H;
    const g = cv.getContext('2d');
    g.fillStyle = PAGE; g.fillRect(0, 0, v.W, v.H);
    g.fillStyle = g.createPattern(grainTile(), 'repeat'); g.fillRect(0, 0, v.W, v.H);
    v.layer = cv;
    if (!v.level) return;
    g.fillStyle = DOT;
    for (let r = 0; r < v.rows; r++) for (let c = 0; c < v.cols; c++) disc(g, v.x0 + (c + 0.5) * s, v.y0 + (r + 0.5) * s, s * 0.065);
  }

  // ---------- effects ----------
  // pulse: a light runs along a pipe just joined; flash: a hinted pipe glows; win: a light through all of them, sparks
  v.pulse = (c, t) => { v.fx.push({ kind: 'pulse', c, t0: t, dur: 1100 }); v.dirty = true; };
  v.flash = (c, t) => { v.fx.push({ kind: 'flash', c, t0: t, dur: 1000 }); v.dirty = true; };
  v.win = (t) => {
    v.fx.push({ kind: 'win', t0: t, dur: 1600 });
    const n = 46;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 1.4;
      v.fx.push({ kind: 'spark', t0: t + Math.random() * 300, dur: 900 + Math.random() * 500, a, sp, c: i, x: Math.random(), y: Math.random() });
    }
    v.dirty = true;
  };
  v.clearFx = () => { v.fx = []; v.dirty = true; };
  v.busy = (t) => v.dirty || v.fx.some((f) => t < f.t0 + f.dur);

  // ---------- a frame ----------
  v.draw = (g, board, t) => {
    v.fx = v.fx.filter((f) => t < f.t0 + f.dur);
    if (!v.layer) still();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.drawImage(v.layer, 0, 0);
    v.dirty = false;
    if (!board) return;
    const s = v.s;
    // a pair joined or cut since the last frame: its heads open or close their eyes
    board.ends.forEach((_, c) => {
      const done = board.complete(c);
      if (lids[c] !== undefined && lids[c] !== done) { v.fx = v.fx.filter((f) => f.kind !== 'lids' || f.c !== c); v.fx.push({ kind: 'lids', c, t0: t, dur: 260 }); }
      lids[c] = done;
    });
    board.paths.forEach((p, c) => { if (p.length > 1) pipe(g, p, c); });
    const won = v.fx.find((f) => f.kind === 'win');
    for (const f of v.fx) {
      const k = Math.max(0, (t - f.t0) / f.dur);
      if (f.kind === 'win' || (f.kind === 'pulse' && !won)) board.paths.forEach((p, c) => { if (p.length > 1 && (f.kind === 'win' || c === f.c)) light(g, p, k); });
      if (f.kind === 'flash' && board.paths[f.c].length > 1) {
        g.save(); g.globalAlpha = (1 - k) * 0.7;
        line(g, board.paths[f.c]); g.strokeStyle = '#fff'; g.lineWidth = s * 0.66; g.stroke();
        g.restore();
        pipe(g, board.paths[f.c], f.c);
      }
    }
    // the heads on top
    board.ends.forEach(([a, b], c) => {
      const f = v.fx.find((x) => x.kind === 'lids' && x.c === c), k = f ? Math.min(1, (t - f.t0) / f.dur) : 1;
      const r = s * 0.37 * (1 + (f && lids[c] ? 0.12 * Math.sin(Math.PI * k) : 0) + (won ? 0.05 * Math.sin((t - won.t0) / 90) : 0));
      head(g, a, c, r, lids[c] ? k : 1 - k); head(g, b, c, r, lids[c] ? k : 1 - k);
    });
    // the finger: a soft disc of the colour being drawn, so it shows round the fingertip
    if (v.finger && board.drag) {
      g.fillStyle = shade(v.color(board.drag.c), 0, 0.2);
      disc(g, v.finger[0] * v.dpr, v.finger[1] * v.dpr, s * 0.95);
    }
    for (const f of v.fx) if (f.kind === 'spark' && t >= f.t0) spark(g, f, (t - f.t0) / f.dur);
  };

  // the path of a pipe through the centres of its cells, with round turns
  function line(g, p) {
    g.beginPath();
    let [x, y] = v.center(p[0]);
    g.moveTo(x, y);
    for (let k = 1; k < p.length; k++) {
      [x, y] = v.center(p[k]);
      if (k === p.length - 1) g.lineTo(x, y);
      else { const [nx, ny] = v.center(p[k + 1]); g.arcTo(x, y, nx, ny, v.s * 0.44); }   // (straight on: a plain line)
    }
    g.lineCap = 'round'; g.lineJoin = 'round';
  }
  function pipe(g, p, c) {
    const s = v.s;
    line(g, p);
    // the shadow of paper: two flat strokes, not a blur (a blur over a whole board is dear on a phone)
    g.save(); g.strokeStyle = 'rgba(8,14,28,.16)';
    g.translate(s * 0.01, s * 0.035); g.lineWidth = s * 0.55; g.stroke();
    g.translate(0, s * 0.025); g.lineWidth = s * 0.5; g.stroke();
    g.restore();
    g.strokeStyle = v.color(c); g.lineWidth = s * 0.5; g.stroke();
  }
  // a pale light that runs once from one end of the pipe to the other
  function light(g, p, k) {
    const s = v.s, len = (p.length - 1) * s, dash = Math.min(len, s * 1.4);
    line(g, p);
    g.save();
    g.globalAlpha = 0.45 * Math.sin(Math.PI * Math.min(1, k));
    g.setLineDash([dash, len * 2 + dash]); g.lineDashOffset = dash - ease(Math.min(1, k)) * (len + dash);
    g.strokeStyle = '#fff'; g.lineWidth = s * 0.2; g.stroke();
    g.restore();
  }
  // a valve: a round head, two dot eyes; open: 0 asleep … 1 awake
  function head(g, i, c, r, open) {
    const [x, y] = v.center(i), col = v.color(c);
    g.fillStyle = col; disc(g, x, y, r);
    g.fillStyle = g.strokeStyle = EYE; g.lineCap = 'round';
    if (v.signs) {   // the sign takes the place of the eyes; a joined pair gets a pale rim instead
      const k = r * 0.68;
      if (open > 0.5) { g.strokeStyle = shade(col, 0.6); g.lineWidth = r * 0.14; g.beginPath(); g.arc(x, y, r * 0.95, 0, Math.PI * 2); g.stroke(); g.strokeStyle = EYE; }
      g.save(); g.translate(x, y); g.scale(k, k);
      g.beginPath(); SIGNS[c % SIGNS.length](g);
      if (c % SIGNS.length === SIGNS.length - 1) { g.lineWidth = 0.26; g.stroke(); } else g.fill('evenodd');
      g.restore();
      return;
    }
    for (const e of [-1, 1]) {
      g.beginPath();
      if (open < 0.4) { g.lineWidth = r * 0.13; g.arc(x + e * r * 0.38, y - r * 0.08, r * 0.2, 0.3, Math.PI - 0.3); g.stroke(); }
      else { g.ellipse(x + e * r * 0.36, y, r * 0.155, r * 0.155 * open, 0, 0, Math.PI * 2); g.fill(); }
    }
  }
  function spark(g, f, k) {
    if (k <= 0 || k >= 1) return;
    const s = v.s, bx = v.x0 + f.x * v.cols * s, by = v.y0 + f.y * v.rows * s, d = ease(k) * s * 1.6 * f.sp;
    g.fillStyle = shade(v.color(f.c), 0.3, 1 - k);
    g.beginPath(); g.arc(bx + Math.cos(f.a) * d, by + Math.sin(f.a) * d - k * k * s * 0.8, s * 0.09 * (1 - k * 0.5), 0, Math.PI * 2); g.fill();
  }
  return v;
}

function disc(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }

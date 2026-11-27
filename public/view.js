// Drawing the board on the canvas. Knows the looks, the colours and the signs of the valves; reads a Board (core.js)
// and never changes it. The picture is drawn only when something changed or moves (see busy()): a puzzle mostly
// stands still, and a phone stays cool.
//
// The board may be shown turned a quarter (`turned`: the board's rows become columns), when that gives bigger cells
// (a tall board on a phone on its side). Cells are always addressed as the board's, the turning lives here only.

// ---------- looks ----------
// Each look: the page and the board, empty cells, how filled cells are tinted, how a pipe is drawn, the colours.
// The colours go in order of how far apart they are: the first levels use the first few.
const BRIGHT = ['#ef4444', '#3b82f6', '#22c55e', '#facc15', '#f97316', '#06b6d4', '#d946ef', '#a3622b', '#8b5cf6', '#f1f5f9', '#84cc16', '#f472b6', '#64748b', '#14b8a6'];
export const LOOKS = {
  // night: polished tubes with couplings on a dark blue board
  night: { bg: '#16203a', board: '#1f2b4a', cell: '#26345a', grid: 'rgba(0,0,0,0)', tint: 0.22, pipe: 'tube', valve: 'metal', colors: BRIGHT, light: false },
  // garden: garden hoses on a lawn, soil under filled cells
  garden: { bg: '#2f6b2a', board: '#3f8a35', cell: '#4c9a40', grid: 'rgba(0,0,0,0)', tint: 0.3, tintWith: '#6b4a2b', pipe: 'hose', valve: 'tap', colors: BRIGHT.map((c) => (c === '#22c55e' ? '#1e293b' : c)), light: false },
  // paper: felt-tip lines on squared paper
  paper: { bg: '#f4efe3', board: '#fffdf7', cell: '#fffdf7', grid: 'rgba(60,90,160,.18)', tint: 0.16, pipe: 'marker', valve: 'dot', colors: BRIGHT.map((c) => (c === '#f1f5f9' ? '#1f2937' : c === '#facc15' ? '#eab308' : c)), light: true },
  // neon: glowing tubes on black glass
  neon: { bg: '#07080f', board: '#0c0f1c', cell: '#111528', grid: 'rgba(120,140,255,.10)', tint: 0.18, pipe: 'glow', valve: 'ring', colors: BRIGHT, light: false },
};
export const LOOK_IDS = Object.keys(LOOKS);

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

export function createView() {
  const v = {
    look: LOOKS.night, lookId: 'night', signs: false,
    level: null, turned: false, s: 0, x0: 0, y0: 0, cols: 0, rows: 0, W: 0, H: 0, dpr: 1,
    layer: null, dirty: true, fx: [], finger: null,
  };

  v.setLook = (id) => { v.lookId = LOOKS[id] ? id : 'night'; v.look = LOOKS[v.lookId]; v.layer = null; v.dirty = true; };
  v.color = (c) => v.look.colors[c % v.look.colors.length];

  // Lay the board out in the area (CSS px of the page: { x, y, w, h }), on a canvas of W×H device px.
  v.layout = (level, area, W, H, dpr) => {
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

  // ---------- the still part: page, board, empty cells ----------
  function still() {
    const L = v.look, cv = v.layer || document.createElement('canvas');
    cv.width = v.W; cv.height = v.H;
    const g = cv.getContext('2d'), s = v.s, bw = s * v.cols, bh = s * v.rows, pad = Math.round(s * 0.14);
    g.fillStyle = L.bg; g.fillRect(0, 0, v.W, v.H);
    if (v.lookId === 'garden') {   // a mown lawn: stripes
      g.fillStyle = 'rgba(255,255,255,.035)';
      for (let x = -v.H; x < v.W; x += 80 * v.dpr) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 40 * v.dpr, 0); g.lineTo(x + 40 * v.dpr + v.H, v.H); g.lineTo(x + v.H, v.H); g.fill(); }
    }
    if (v.lookId === 'paper') {   // squared paper over the whole page
      g.strokeStyle = 'rgba(60,90,160,.08)'; g.lineWidth = Math.max(1, v.dpr);
      const step = 22 * v.dpr;
      g.beginPath();
      for (let x = 0.5; x < v.W; x += step) { g.moveTo(x, 0); g.lineTo(x, v.H); }
      for (let y = 0.5; y < v.H; y += step) { g.moveTo(0, y); g.lineTo(v.W, y); }
      g.stroke();
    }
    if (!v.level) { v.layer = cv; return; }
    // the board
    g.save();
    g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = 18 * v.dpr; g.shadowOffsetY = 5 * v.dpr;
    g.fillStyle = L.board;
    rr(g, v.x0 - pad, v.y0 - pad, bw + pad * 2, bh + pad * 2, pad * 1.6); g.fill();
    g.restore();
    // empty cells: soft tiles
    g.fillStyle = L.cell;
    const gap = Math.max(1, Math.round(s * 0.05));
    if (L.cell !== L.board) {
      for (let r = 0; r < v.rows; r++) for (let c = 0; c < v.cols; c++) { rr(g, v.x0 + c * s + gap, v.y0 + r * s + gap, s - gap * 2, s - gap * 2, s * 0.16); g.fill(); }
    }
    if (L.grid !== 'rgba(0,0,0,0)') {
      g.strokeStyle = L.grid; g.lineWidth = Math.max(1, v.dpr);
      g.beginPath();
      for (let c = 0; c <= v.cols; c++) { g.moveTo(v.x0 + c * s + 0.5, v.y0); g.lineTo(v.x0 + c * s + 0.5, v.y0 + bh); }
      for (let r = 0; r <= v.rows; r++) { g.moveTo(v.x0, v.y0 + r * s + 0.5); g.lineTo(v.x0 + bw, v.y0 + r * s + 0.5); }
      g.stroke();
    }
    v.layer = cv;
  }

  // ---------- effects ----------
  // pulse: water runs along a pipe just joined; flash: a hinted pipe glows; win: water through all of them, sparks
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
    const L = v.look, s = v.s;
    // filled cells take a tint of their pipe's colour
    const gap = Math.max(1, Math.round(s * 0.05));
    board.paths.forEach((p, c) => {
      if (!p.length) return;
      g.fillStyle = L.tintWith ? shade(L.tintWith, 0, L.tint) : shade(v.color(c), 0, L.tint);
      for (const i of p) { const [col, row] = colRow(i); rr(g, v.x0 + col * s + gap, v.y0 + row * s + gap, s - gap * 2, s - gap * 2, s * 0.16); g.fill(); }
    });
    // pipes
    const won = v.fx.find((f) => f.kind === 'win');
    board.paths.forEach((p, c) => { if (p.length > 1) pipe(g, p, c, board.complete(c)); });
    // water in joined pipes
    for (const f of v.fx) {
      if (f.kind !== 'pulse' && f.kind !== 'win') continue;
      const k = (t - f.t0) / f.dur;
      board.paths.forEach((p, c) => {
        if (p.length < 2 || (f.kind === 'pulse' && c !== f.c)) return;
        water(g, p, k, t - f.t0);
      });
    }
    for (const f of v.fx) if (f.kind === 'flash' && board.paths[f.c].length > 1) {
      const k = 1 - (t - f.t0) / f.dur;
      g.save(); g.globalAlpha = Math.max(0, k) * 0.7;
      line(g, board.paths[f.c]); g.strokeStyle = '#fff'; g.lineWidth = s * 0.62; g.stroke();
      g.restore();
      pipe(g, board.paths[f.c], f.c, board.complete(f.c));
    }
    // valves on top
    board.ends.forEach(([a, b], c) => { const done = board.complete(c); valve(g, a, c, done, won); valve(g, b, c, done, won); });
    // the finger: a soft disc of the colour being drawn, so it shows round the fingertip
    if (v.finger && board.drag) {
      const [fx, fy] = v.finger;
      g.fillStyle = shade(v.color(board.drag.c), 0, 0.22);
      g.beginPath(); g.arc(fx * v.dpr, fy * v.dpr, s * 0.95, 0, Math.PI * 2); g.fill();
    }
    for (const f of v.fx) if (f.kind === 'spark' && t >= f.t0) spark(g, f, (t - f.t0) / f.dur);
  };

  function line(g, p) {
    g.beginPath();
    p.forEach((i, k) => { const [x, y] = v.center(i); if (k) g.lineTo(x, y); else g.moveTo(x, y); });
    g.lineCap = 'round'; g.lineJoin = 'round';
  }
  function pipe(g, p, c, done) {
    const L = v.look, s = v.s, col = v.color(c);
    line(g, p);
    if (L.pipe === 'tube') {
      g.strokeStyle = shade(col, -0.45); g.lineWidth = s * 0.44; g.stroke();
      g.strokeStyle = col; g.lineWidth = s * 0.34; g.stroke();
      g.save(); g.translate(-s * 0.05, -s * 0.06);
      g.strokeStyle = shade(col, 0.55, 0.75); g.lineWidth = s * 0.08; g.stroke();
      g.restore();
      // couplings where the tube turns
      for (let k = 1; k < p.length - 1; k++) {
        const [a, b] = [p[k - 1], p[k + 1]];
        if (Math.abs(a - b) === 2 || Math.abs(a - b) === 2 * v.level.w) continue;   // straight on
        const [x, y] = v.center(p[k]);
        g.fillStyle = shade(col, -0.3); g.beginPath(); g.arc(x, y, s * 0.25, 0, Math.PI * 2); g.fill();
        g.fillStyle = shade(col, 0.25); g.beginPath(); g.arc(x - s * 0.04, y - s * 0.04, s * 0.16, 0, Math.PI * 2); g.fill();
      }
    } else if (L.pipe === 'hose') {
      g.strokeStyle = shade(col, -0.5); g.lineWidth = s * 0.4; g.stroke();
      g.strokeStyle = col; g.lineWidth = s * 0.3; g.stroke();
      g.setLineDash([s * 0.05, s * 0.18]); g.strokeStyle = shade(col, -0.25); g.lineWidth = s * 0.3; g.stroke(); g.setLineDash([]);
    } else if (L.pipe === 'marker') {
      g.strokeStyle = shade(col, 0, 0.9); g.lineWidth = s * 0.36; g.stroke();
    } else {   // glow
      g.strokeStyle = shade(col, 0, done ? 0.22 : 0.14); g.lineWidth = s * 0.62; g.stroke();
      g.strokeStyle = shade(col, 0, 0.55); g.lineWidth = s * 0.34; g.stroke();
      g.strokeStyle = shade(col, 0.6); g.lineWidth = s * 0.12; g.stroke();
    }
  }
  function water(g, p, k, ms) {
    const s = v.s;
    line(g, p);
    g.save();
    g.globalAlpha = Math.max(0, Math.sin(Math.PI * Math.min(1, k))) * 0.85;
    g.setLineDash([s * 0.22, s * 0.48]); g.lineDashOffset = -ms * 0.004 * s;
    g.strokeStyle = '#fff'; g.lineWidth = s * 0.12; g.stroke();
    g.restore();
  }
  function valve(g, i, c, done, won) {
    const L = v.look, s = v.s, [x, y] = v.center(i), col = v.color(c);
    const r = s * (L.valve === 'dot' ? 0.34 : 0.37) * (won ? 1 + 0.06 * Math.sin((performance.now() - won.t0) / 90) : 1);
    if (L.valve === 'metal') {
      g.fillStyle = '#9aa6bd'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#e9eef7'; g.beginPath(); g.arc(x - r * 0.12, y - r * 0.12, r * 0.86, 0, Math.PI * 2); g.fill();
      g.fillStyle = col; g.beginPath(); g.arc(x, y, r * 0.72, 0, Math.PI * 2); g.fill();
      g.fillStyle = shade(col, 0.5, 0.7); g.beginPath(); g.arc(x - r * 0.25, y - r * 0.28, r * 0.22, 0, Math.PI * 2); g.fill();
    } else if (L.valve === 'tap') {
      g.fillStyle = shade(col, -0.45); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = col; g.beginPath(); g.arc(x, y, r * 0.8, 0, Math.PI * 2); g.fill();
      g.strokeStyle = shade(col, -0.45); g.lineWidth = s * 0.07; g.lineCap = 'round';   // the handle of a tap
      g.beginPath(); g.moveTo(x - r * 0.5, y); g.lineTo(x + r * 0.5, y); g.stroke();
    } else if (L.valve === 'ring') {
      g.fillStyle = shade(col, 0, 0.25); g.beginPath(); g.arc(x, y, r * 1.15, 0, Math.PI * 2); g.fill();
      g.fillStyle = col; g.beginPath(); g.arc(x, y, r * 0.8, 0, Math.PI * 2); g.fill();
      g.fillStyle = shade(col, 0.7); g.beginPath(); g.arc(x, y, r * 0.38, 0, Math.PI * 2); g.fill();
    } else {
      g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    if (done && L.valve !== 'ring') {   // joined: a bright rim
      g.strokeStyle = shade(col, 0.6, 0.9); g.lineWidth = s * 0.05; g.beginPath(); g.arc(x, y, r + s * 0.05, 0, Math.PI * 2); g.stroke();
    }
    if (v.signs) {
      const k = s * 0.25, light = ['#facc15', '#f1f5f9', '#84cc16', '#eab308'].includes(col);
      g.save(); g.translate(x, y); g.scale(k, k);
      g.beginPath(); SIGNS[c % SIGNS.length](g);
      if (c % SIGNS.length === SIGNS.length - 1) { g.strokeStyle = light ? '#1f2937' : '#fff'; g.lineWidth = 0.26; g.lineCap = 'round'; g.stroke(); }
      else { g.fillStyle = light ? '#1f2937' : '#fff'; g.fill('evenodd'); }
      g.restore();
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

function rr(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

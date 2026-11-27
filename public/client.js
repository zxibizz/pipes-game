// The page: screens, the finger, saving, the path of levels and the puzzle of the day. The rules are in core.js, the
// levels in gen.js (made in gen-worker.js), the drawing in view.js, the sounds in sounds.js; the shell is game-kit's.
import './lang.js';   // first: it puts the words into the page
import { initNav, toHub, IN_HUB } from './hubnav.js';
import { VERSION } from './version.js';
import { t, lang } from './kit/i18n.js';
import { initShell, makeCanvas, loop, view as screen } from './kit/shell.js';
import { initAudio } from './kit/audio.js';
import { load, save, remove, loadSettings } from './kit/store.js';
import { initUpdate, home as updateHome } from './kit/update.js';
import { addIcons } from './kit/icons.js';
import { $, on, langSheet, settingsSheet, switchRow, anySheetOpen, versionLabel } from './kit/ui.js';
import { perfStrip, perfOn } from './kit/perf.js';
import { Board } from './core.js';
import { GEN_VERSION, dayKey, makeLevel, makeDaily } from './gen.js';
import { createView, LOOKS } from './view.js';
import { sfx } from './sounds.js';

addIcons({
  pipe: 'M3 6h8a7 7 0 0 1 7 7v7h-4v-7a3 3 0 0 0-3-3H3z M1 4h2v8H1z M12 20h8v2h-8z',
  signs: 'M6.5 3 11 11H2zM17.5 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM3 14h7v7H3zM17.5 13l4 4-4 4-4-4z',
});

// ---------- saved state ----------
const SET_KEY = 'pipes.settings', PROG_KEY = 'pipes.progress', GAME_KEY = 'pipes.game', DAY_KEY = 'pipes.day';
const settings = loadSettings(SET_KEY, { vol: 0.6, music: 0, haptic: true, signs: false, look: 'night' });
const progress = load(PROG_KEY, 1, null) || { level: 1, days: {} };
const saveSettings = () => save(SET_KEY, settings);
const saveProgress = () => save(PROG_KEY, progress);
// for the owner's look-pick: ?look=garden in the address once, and it stays
const askedLook = new URLSearchParams(location.search).get('look');
if (askedLook && LOOKS[askedLook]) { settings.look = askedLook; saveSettings(); }
initAudio(settings);

// ---------- levels: made in a worker, kept once made ----------
const made = new Map(), pending = new Map();
let worker = null;
const makeHere = (id) => (id[0] === 'D' ? makeDaily(id.slice(1)) : makeLevel(Number(id.slice(1))));
// a level that can't be made (the generator gave up) rejects: the game goes back home instead of waiting forever
function settle(id, level, error = null) {
  const p = pending.get(id);
  pending.delete(id);
  if (level) made.set(id, level);
  if (p) { if (level) p.ok(level); else p.no(new Error(error || 'no level')); }
}
const makeSafe = (id) => { try { return [makeHere(id), null]; } catch (e) { return [null, String(e)]; } };
try {
  worker = new Worker('gen-worker.js', { type: 'module' });
  worker.onmessage = (e) => { const { id, level, ms, error } = e.data; if (perf) perf.event(`gen ${id} ${ms | 0}ms`); settle(id, level, error); };
  worker.onerror = () => {   // an old browser without module workers: make them here
    worker = null;
    for (const id of [...pending.keys()]) settle(id, ...makeSafe(id));
  };
} catch { worker = null; }
function getLevel(id) {
  if (made.has(id)) return Promise.resolve(made.get(id));
  if (pending.has(id)) return pending.get(id).p;
  if (!worker) {
    const [l, err] = makeSafe(id);
    if (!l) return Promise.reject(new Error(err));
    made.set(id, l);
    return Promise.resolve(l);
  }
  let ok, no; const p = new Promise((a, b) => { ok = a; no = b; });
  p.catch(() => {});   // a prefetch nobody waits for must not report an unhandled rejection
  pending.set(id, { p, ok, no });
  worker.postMessage({ id });
  return p;
}

// ---------- the game ----------
let mode = 'home';   // home | play | won
let game = null;     // { id, kind: 'path' | 'day', n, key, level, board }
const v = createView();
v.setLook(settings.look);
v.signs = settings.signs;
const perf = perfStrip();

function applyLook() {
  const L = LOOKS[v.lookId];
  document.documentElement.style.setProperty('--bg', L.bg);
  document.body.classList.toggle('light', L.light);
  document.querySelector('meta[name="theme-color"]').setAttribute('content', L.bg);
  v.dirty = true;
}
applyLook();

function storeGame() {
  if (!game) return;
  save(game.kind === 'path' ? GAME_KEY : DAY_KEY, { id: game.id, gen: GEN_VERSION, state: game.board.save() });
}
function storedState(kind, id) {
  const s = load(kind === 'path' ? GAME_KEY : DAY_KEY, 1, null);
  return s && s.id === id && s.gen === GEN_VERSION ? s.state : null;
}

// Every start and every way home takes a new ticket: a level that arrives after the player went elsewhere is dropped.
let ticket = 0;
async function start(kind, n) {
  const key = kind === 'day' ? dayKey() : null, id = kind === 'day' ? `D${key}` : `L${n}`, mine = ++ticket;
  const wait = setTimeout(() => { if (mine === ticket) $('wait').hidden = false; }, 150);
  let level;
  try { level = await getLevel(id); } catch (e) { console.error(e); level = null; }
  clearTimeout(wait);
  if (mine !== ticket) return;
  $('wait').hidden = true;
  if (!level) { goHome(); return; }
  game = { id, kind, n, key, level, board: new Board(level, storedState(kind, id)) };
  mode = 'play';
  v.clearFx();
  $('home').hidden = true; $('win').hidden = true; $('hud').hidden = false; $('tools').hidden = false;
  $('title').textContent = kind === 'day' ? t('daily') : t('level', n);
  layoutBoard();
  stats();
  if (kind === 'path') getLevel(`L${n + 1}`);   // the next one, made while this one is played
  if (game.board.solved()) won(true);
}

function stats() {
  const b = game.board, j = `${b.connected()}/${b.k}`, f = `${Math.floor((100 * b.filled()) / b.n)}%`;
  $('joinedN').textContent = j; $('filledN').textContent = f;
  $('statJoined').setAttribute('aria-label', `${t('a11y.joined')}: ${j}`);
  $('statFilled').setAttribute('aria-label', `${t('a11y.filled')}: ${f}`);
  $('btnUndo').disabled = !b.history.length;
  $('btnClear').disabled = b.filled() === 0;
  v.dirty = true;
}

function won(again = false) {
  mode = 'won';
  const b = game.board;
  if (game.kind === 'path') {
    if (game.n >= progress.level) progress.level = game.n + 1;
    remove(GAME_KEY);
  } else {
    progress.days[game.key] = { moves: b.moves, hints: b.hints };
    // keep a year of days at most
    const keys = Object.keys(progress.days).sort();
    while (keys.length > 366) delete progress.days[keys.shift()];
  }
  saveProgress();
  if (!again) { sfx.win(); v.win(performance.now()); }
  $('winWhat').textContent = game.kind === 'day' ? `${t('daily')} · ${dateLabel(game.key)}` : t('level', game.n);
  $('btnNext').setAttribute('aria-label', game.kind === 'day' ? t('a11y.toPath') : t('a11y.next'));
  setTimeout(() => { if (mode === 'won') { $('win').hidden = false; $('tools').hidden = true; } }, again ? 0 : 1300);
}

function goHome() {
  ticket++; $('wait').hidden = true;
  if (game && mode === 'play') { endStroke(); storeGame(); }
  mode = 'home'; game = null; ptr = null; v.finger = null;
  $('hud').hidden = true; $('tools').hidden = true; $('win').hidden = true; $('home').hidden = false;
  $('homeLevel').textContent = t('level', progress.level);
  const today = dayKey();
  $('dailyWhen').textContent = dateLabel(today);
  $('dailyOk').toggleAttribute('hidden', !progress.days[today]);   // (an SVG element has no .hidden)
  layoutBoard();
  v.clearFx();
  updateHome();
  getLevel(`L${progress.level}`);   // ready by the time the button is tapped
}
const dateLabel = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  try { return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' }).format(new Date(y, m - 1, d)); } catch { return key; }
};

// ---------- screen ----------
let c = null;
const compact = matchMedia('(orientation: landscape) and (max-height: 540px)');
// the home screen shows a small solved board in the chosen look, between the title and the play button
let art = null;
function homeArt() {
  if (!art) {
    const level = makeLevel(1);
    art = { level, board: new Board(level) };
    level.solution.forEach((p, i) => { art.board.paths[i] = p.slice(); });
  }
  return art;
}
function layoutBoard() {
  if (!c) return;
  if (!game) {
    const r = $('art').getBoundingClientRect(), side = Math.min(r.width * 0.62, r.height - 24, 260);
    if (mode !== 'home' || side < 70) { v.layout(null, null, c.W, c.H, c.dpr); return; }
    v.layout(homeArt().level, { x: r.left + (r.width - side) / 2, y: r.top + (r.height - side) / 2, w: side, h: side }, c.W, c.H, c.dpr);
    return;
  }
  const ins = screen.insets, hud = $('hud').getBoundingClientRect();
  // the tools are hidden under the win card: their place is measured with them shown for a moment (no paint between)
  const hidden = $('tools').hidden;
  $('tools').hidden = false;
  const btns = [...$('tools').querySelectorAll('button')].map((b) => b.getBoundingClientRect());
  $('tools').hidden = hidden;
  const area = { x: ins.l + 12, y: hud.bottom + 6, w: 0, h: 0 };
  if (compact.matches) {   // on its side: the bar is a column on the left, the tools a column on the right
    const left = Math.min(...btns.map((r) => r.left));
    area.x = hud.right + 6; area.y = screen.top + 8;
    area.w = left - 10 - area.x; area.h = screen.h - ins.b - 8 - area.y;
  } else {
    const top = Math.min(...btns.map((r) => r.top));
    area.w = screen.w - ins.r - 12 - area.x; area.h = top - 12 - area.y;
  }
  v.layout(game.level, area, c.W, c.H, c.dpr);
}
initShell({
  resize() {
    c = makeCanvas(document.body, c);
    bindCanvas(c.cv);
    layoutBoard();
  },
});

loop((dt, t) => {
  if (!perfOn && !v.busy(t)) return;   // a still board is not drawn again
  const t0 = performance.now();
  v.draw(c.ctx, game ? game.board : v.level ? homeArt().board : null, t);
  if (perf) { perf.frame(t, performance.now() - t0); perf.draw(c.ctx, c.W, c.H, c.dpr, 'v' + VERSION); }
});

// ---------- the finger ----------
let ptr = null, joinedNow = new Set();
function bindCanvas(cv) {
  cv.addEventListener('pointerdown', down);
  cv.addEventListener('pointermove', moveTo);
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('lostpointercapture', up);
}
function down(e) {
  if (mode !== 'play' || ptr !== null || anySheetOpen()) return;
  const cell = v.cellAt(e.clientX, e.clientY);
  if (cell < 0 || !game.board.begin(cell)) return;
  ptr = e.pointerId; joinedNow = new Set();
  try { e.target.setPointerCapture(ptr); } catch { /* */ }
  v.finger = [e.clientX, e.clientY]; v.dirty = true;
  sfx.tap();
}
// Walk the pipe towards the finger cell by cell (a fast finger skips cells): along the longer way first, the other
// way when that one is shut. A step the rules refuse ends the walk.
function moveTo(e) {
  if (e.pointerId !== ptr || !game) return;
  v.finger = [e.clientX, e.clientY]; v.dirty = true;
  const b = game.board, target = v.cellAt(e.clientX, e.clientY, true), [tc, tr] = v.colRow(target);
  for (let guard = 0; guard < 60; guard++) {
    const h = b.head();
    if (!h || h.cell === target) break;
    const [hc, hr] = v.colRow(h.cell), dc = Math.sign(tc - hc), dr = Math.sign(tr - hr);
    const tries = Math.abs(tc - hc) >= Math.abs(tr - hr) ? [[dc, 0], [0, dr]] : [[0, dr], [dc, 0]];
    let stepped = false;
    for (const [sc, sr] of tries) {
      if (!sc && !sr) continue;
      const before = b.filled(), what = b.move(v.cellOf(hc + sc, hr + sr));
      if (!what) continue;
      stepped = true;
      const len = b.paths[h.c].length;
      if (what === 'grow') { sfx.grow(len); if (b.filled() < before + 1) sfx.cut(); }
      else if (what === 'back') sfx.back();
      else if (what === 'join') { sfx.join(len); v.pulse(h.c, performance.now()); joinedNow.add(h.c); }
      break;
    }
    if (!stepped) break;
  }
  stats();
}
function endStroke() {
  if (!game || !game.board.drag) return null;
  return game.board.end();
}
function up(e) {
  if (e.pointerId !== ptr) return;
  ptr = null; v.finger = null;
  const r = endStroke();
  if (!r) return;
  if (r.changed) {
    for (const col of r.joined) if (!joinedNow.has(col)) { sfx.join(game.board.paths[col].length); v.pulse(col, performance.now()); }
    storeGame();
  }
  stats();
  if (r.solved) won();
}

// ---------- tools ----------
on('btnUndo', () => { if (mode === 'play' && game.board.undo()) { sfx.undo(); storeGame(); stats(); } });
on('btnClear', () => { if (mode === 'play' && game.board.clear()) { sfx.clear(); storeGame(); stats(); } });
on('btnHint', () => {
  if (mode !== 'play') return;
  const col = game.board.hint();
  if (col < 0) return;
  sfx.hint(); v.flash(col, performance.now()); storeGame(); stats();
  if (game.board.solved()) won();
});
on('btnHome', goHome);
on('btnWinHome', goHome);
on('btnNext', () => start('path', game.kind === 'day' ? progress.level : game.n + 1));
on('btnPlay', () => start('path', progress.level));
on('btnDaily', () => start('day'));

// ---------- sheets ----------
const langs = langSheet({ beforeReload: () => storeGame() });
const sets = settingsSheet(settings, {
  save: saveSettings,
  preview: () => sfx.preview(),
  rows: [switchRow('signs', t('a11y.symbols'), () => settings.signs, (on2) => { settings.signs = on2; v.signs = on2; v.dirty = true; saveSettings(); })],
});
on('btnLang', () => langs.open());
// opened inside the hub (all the family's games on one address, the game under its own path): a button back to it
$('btnHub').hidden = !IN_HUB;
$('btnHub').addEventListener('click', (e) => { e.preventDefault(); toHub(); });
// the phone's "back": in a puzzle — the game's home screen (the puzzle is kept as it is; there is no pause here),
// on the home screen — out to the hub (hubnav.js)
initNav({ inside: () => mode !== 'home', back: () => goHome() });
on('btnSet', () => sets.open());
on('btnGameSet', () => sets.open());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (ptr !== null) { ptr = null; v.finger = null; const r = endStroke(); if (r && r.solved) won(); }
  storeGame();
});
addEventListener('pagehide', storeGame);
initUpdate({ button: $('btnUpdate'), idle: () => mode === 'home' && !anySheetOpen() });
versionLabel($('home'), VERSION);
goHome();

// for test scripts: the game's state and a way to play it without a finger
window.__pipes = {
  get mode() { return mode; },
  get game() { return game; },
  view: v, progress, start, goHome,
  solveAllBut(k = 1) {   // lay every pipe of the solution but the last k, as strokes would
    const b = game.board;
    game.level.solution.slice(0, game.level.solution.length - k).forEach((p) => { b.begin(p[0]); p.slice(1).forEach((x) => b.move(x)); b.end(); });
    storeGame(); stats();
  },
};

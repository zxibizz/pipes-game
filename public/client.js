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
import { GEN_VERSION, CHAPTERS, chapterLength, dayKey, makeById } from './gen.js';
import { PACK_VERSION, packLength, rulesOf } from './pack.js';
import { createView } from './view.js';
import { sfx } from './sounds.js';

addIcons({
  'ch-plain': 'M5 3a3 3 0 0 1 2.83 2H14a4 4 0 0 1 4 4v6.17a3 3 0 1 1-2 0V9a2 2 0 0 0-2-2H7.83A3 3 0 1 1 5 3z',
  'ch-wall': 'M3 5h8v4H3zM13 5h8v4h-8zM3 15h8v4H3zM13 15h8v4h-8zM7 10h10v4H7z',
  'ch-bridge': 'M2 9.5h20v5H2zM9.5 2h5v5.5h-5zM9.5 16.5h5V22h-5z',
  'ch-wrap': 'M7 7v3.5h10V7l5 5-5 5v-3.5H7V17l-5-5z',
  'ch-shape': 'M12 21 3.4 12.4a5.3 5.3 0 0 1 0-7.4 5.3 5.3 0 0 1 7.4 0L12 6.2 13.2 5a5.3 5.3 0 0 1 7.4 0 5.3 5.3 0 0 1 0 7.4z',
  'ch-mix': 'M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z',
  prev: 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z',
  next: 'M8.6 16.6 10 18l6-6-6-6-1.4 1.4L13.2 12z',
  signs: 'M6.5 3 11 11H2zM17.5 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM3 14h7v7H3zM17.5 13l4 4-4 4-4-4z',
});

// ---------- the modes ----------
// Easy is the chapters, a rule at a time. Medium and hard have all the rules from the first level, on boards made
// beforehand (pack.js). All of them are lines of levels, by one number `ch`: the chapters, then medium, then hard.
const LINES = [...CHAPTERS, { id: 'medium', pack: true }, { id: 'hard', pack: true }];
const MODES = ['easy', 'medium', 'hard'];
const lineLength = (ch) => (LINES[ch].pack ? packLength(LINES[ch].id) : chapterLength(ch));
const levelId = (ch, n) => `L${LINES[ch].id}-${n}`;

// ---------- saved state ----------
const SET_KEY = 'pipes.settings', PROG_KEY = 'pipes.progress', GAME_KEY = 'pipes.game', DAY_KEY = 'pipes.day';
const settings = loadSettings(SET_KEY, { vol: 0.6, music: 0, haptic: true, signs: false });
// progress: ch — the chapter chosen; at — by chapter, the level to play next; done — by chapter, how many are solved;
// solved — all the levels ever solved; days — the puzzles of the day solved (a + after the date: of medium and hard);
// mode — easy | medium | hard; ok — by mode, the numbers of its levels solved; seen — by rule, levels solved with it
const progress = load(PROG_KEY, 1, null) || { days: {} };
if (!Array.isArray(progress.at)) {   // up to 0.2 there was one path and no chapters: its levels count for the first one
  const old = Math.max(0, (progress.level | 0) - 1), len = chapterLength(0);
  progress.at = CHAPTERS.map(() => 1); progress.done = CHAPTERS.map(() => 0);
  progress.done[0] = Math.min(old, len);
  progress.at[0] = old < len ? old + 1 : 1;
  progress.ch = old < len ? 0 : 1;
  progress.solved = old;
  delete progress.level;
}
if (!MODES.includes(progress.mode)) progress.mode = 'medium';
if (!progress.ok || progress.pack !== PACK_VERSION) progress.ok = {};   // other levels: none of them is solved yet
progress.pack = PACK_VERSION;
if (!progress.seen) progress.seen = Object.fromEntries(CHAPTERS.map((q, ch) => [q.id, progress.done[ch] || 0]));
LINES.forEach((q, ch) => {
  progress.at[ch] = Math.min(Math.max(1, progress.at[ch] | 0), lineLength(ch));
  if (q.pack && !Array.isArray(progress.ok[q.id])) progress.ok[q.id] = [];
});
// the line of the chosen mode
const line = () => (progress.mode === 'easy' ? progress.ch : LINES.findIndex((q) => q.id === progress.mode));
const saveSettings = () => save(SET_KEY, settings);
const saveProgress = () => save(PROG_KEY, progress);
initAudio(settings);

// ---------- levels: made in a worker, kept once made ----------
const made = new Map(), pending = new Map();
let worker = null;
// a level that can't be made (the generator gave up) rejects: the game goes back home instead of waiting forever
function settle(id, level, error = null) {
  const p = pending.get(id);
  pending.delete(id);
  if (level) made.set(id, level);
  if (p) { if (level) p.ok(level); else p.no(new Error(error || 'no level')); }
}
const makeSafe = (id) => { try { return [makeById(id), null]; } catch (e) { return [null, String(e)]; } };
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
let game = null;     // { id, kind: 'path' | 'day', ch, n, key, level, board }
const v = createView();
v.signs = settings.signs;
const perf = perfStrip();

// the board left half drawn: one for every chapter, for every medium and hard level, and for the
// day: the easy puzzle and the other one apart
const version = (id) => (id[0] === 'P' || /^L(medium|hard)-/.test(id) ? `p${PACK_VERSION}` : GEN_VERSION);
const gameKey = (kind, ch, n, id) => (kind === 'path' ? `${GAME_KEY}.${LINES[ch].id}${LINES[ch].pack ? `-${n}` : ''}` : DAY_KEY + (id[0] === 'P' ? '.pack' : ''));
function storeGame() {
  if (!game || mode !== 'play') return;   // a solved board is not kept
  save(gameKey(game.kind, game.ch, game.n, game.id), { id: game.id, gen: version(game.id), state: game.board.save() });
}
function storedState(kind, ch, n, id) {
  const s = load(gameKey(kind, ch, n, id), 1, null);
  return s && s.id === id && s.gen === version(id) ? s.state : null;
}
const chapterName = (ch) => t(LINES[ch].pack ? `diff.${LINES[ch].id}` : `ch.${LINES[ch].id}`);
// the level after this one: the next of the chapter, or, at its end, the next chapter from where it was left
// (medium and hard: the next level not solved yet, round to the first ones; all solved — simply the next)
function after(ch, n) {
  const len = lineLength(ch);
  if (!LINES[ch].pack) return n < len ? [ch, n + 1] : [ch + 1, progress.at[ch + 1]];
  const ok = progress.ok[LINES[ch].id];
  for (let k = 1; k < len; k++) { const m = ((n - 1 + k) % len) + 1; if (!ok.includes(m)) return [ch, m]; }
  return [ch, (n % len) + 1];
}

// Every start and every way home takes a new ticket: a level that arrives after the player went elsewhere is dropped.
let ticket = 0;
const dayId = () => (progress.mode === 'easy' ? 'D' : 'P') + dayKey(), dayMark = () => dayKey() + (progress.mode === 'easy' ? '' : '+');
async function start(kind, ch = 0, n = 1) {
  const key = kind === 'day' ? dayMark() : null, id = kind === 'day' ? dayId() : levelId(ch, n), mine = ++ticket;
  const wait = setTimeout(() => { if (mine === ticket) $('wait').hidden = false; }, 150);
  let level;
  try { level = await getLevel(id); } catch (e) { console.error(e); level = null; }
  clearTimeout(wait);
  if (mine !== ticket) return;
  $('wait').hidden = true;
  if (!level) { goHome(); return; }
  game = { id, kind, ch, n, key, level, board: new Board(level, storedState(kind, ch, n, id)) };
  if (kind === 'path') { if (!LINES[ch].pack) progress.ch = ch; progress.mode = LINES[ch].pack ? LINES[ch].id : 'easy'; progress.at[ch] = n; saveProgress(); }
  mode = 'play';
  v.clearFx(); v.touch(performance.now());
  $('home').hidden = true; $('win').hidden = true; $('hud').hidden = false; $('tools').hidden = false;
  $('title').textContent = kind === 'day' ? t('daily') : `${chapterName(ch)} · ${n}`;
  // a rule still new to the player: one line about it over the board
  const fresh = rulesOf(level).find((x) => (progress.seen[x] | 0) < 2);
  $('rule').hidden = !fresh;
  if (fresh) $('rule').textContent = t(`rule.${fresh}`);
  layoutBoard();
  stats();
  if (kind === 'path') getLevel(levelId(...after(ch, n)));   // the next one, made while this one is played
  if (game.board.solved()) won(true);
}

function stats() {
  const b = game.board, j = `${b.connected()}/${b.k}`, f = `${Math.floor((100 * b.filled()) / b.count)}%`;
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
    const { ch, n } = game, q = LINES[ch];
    if (!again) progress.solved++;
    if (q.pack) {
      if (!progress.ok[q.id].includes(n)) progress.ok[q.id].push(n);
      progress.at[ch] = after(ch, n)[1];
    } else {
      progress.done[ch] = Math.max(progress.done[ch], n);
      progress.at[ch] = n < chapterLength(ch) ? n + 1 : 1;
      progress.ch = after(ch, n)[0];
    }
    remove(gameKey('path', ch, n));
  } else {
    progress.days[game.key] = { moves: b.moves, hints: b.hints };
    // keep a year of days at most, two puzzles a day
    const keys = Object.keys(progress.days).sort();
    while (keys.length > 732) delete progress.days[keys.shift()];
  }
  if (!again) for (const r of rulesOf(game.level)) progress.seen[r] = (progress.seen[r] | 0) + 1;
  saveProgress();
  $('winWhat').textContent = game.kind === 'day' ? `${t('daily')} · ${dateLabel(game.key)}` : `${chapterName(game.ch)} · ${game.n}${LINES[game.ch].endless ? '' : ` / ${lineLength(game.ch)}`}`;
  $('btnNext').setAttribute('aria-label', game.kind === 'day' ? t('a11y.toPath') : t('a11y.next'));
  if (again) { winCard(); return; }
  // the water first comes to the last head, then the wave goes over the board, then the card
  const mine = game, since = performance.now(), last = lastPlace;
  const wave = () => {
    if (mode !== 'won' || game !== mine) return;
    if (v.filling(b) && performance.now() - since < 2500) { setTimeout(wave, 40); return; }
    sfx.win(); v.win(performance.now(), last);
    setTimeout(() => { if (mode === 'won' && game === mine) winCard(); }, 1900);
  };
  setTimeout(wave, 40);
}
function winCard() { $('win').hidden = false; $('tools').hidden = true; }

function goHome() {
  ticket++; $('wait').hidden = true;
  if (game && mode === 'play') { endStroke(); storeGame(); }
  mode = 'home'; game = null; ptr = null; v.finger = null;
  $('hud').hidden = true; $('tools').hidden = true; $('win').hidden = true; $('home').hidden = false;
  homeRows();
  v.clearFx(); v.touch(performance.now());
  layoutBoard();
  updateHome();
  getLevel(levelId(line(), progress.at[line()]));   // ready by the time the button is tapped
}
// what the home screen shows of the chosen mode: the chapters (easy) or the one level with arrows (medium, hard)
function homeRows() {
  const easy = progress.mode === 'easy', ch = line(), n = progress.at[ch];
  for (const b of $('modes').children) b.setAttribute('aria-pressed', String(b.dataset.mode === progress.mode));
  $('chapters').hidden = !easy; $('levels').hidden = easy;
  if (easy) chapterRow();
  else {
    const ok = progress.ok[LINES[ch].id], len = lineLength(ch);
    $('homeLevel').textContent = `${chapterName(ch)} · ${n}`;
    $('levelsN').textContent = `${ok.length} / ${len}`;
    $('levelsOk').classList.toggle('off', !ok.includes(n));
  }
  $('dailyWhen').textContent = dateLabel(dayKey());
  $('dailyOk').toggleAttribute('hidden', !progress.days[dayMark()]);   // (an SVG element has no .hidden)
}
// another mode, chapter or level chosen on the home screen
function chosen() {
  ticket++; $('wait').hidden = true;   // a level still on its way is not wanted any more
  saveProgress(); sfx.tap(); homeRows();
  v.touch(performance.now()); layoutBoard();
  getLevel(levelId(line(), progress.at[line()]));
}
for (const m of MODES) {
  const b = document.createElement('button');
  b.dataset.mode = m; b.textContent = t(`diff.${m}`);
  b.addEventListener('click', () => { if (m !== progress.mode) { progress.mode = m; chosen(); } });
  $('modes').append(b);
}
const turnTo = (by) => { const ch = line(), len = lineLength(ch); progress.at[ch] = ((progress.at[ch] - 1 + by + len) % len) + 1; chosen(); };
on('btnPrev', () => turnTo(-1));
on('btnFwd', () => turnTo(1));
// the chapters: all open, the chosen one bright, under each how far it is solved
function chapterRow() {
  $('chapters').replaceChildren(...CHAPTERS.map((q, ch) => {
    const b = document.createElement('button'), len = chapterLength(ch), done = progress.done[ch], whole = done >= len;
    b.className = ch === progress.ch ? 'on' : '';
    b.setAttribute('aria-label', `${chapterName(ch)}: ${done}${q.endless ? '' : ` / ${len}`}`);
    b.setAttribute('aria-pressed', String(ch === progress.ch));
    b.innerHTML = `<i><svg><use href="#i-ch-${q.id}"/></svg></i><span class="num">${whole ? '<svg><use href="#i-check"/></svg>' : q.endless ? done || '∞' : `${done}/${len}`}</span>`;
    b.addEventListener('click', () => {
      if (ch === progress.ch) return;
      progress.ch = ch; chosen();
    });
    return b;
  }));
  $('homeLevel').textContent = `${chapterName(progress.ch)} · ${progress.at[progress.ch]}`;
}
const dateLabel = (key) => {
  const [y, m, d] = key.replace('+', '').split('-').map(Number);
  try { return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' }).format(new Date(y, m - 1, d)); } catch { return key; }
};

// ---------- screen ----------
let c = null;
const compact = matchMedia('(orientation: landscape) and (max-height: 540px)');
// between the title and play the home screen shows a small board: on easy a solved one of the chosen chapter, its pipes
// filling up; on medium and hard the very level, as the player left it — its solution only once it is solved
const arts = new Map();
let artShown = null;
function homeArt() {
  const ch = line(), pack = LINES[ch].pack, n = pack ? progress.at[ch] : 1, id = levelId(ch, n);
  const solved = !pack || progress.ok[LINES[ch].id].includes(n), state = pack ? storedState('path', ch, n, id) : null, key = `${id} ${solved} ${JSON.stringify(state)}`;
  if (arts.has(key)) return arts.get(key);
  getLevel(id).then((level) => {
    const board = new Board(level, state);
    if (solved && !state) level.solution.forEach((p, i) => { board.paths[i] = p.slice(); });
    if (arts.size > 12) arts.clear();
    arts.set(key, { level, board });
    if (mode === 'home') layoutBoard();
  }, () => {});
  return null;
}
function layoutBoard() {
  if (!c) return;
  if (!game) {
    const r = $('art').getBoundingClientRect(), side = Math.min(r.width * 0.72, r.height - 20, 300), art = mode === 'home' && side >= 70 ? homeArt() : null;
    if (!art) { artShown = null; v.layout(null, null, c.W, c.H, c.dpr); return; }
    v.layout(art.level, { x: r.left + (r.width - side) / 2, y: r.top + (r.height - side) / 2, w: side, h: side }, c.W, c.H, c.dpr);
    if (artShown !== art) { artShown = art; v.pour(); }
    return;
  }
  artShown = null;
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
  v.draw(c.ctx, game ? game.board : artShown ? artShown.board : null, t);
  if (perf) { perf.frame(t, performance.now() - t0); perf.draw(c.ctx, c.W, c.H, c.dpr, 'v' + VERSION); }
});

// ---------- the finger ----------
let ptr = null, joinedNow = new Set(), lastPlace = 0;   // lastPlace: where the last pipe was joined
v.onArrive = () => { if (mode !== 'home') sfx.arrive(); };
function bindCanvas(cv) {
  cv.addEventListener('pointerdown', down);
  cv.addEventListener('pointermove', moveTo);
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('lostpointercapture', up);
}
function down(e) {
  if (mode === 'won' && $('win').hidden && !v.filling(game.board)) { winCard(); return; }   // in a hurry
  if (mode !== 'play' || ptr !== null || anySheetOpen()) return;
  v.touch(performance.now());
  const cell = v.cellAt(e.clientX, e.clientY);
  if (cell < 0 || !game.board.begin(game.board.placeAt(cell))) return;
  ptr = e.pointerId; joinedNow = new Set();
  try { e.target.setPointerCapture(ptr); } catch { /* */ }
  v.finger = [e.clientX, e.clientY]; v.dirty = true;
  sfx.tap();
}
// one step of the pipe, with its sound; false — the rules refuse it
function stepTo(c, place) {
  const b = game.board, before = b.filled(), what = place < 0 ? null : b.move(place);
  if (!what) return false;
  const len = b.paths[c].length;
  if (what === 'grow') { sfx.grow(len); if (b.filled() < before + 1) sfx.cut(); }
  else if (what === 'back') sfx.back();
  else if (what === 'join') { sfx.join(len); lastPlace = place; joinedNow.add(c); }
  return true;
}
// Walk the pipe towards the finger cell by cell (a fast finger skips cells): along the longer way first, the other
// way when that one is shut. A step the rules refuse ends the walk. A finger that goes on out over an open edge takes
// the pipe round to the other side, and the stroke ends there: the finger is not where the pipe is any more.
function moveTo(e) {
  if (e.pointerId !== ptr || !game) return;
  v.finger = [e.clientX, e.clientY]; v.touch(performance.now());
  const b = game.board, topo = b.topo, target = v.cellAt(e.clientX, e.clientY, true), [tc, tr] = v.colRow(target);
  for (let guard = 0; guard < 60; guard++) {
    const h = b.head();
    if (!h || topo.cell[h.cell] === target) break;
    const [hc, hr] = v.colRow(h.cell), dc = Math.sign(tc - hc), dr = Math.sign(tr - hr);
    const ways = Math.abs(tc - hc) >= Math.abs(tr - hr) ? [[dc, 0], [0, dr]] : [[0, dr], [dc, 0]];
    if (!ways.some(([sc, sr]) => (sc || sr) && stepTo(h.c, topo.step(h.cell, v.boardDir(sc ? 1 - sc : 2 - sr))))) break;
  }
  const h = b.head(), out = v.outside(e.clientX, e.clientY);
  if (h && out >= 0 && topo.cell[h.cell] === target) {
    const d = v.boardDir(out);
    if (topo.overEdge(h.cell, d) && stepTo(h.c, topo.step(h.cell, d))) {
      sfx.through(); v.ping(h.c, b.head().cell, performance.now());
      up(e);
      return;
    }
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
    for (const col of r.joined) if (!joinedNow.has(col)) { sfx.join(game.board.paths[col].length); lastPlace = game.board.paths[col][game.board.paths[col].length - 1]; }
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
  sfx.hint(); v.touch(performance.now()); v.flash(col, performance.now()); sfx.join(game.board.paths[col].length);
  lastPlace = game.board.paths[col][game.board.paths[col].length - 1]; storeGame(); stats();
  if (game.board.solved()) won();
});
on('btnHome', goHome);
on('btnWinHome', goHome);
const goOn = () => start('path', line(), progress.at[line()]);
on('btnNext', goOn);
on('btnPlay', goOn);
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

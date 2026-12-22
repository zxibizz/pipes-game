// The game's sounds. Water is water: recordings (CC0, sources in CREDITS.md), public/sfx/*.wav, loaded on the first
// sound; until they are here the kit's filtered noise stands in. The rest is made of the kit's notes. Everything sits
// low and soft: high beeps tire on a phone speaker, and a puzzle is played for a long while.
import { note, burst, semi, vary, haptic, live, fxBus, level } from './kit/audio.js';

const FILES = ['flow', 'plop1', 'plop2', 'splash'];
const bufs = {};
let loading = false, failedAt = -1e9;
function loadAll(ctx) {
  if (loading || performance.now() - failedAt < 30000) return;
  loading = true;
  const decode = (ab) => new Promise((ok, no) => { const p = ctx.decodeAudioData(ab, ok, no); if (p && p.catch) p.catch(no); });   // old Safari: callbacks only
  Promise.all(FILES.map((id) => fetch(`sfx/${id}.wav`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then(decode).then((b) => { bufs[id] = b; })))
    .catch(() => { failedAt = performance.now(); loading = false; });
}
// a recording: vol — under the player's volume, like the kit's notes; a — a soft start, s; rate — its pitch;
// dur — cut to so many seconds with a soft end; lp — a low-pass, Hz.
// false — not loaded yet (the caller stands in)
function play(id, { rate = 1, vol = 0.2, a = 0.004, delay = 0, dur = 0, lp = 5000 } = {}) {
  const ctx = live();
  if (!ctx) return true;   // no sound now (muted, hidden): nothing to stand in for
  if (!bufs[id]) { loadAll(ctx); return false; }
  const src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(), t = ctx.currentTime + 0.02 + delay;   // a little ahead, as the kit does: no click
  src.buffer = bufs[id]; src.playbackRate.value = rate;
  f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.4;
  const v = vol * level();
  g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a);
  if (dur) { g.gain.setValueAtTime(v, t + dur * 0.6); g.gain.linearRampToValueAtTime(0.0001, t + dur); }
  src.connect(f); f.connect(g); g.connect(fxBus());
  src.onended = () => { src.disconnect(); f.disconnect(); g.disconnect(); };
  src.start(t);
  if (dur) src.stop(t + dur + 0.02);
  return true;
}

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];   // a pentatonic ladder: the longer the pipe, the higher
const BASE = 262;
const step = (n) => semi(BASE, SCALE[Math.min(SCALE.length - 1, n)]);

export const sfx = {
  // a pipe grows by a cell: a soft pluck, a step up the ladder with its length
  grow(len) { note(step(Math.max(0, len - 2)) * vary(0.004), { type: 'triangle', vol: 0.1, a: 0.004, dur: 0.11, lp: 1800 }); },
  back() { note(196 * vary(0.02), { type: 'sine', vol: 0.07, dur: 0.06 }); },
  // a pipe of another colour is cut
  cut() { burst({ type: 'bandpass', f0: 1400, f1: 500, q: 1.2, vol: 0.12, dur: 0.08 }); },
  // joined: water starts running, and a chord on the pipe's length
  join(len) {
    const f = step(Math.min(8, Math.max(2, len - 2)));
    note(f, { type: 'triangle', vol: 0.16, dur: 0.3, lp: 2400 });
    note(f * 1.5, { type: 'triangle', vol: 0.1, dur: 0.36, delay: 0.06, lp: 2400 });
    // the water runs as long as it is seen to (view.js: 9 cells a second, a second at most)
    if (!play('flow', { vol: 0.26, a: 0.12, lp: 2600, rate: vary(0.06), dur: 0.45 + Math.min(0.95, len / 9) })) burst({ type: 'bandpass', f0: 300, f1: 1200, q: 0.9, vol: 0.12, a: 0.06, dur: 0.5 });
    haptic(12);
  },
  // the water is at the far head
  arrive() { play(Math.random() < 0.5 ? 'plop1' : 'plop2', { vol: 0.16, rate: vary(0.12), lp: 2200 }); haptic(8); },
  // out over one edge, in over the other
  through() { note(294, { type: 'sine', vol: 0.14, dur: 0.2, to: 587 }); },
  undo() { note(330, { type: 'triangle', vol: 0.1, dur: 0.08, to: 247, lp: 1500 }); },
  clear() { burst({ type: 'bandpass', f0: 1200, f1: 250, q: 0.8, vol: 0.16, a: 0.02, dur: 0.35 }); },
  hint() { [0, 7, 12].forEach((n, i) => note(semi(392, n), { vol: 0.08, dur: 0.4, delay: i * 0.07 })); },
  win() {
    [0, 4, 7, 12, 16].forEach((n, i) => note(semi(262, n), { type: 'triangle', vol: 0.17, dur: i === 4 ? 0.7 : 0.22, delay: 0.05 + i * 0.09, lp: 2600 }));
    burst({ type: 'bandpass', f0: 250, f1: 1600, q: 0.8, vol: 0.08, a: 0.15, dur: 0.9 });
    play('splash', { vol: 0.25, a: 0.01, lp: 3000 });
    play('flow', { vol: 0.26, a: 0.12, lp: 2600, rate: 0.92, delay: 0.1, dur: 1.4 });
    haptic([12, 50, 12, 50, 40]);
  },
  tap() { note(440, { type: 'triangle', vol: 0.08, dur: 0.06, lp: 1600 }); },
  preview() { note(step(4), { type: 'triangle', vol: 0.16, dur: 0.3, lp: 2400 }); },
};

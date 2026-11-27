// The game's sounds, made of the kit's notes and noise (kit/audio.js). Everything sits low and soft: high beeps tire
// on a phone speaker, and a puzzle is played for a long while.
import { note, burst, semi, vary, haptic } from './kit/audio.js';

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
    burst({ type: 'bandpass', f0: 300, f1: 1200, q: 0.9, vol: 0.12, a: 0.06, dur: 0.5 });
    haptic(12);
  },
  undo() { note(330, { type: 'triangle', vol: 0.1, dur: 0.08, to: 247, lp: 1500 }); },
  clear() { burst({ type: 'bandpass', f0: 1200, f1: 250, q: 0.8, vol: 0.16, a: 0.02, dur: 0.35 }); },
  hint() { [0, 7, 12].forEach((n, i) => note(semi(392, n), { vol: 0.08, dur: 0.4, delay: i * 0.07 })); },
  win() {
    [0, 4, 7, 12, 16].forEach((n, i) => note(semi(262, n), { type: 'triangle', vol: 0.17, dur: i === 4 ? 0.7 : 0.22, delay: 0.05 + i * 0.09, lp: 2600 }));
    burst({ type: 'bandpass', f0: 250, f1: 1600, q: 0.8, vol: 0.18, a: 0.15, dur: 0.9 });
    haptic([12, 50, 12, 50, 40]);
  },
  tap() { note(440, { type: 'triangle', vol: 0.08, dur: 0.06, lp: 1600 }); },
  preview() { note(step(4), { type: 'triangle', vol: 0.16, dur: 0.3, lp: 2400 }); },
};

// The game's sounds, all made of the kit's notes: clean soft tones, as of a kalimba. No recordings and no noise: the
// water and bubbles of 0.3 were heard as rude noises. Everything sits low and soft: high beeps tire on a phone speaker,
// and a puzzle is played for a long while.
import { note, semi, vary, haptic } from './kit/audio.js';

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];   // a pentatonic ladder: the longer the pipe, the higher
const BASE = 262;
const step = (n) => semi(BASE, SCALE[Math.min(SCALE.length - 1, n)]);

// one plucked key: the tone and, for a moment, its octave
function key(f, { vol = 0.14, dur = 0.55, delay = 0 } = {}) {
  note(f, { vol, a: 0.006, dur, delay });
  note(f * 2, { vol: vol * 0.22, a: 0.004, dur: dur * 0.35, delay });
}
let last = 4;   // the step of the pipe joined last: the note at its far head ends its chord

export const sfx = {
  // a pipe grows by a cell: a soft pluck, a step up the ladder with its length
  grow(len) { note(step(Math.max(0, len - 2)) * vary(0.004), { type: 'triangle', vol: 0.1, a: 0.004, dur: 0.11, lp: 1800 }); },
  back() { note(262 * vary(0.01), { type: 'sine', vol: 0.07, dur: 0.06 }); },
  // a pipe of another colour is cut
  cut() { note(294, { type: 'triangle', vol: 0.09, dur: 0.1, to: 220, lp: 1500 }); },
  // joined: two keys going up, the higher the longer the pipe
  join(len) {
    last = Math.min(7, Math.max(2, len - 2));
    key(step(last), { vol: 0.15 });
    key(step(last + 2), { vol: 0.11, delay: 0.09 });
    haptic(12);
  },
  // the water is at the far head: the last key of the chord, quieter
  arrive() { key(step(last + 4), { vol: 0.07, dur: 0.7 }); haptic(8); },
  // out over one edge, in over the other
  through() { note(294, { type: 'sine', vol: 0.14, dur: 0.2, to: 587 }); },
  undo() { note(330, { type: 'triangle', vol: 0.1, dur: 0.08, to: 247, lp: 1500 }); },
  clear() { [4, 2, 0].forEach((n, i) => note(step(n), { type: 'triangle', vol: 0.08, dur: 0.14, delay: i * 0.06, lp: 1500 })); },
  hint() { [0, 7, 12].forEach((n, i) => note(semi(392, n), { vol: 0.08, dur: 0.4, delay: i * 0.07 })); },
  win() {
    [0, 2, 3, 5, 7, 8].forEach((n, i) => key(step(n), { vol: 0.14, dur: i === 5 ? 1.1 : 0.5, delay: 0.05 + i * 0.1 }));
    key(step(5), { vol: 0.08, dur: 1.2, delay: 0.55 });
    haptic([12, 50, 12, 50, 40]);
  },
  tap() { note(440, { type: 'triangle', vol: 0.08, dur: 0.06, lp: 1600 }); },
  preview() { key(step(4), { vol: 0.15 }); },
};

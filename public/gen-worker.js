// Makes levels off the page's thread: the biggest boards take a few hundred milliseconds on a phone.
// Message in: { id } — 'L<n>' for a level of the path, 'D<yyyy-mm-dd>' for a puzzle of the day; out: the level.
import { makeLevel, makeDaily } from './gen.js';

self.onmessage = (e) => {
  const { id } = e.data;
  try {
    const t0 = performance.now();
    const level = id[0] === 'D' ? makeDaily(id.slice(1)) : makeLevel(Number(id.slice(1)));
    self.postMessage({ id, level, ms: performance.now() - t0 });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};

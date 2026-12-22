// Makes levels off the page's thread: the biggest boards take a few hundred milliseconds on a phone.
// Message in: { id } — a level's id (gen.js: makeById); out: the level.
import { makeById } from './gen.js';

self.onmessage = (e) => {
  const { id } = e.data;
  try {
    const t0 = performance.now();
    const level = makeById(id);
    self.postMessage({ id, level, ms: performance.now() - t0 });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};

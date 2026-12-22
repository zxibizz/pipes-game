// The shape of a board: which places a pipe can stand in and where it can go from each. No drawing, no DOM.
//
// A level has a w×h grid and, in its later chapters, some of these:
// - holes: cells that are not there (a board of an unusual shape);
// - walls: [a, b] pairs of neighbouring cells no pipe passes between;
// - bridges: cells where two pipes cross, one straight across, the other straight down;
// - wrapRows / wrapCols: rows and columns whose two ends are joined (out over one edge, in over the other).
//
// All of it becomes one graph, and the rules, the generator and the solver only know the graph. A place is a cell's
// number, 0 … w·h−1; a bridge is two places: the cell's own number is the way across, and an extra number from w·h on
// is the way down. A pipe through a bridge therefore always goes straight, and "the board is full" means every place
// is taken, both ways over a bridge too.
export const RIGHT = 0, DOWN = 1, LEFT = 2, UP = 3;
export const opposite = (d) => (d + 2) & 3;

export function makeTopo({ w, h, holes = [], walls = [], bridges = [], wrapRows = [], wrapCols = [] }) {
  const n = w * h, size = n + bridges.length;
  const hole = new Uint8Array(n), under = new Int16Array(n).fill(-1);
  for (const c of holes) hole[c] = 1;
  bridges.forEach((c, k) => { under[c] = n + k; });
  const shut = new Set();
  for (const [a, b] of walls) { shut.add(a * n + b); shut.add(b * n + a); }
  const wr = new Set(wrapRows), wc = new Set(wrapCols);
  const cell = Int16Array.from({ length: size }, (_, i) => (i < n ? i : bridges[i - n]));
  const go = new Int16Array(size * 4).fill(-1), wrap = new Uint8Array(size * 4);
  for (let i = 0; i < size; i++) {
    const c = cell[i], x = c % w, y = (c / w) | 0;
    if (hole[c]) continue;
    for (let d = 0; d < 4; d++) {
      const across = d === RIGHT || d === LEFT;
      if (under[c] >= 0 && across !== (i < n)) continue;   // on a bridge: one way only
      let nx = x + (d === RIGHT) - (d === LEFT), ny = y + (d === DOWN) - (d === UP), over = 0;
      if (nx < 0 || nx >= w) { if (!wr.has(y)) continue; nx = (nx + w) % w; over = 1; }
      if (ny < 0 || ny >= h) { if (!wc.has(x)) continue; ny = (ny + h) % h; over = 1; }
      const to = ny * w + nx;
      if (hole[to] || (!over && shut.has(c * n + to))) continue;
      go[i * 4 + d] = under[to] >= 0 && !across ? under[to] : to;
      wrap[i * 4 + d] = over;
    }
  }
  const nb = Array.from({ length: size }, (_, i) => [0, 1, 2, 3].map((d) => go[i * 4 + d]).filter((x) => x >= 0));
  // the places in reading order (the two ways of a bridge together): the order the solver fills them in
  const order = [];
  for (let c = 0; c < n; c++) { if (hole[c]) continue; order.push(c); if (under[c] >= 0) order.push(under[c]); }
  return {
    w, h, n, size, count: order.length, hole, under, cell, nb, order,
    step: (i, d) => go[i * 4 + d],
    // the way from place a to its neighbour b: { d, over } (over: through the edge), or null
    way(a, b) {
      for (let d = 0; d < 4; d++) if (go[a * 4 + d] === b) return { d, over: wrap[a * 4 + d] === 1 };
      return null;
    },
    overEdge: (i, d) => wrap[i * 4 + d] === 1,
    isBridge: (i) => under[cell[i]] >= 0,
  };
}

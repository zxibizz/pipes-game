import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Board } from '../public/core.js';
import { makeLevel, makeDaily } from '../public/gen.js';

// a 4×3 board, two colours:   0 1 2 3      A . . B      A: 0 → 8 down the left side
//                              4 5 6 7      . . . .      B: 3 → 11 down the right
//                              8 9 10 11    A . . B
const tiny = () => new Board({ w: 4, h: 3, ends: [[0, 8], [3, 11]], solution: null });
const draw = (b, cells) => { b.begin(cells[0]); for (const c of cells.slice(1)) b.move(c); return b.end(); };

test('drawing: from a valve to its pair joins the colour; a stroke is one undo step', () => {
  const b = tiny();
  const r = draw(b, [0, 4, 8]);
  assert.deepEqual(r, { changed: true, joined: [0], solved: false });
  assert.ok(b.complete(0));
  assert.equal(b.connected(), 1);
  assert.ok(b.undo());
  assert.deepEqual(b.paths[0], []);
  assert.ok(!b.undo());
});

test('drawing: only to neighbours, never onto another valve, never past the pair', () => {
  const b = tiny();
  b.begin(0);
  assert.equal(b.move(5), null, 'not a neighbour');
  assert.equal(b.move(1), 'grow');
  assert.equal(b.move(2), 'grow');
  assert.equal(b.move(3), null, 'another colour\'s valve');
  assert.equal(b.move(6), 'grow');
  assert.equal(b.move(10), 'grow');
  assert.equal(b.move(9), 'grow');
  assert.equal(b.move(8), 'join');
  assert.equal(b.move(4), null, 'a complete pipe goes no further');
  assert.equal(b.move(9), 'back', 'but it can be taken back');
  assert.deepEqual(b.paths[0], [0, 1, 2, 6, 10, 9]);
  b.end();
});

test('drawing: crossing a pipe cuts it, and it grows back when the stroke leaves its cells', () => {
  const b = tiny();
  draw(b, [3, 7, 6, 5, 9, 10, 11]);
  b.begin(0);
  b.move(4); b.move(5);   // into B's pipe: B is cut before 5
  assert.deepEqual(b.paths[1], [3, 7, 6]);
  b.move(4);              // back out: B grows back
  assert.deepEqual(b.paths[1], [3, 7, 6, 5, 9, 10, 11]);
  b.move(8);
  const r = b.end();
  assert.deepEqual(r.joined, [0]);
  assert.ok(b.complete(1));
});

test('drawing: a stroke from the middle of a pipe cuts it back there; a lone valve is no pipe', () => {
  const b = tiny();
  draw(b, [0, 1, 2, 6]);
  b.begin(1);
  assert.deepEqual(b.paths[0], [0, 1]);
  b.move(5);
  b.end();
  assert.deepEqual(b.paths[0], [0, 1, 5]);
  draw(b, [0]);
  assert.deepEqual(b.paths[0], []);
  assert.equal(b.begin(10), false, 'an empty cell starts nothing');
});

test('a whole level: the solution solves it, the hint lays pipes until it is solved', () => {
  for (const level of [makeLevel(0, 3), makeLevel(0, 70), makeDaily('2026-11-27')]) {
    const b = new Board(level);
    for (const p of level.solution) draw(b, p);
    assert.ok(b.solved(), level.id);
    const h = new Board(level);
    let n = 0;
    while (!h.solved() && n < 100) { assert.ok(h.hint() >= 0); n++; }
    assert.ok(h.solved() && h.hints === level.ends.length, level.id);
    assert.equal(h.hint(), -1, 'nothing left to hint');
  }
});

test('a hint cuts what is in its way and is one undo step', () => {
  const level = makeLevel(0, 12), b = new Board(level);
  const s1 = level.solution[1];
  draw(b, level.solution[0]);
  // a wrong pipe for colour 1 through cells of colour 0's solution is impossible to keep: the hint for 1 replaces it
  draw(b, [s1[0], s1[1]]);
  const before = JSON.stringify(b.paths);
  assert.equal(b.hint(), 1);
  assert.deepEqual(b.paths[1], s1);
  assert.ok(b.undo());
  assert.equal(JSON.stringify(b.paths), before);
});

test('start over, save and load', () => {
  const level = makeLevel(0, 5), b = new Board(level);
  draw(b, level.solution[0]); draw(b, level.solution[1]);
  const s = JSON.parse(JSON.stringify(b.save()));
  const c = new Board(level, s);
  assert.deepEqual(c.paths, b.paths);
  assert.equal(c.moves, 2);
  assert.ok(c.undo());
  assert.ok(c.clear());
  assert.equal(c.filled(), 0);
  assert.ok(c.undo(), 'start over is undone too');
  assert.equal(c.connected(), 1);
  const bad = new Board(level, { paths: [[999]] });
  assert.equal(bad.filled(), 0, 'a broken save is ignored');
});

// ---------- the rules of the later chapters ----------
const lay = (b, cells) => { b.begin(b.placeAt(cells[0])); const got = cells.slice(1).map((x) => b.move(x)); return [got, b.end()]; };

test('walls: a pipe does not pass between two cells with a wall', () => {
  const b = new Board({ w: 3, h: 3, walls: [[0, 1]], ends: [[0, 2]], solution: [[0, 3, 4, 1, 2]] });
  assert.deepEqual(lay(b, [0, 1])[0], [null]);
  assert.deepEqual(lay(b, [0, 3, 4, 1, 2])[0], ['grow', 'grow', 'grow', 'join']);
});

test('bridges: two pipes cross, neither turns on it, and the board is full only with both', () => {
  // 3×3 with a bridge in the middle: place 4 is the way across, 9 the way down
  const b = new Board({ w: 3, h: 3, holes: [0, 2, 6, 8], bridges: [4], ends: [[1, 7], [3, 5]], solution: [[1, 9, 7], [3, 4, 5]] });
  assert.equal(b.topo.step(1, 1), 9); assert.equal(b.topo.step(3, 0), 4);
  assert.equal(lay(b, [3, 4, 5])[1].solved, false);
  assert.equal(b.connected(), 1);
  b.begin(1); assert.equal(b.move(9), 'grow'); assert.equal(b.move(3), null, 'no turn on a bridge'); b.end();
  assert.equal(b.connected(), 1, 'the pipe under the bridge did not cut the one on it');
  assert.equal(b.placeAt(4), 9, 'a finger on the bridge takes up the pipe that ends there');
  b.begin(b.placeAt(4)); assert.equal(b.move(7), 'join');
  assert.equal(b.end().solved, true);
});

test('edges that lead round: out on the right, in on the left, and back the same way', () => {
  const b = new Board({ w: 4, h: 2, wrapRows: [0], ends: [[1, 2]], solution: [[1, 0, 3, 2]] });
  b.begin(1); b.move(0);
  assert.equal(b.topo.overEdge(0, 2), true); assert.equal(b.topo.step(0, 2), 3);
  assert.equal(b.move(3), 'grow'); assert.equal(b.move(0), 'back'); assert.equal(b.move(3), 'grow'); assert.equal(b.move(2), 'join');
  assert.equal(b.topo.step(4, 2), -1, 'the other row stays shut');
});

test('shapes: a hole is no place for a pipe and need not be filled', () => {
  const b = new Board({ w: 3, h: 3, holes: [4], ends: [[0, 3]], solution: [[0, 1, 2, 5, 8, 7, 6, 3]] });
  b.begin(1); assert.equal(b.drag, null);
  assert.deepEqual(lay(b, [0, 1, 4])[0], ['grow', null]);
  b.hint();
  assert.equal(b.solved(), true);
});

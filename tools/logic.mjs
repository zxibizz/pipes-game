// How hard a board is for a person. A solver that thinks the way a player does, not the way a computer does:
//  - forced moves: a corner has only one way through, a valve is hemmed in, two colours can't meet;
//  - "what if": suppose a link is there (or is not), follow the forced moves and see whether they end in a dead end; the
//    longer one has to follow, the harder the thought. The easiest thought is always taken first.
// Where no single "what if" helps, the board needs one inside another (stuck).
// More than `most` guesses inside guesses: it gives up there.
// grade() → { work, thoughts, deepest, stuck, open, direct, short, k }
//   work — the sum of all the thoughts' lengths; open — the share of the board the forced moves alone give away at the
//   start; direct — how many pipes go the shortest way between their valves; short — how many are of 4 cells or less.
import { makeTopo } from '../public/topo.js';

export function grade(level, topo = makeTopo(level), most = Infinity) {
  const n = topo.size, order = topo.order, need = new Int8Array(n).fill(2), col0 = new Int8Array(n).fill(-1), k = level.ends.length;
  level.ends.forEach(([a, b], c) => { need[a] = need[b] = 1; col0[a] = col0[b] = c; });
  const EA = [], EB = [], inc = Array.from({ length: n }, () => []);
  for (const a of order) for (const b of topo.nb[a]) if (b > a) { inc[a].push(EA.length); inc[b].push(EA.length); EA.push(a); EB.push(b); }
  const m = EA.length, truth = new Uint8Array(m).fill(2);
  const id = new Map(EA.map((a, e) => [a * n + EB[e], e]));
  for (const p of level.solution) for (let i = 1; i < p.length; i++) truth[id.get(Math.min(p[i - 1], p[i]) * n + Math.max(p[i - 1], p[i]))] = 1;
  const fresh = () => ({ st: new Uint8Array(m), on: new Int8Array(n), un: Int8Array.from(inc, (l) => l.length), mate: Int16Array.from({ length: n }, (_, i) => i), pc: col0.slice() });
  const copy = (d, s) => { d.st.set(s.st); d.on.set(s.on); d.un.set(s.un); d.mate.set(s.mate); d.pc.set(s.pc); };
  const q = new Int32Array(m * 8);
  // sets a link and everything forced by it; the number of links set, or −(that number) − 1 at a dead end
  function follow(s, e0, v0, cap = 1e9) {
    const { st, on, un, mate, pc } = s;
    let head = 0, tail = 0, count = 0;
    const put = (e, v) => { q[tail++] = e * 4 + v; };
    const look = (i) => {   // a place: enough links already, or every one left is needed
      if (on[i] > need[i] || on[i] + un[i] < need[i]) return false;
      if (un[i]) { if (on[i] === need[i]) { for (const e of inc[i]) if (!st[e]) put(e, 2); } else if (on[i] + un[i] === need[i]) for (const e of inc[i]) if (!st[e]) put(e, 1); }
      return true;
    };
    if (e0 < 0) { for (const i of order) if (!look(i)) return -1; for (const i of order) if (!ends(i)) return -1; } else put(e0, v0);
    function ends(a) {   // a loose end: it may not close a ring nor meet another colour
      for (const e of inc[a]) if (!st[e]) { const x = EA[e] === a ? EB[e] : EA[e]; if ((mate[a] === x && pc[a] < 0 && on[a]) || (pc[a] >= 0 && pc[x] >= 0 && pc[a] !== pc[x])) put(e, 2); }
      return true;
    }
    while (head < tail) {
      const x = q[head++], e = x >> 2, v = x & 3;
      if (st[e]) { if (st[e] !== v) return -count - 1; continue; }
      st[e] = v; count++;
      const a = EA[e], b = EB[e];
      un[a]--; un[b]--;
      if (v === 1) {
        on[a]++; on[b]++;
        const p = mate[a], r = mate[b];
        if (p === b) return -count - 1;
        const cp = pc[p], cr = pc[r];
        if (cp >= 0 && cr >= 0 && cp !== cr) return -count - 1;
        const c = cp >= 0 ? cp : cr;
        mate[p] = r; mate[r] = p; pc[p] = c; pc[r] = c;
        ends(p); ends(r);
      }
      if (!look(a) || !look(b)) return -count - 1;
      if (count > cap) return count;
    }
    return reach(s) ? count : -count - 1;
  }
  // every colour not joined yet can still get from one loose end to the other
  const seen = new Int16Array(n), stack = new Int16Array(n);
  function reach(s) {
    const { st, mate, pc } = s;
    seen.fill(-1);
    for (let c = 0; c < k; c++) {
      const [va, vb] = level.ends[c];
      if (mate[va] === vb) continue;
      const from = mate[va], to = mate[vb];
      let sp = 0, ok = false; stack[sp++] = from; seen[from] = c;
      while (sp && !ok) {
        const i = stack[--sp];
        const far = i === from ? i : mate[i];   // through a loose piece of pipe to its other end
        for (const at of far === i ? [i] : [i, far]) for (const e of inc[at]) {
          if (st[e]) continue;
          const x = EA[e] === at ? EB[e] : EA[e];
          if (x === to) { ok = true; break; }
          if (seen[x] === c || pc[x] >= 0) continue;
          seen[x] = c; stack[sp++] = x;
        }
      }
      if (!ok) return false;
    }
    return true;
  }
  const s = fresh(), t = fresh();
  let work = 0, thoughts = 0, deepest = 0, stuck = 0, left;
  const known = () => { let u = 0; for (let e = 0; e < m; e++) if (s.st[e]) u++; return u; };
  if (follow(s, -1, 0) < 0) return null;
  const open = known() / m;
  for (let guard = 0; guard < 400 && (left = m - known()) > 0; guard++) {
    const found = [];
    let best = 1e9;
    for (let e = 0; e < m; e++) if (!s.st[e]) for (const v of [1, 2]) {
      if (truth[e] === v) continue;   // (the true one never ends in a dead end)
      copy(t, s);
      const r = follow(t, e, v, best + 1);   // (a longer thought than the best one is not followed to its end)
      if (r < 0) { const d = -r; found.push([d, e, truth[e]]); if (d < best) best = d; }
    }
    if (!found.length) {   // one "what if" inside another: give away the link that says the most
      if (++stuck > most) break;
      let top = -1, at = -1;
      for (let e = 0; e < m; e++) if (!s.st[e] && truth[e] === 1) { copy(t, s); const r = follow(t, e, 1); if (r > top) { top = r; at = e; } }
      follow(s, at, 1);
      continue;
    }
    for (const [d, e, v] of found.sort((x, y) => x[0] - y[0])) {
      if (d > best + 1) break;
      if (s.st[e]) continue;
      follow(s, e, v);
      thoughts++; work += d; deepest = Math.max(deepest, d);
    }
  }
  // the shortest way between the valves of a pair, past the other valves
  let direct = 0, short = 0;
  level.solution.forEach((p, c) => {
    const dist = new Int16Array(n).fill(-1), [a, b] = level.ends[c], line = [a]; dist[a] = 0;
    for (const i of line) { if (i === b) break; for (const x of topo.nb[i]) if (dist[x] < 0 && (col0[x] < 0 || x === b)) { dist[x] = dist[i] + 1; line.push(x); } }
    if (p.length - 1 === dist[b]) direct++;
    if (p.length <= 4) short++;
  });
  return { work, thoughts, deepest, stuck, open: +open.toFixed(2), direct, short, k };
}

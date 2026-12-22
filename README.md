# Pipes (pipes-game)

A puzzle in the browser: join the valves of each colour with a pipe so that the pipes fill the whole board. No ads, no
timers, no lives, works offline (PWA). Site: `https://pipes.games.bubas.cc`.

## How it plays

- A pipe is drawn with a finger from a valve, or on from the end of a pipe already drawn. Back over its own cells it
  shortens; over another colour's pipe it cuts that one (which grows back if the finger leaves its cells again in the
  same stroke); another colour's valve stops it. A tap on a valve removes its pipe.
- Undo takes back a stroke (also a start-over and a hint), start over empties the board, a hint lays one pipe of the
  solution whole. Hints are unlimited and leave no mark.
- The board is solved when every pair is joined and no cell is empty. The bar shows how many pipes are joined and how
  much of the board is filled.
- **Easy, medium, hard**, switched on the home screen; a new player starts on medium. Easy is the chapters below, a rule
  at a time. Medium and hard have all the rules from the first levels, 30 boards each, any of them open: the arrows on
  the home screen turn to another level, each keeps its own drawing.
- **Chapters** (easy), all open from the start, 15 levels each (`CHAPTERS` in `public/gen.js`): plain boards; **walls** no pipe
  passes; **bridges**, where two pipes cross; **portals** — rows and columns whose ends are joined, out over one edge
  and in over the other (the stroke ends there, the pipe is drawn on from the other side); boards of unusual
  **shapes**; and the last one, without end, mixes the rules. In a chapter the levels go in waves: harder, then an easy
  one to rest on. The first levels of a new rule say it in one line over the board.
- No timers, lives or stars for a tidy solution (the owner's decision).
- **The puzzle of the day**: on easy 7×9, each day another rule; on medium and hard a board made beforehand (60, then
  they start again); the same for everybody on that calendar day (the device's date); solved days are
  marked on the home screen.
- A board half drawn is kept on the device (one for every chapter, for every medium and hard level, and one for the day) and comes back after a reload.
- Settings: volume, vibration (Android), signs on the valves (shapes in addition to colours, for when colours are
  hard to tell apart).
- The look: a plain dark sheet, dots for empty cells, one-colour pipes; the valves are round heads that sleep until their
  pair is joined. A pipe being laid is a hollow tube; joined, water runs through it from one head to the other and wakes
  it; the last one sends a wave through the whole board. The sheet stays quiet on purpose: what lives is the water. It
  comes to rest 14 s after the last touch, to spare the battery.

## Levels

The levels of easy are made on the device, from the chapter and the level's number (or the date): nothing is downloaded and there is
no end. A board is a graph (`public/topo.js`): walls take links out, open edges add them, a bridge is two places in one
cell — the rules, the generator and the solver know nothing else. How a level is made (`public/gen.js`): the board gets
the features of its rule, is covered with pipes by random moves, the layout is polished until no pipe runs alongside
itself, and the solver keeps it only if the valves alone have exactly one solution. A hard level is the hardest of three
for the solver. A seeded generator and step counts, never time: one number makes the same level on every device. The
pipes of the layout are the solution, which the hint shows.

Any change of the generator changes every level: bump `GEN_VERSION` (a saved board of another version starts afresh)
and rewrite the fingerprints in `test/gen.test.js`. `node tools/levels.mjs` prints, chapter by chapter, how long a level
takes to make, its colours and how hard the solver works: half are made within 30 ms, the slowest in half a second
(paseo-vm).

In the page levels are made in a worker (`public/gen-worker.js`), the next one while the current one is played.

### Medium and hard

Boards made at random are mostly dull: most pipes go the shortest way, and many boards solve themselves by forced moves.
So these are made beforehand on a computer and kept in the game (`public/packs.js`, read by `public/pack.js`):

- `tools/logic.mjs` grades a board with a solver that thinks like a person: forced moves first, then "what if this
  link is there" followed to a dead end. It tells how much thinking the board takes, how much is given away at the
  start and how many pipes are plain to see (go the shortest way).
- `tools/craft.mjs` takes a board drawn by hand (`tools/frames.mjs`), puts bridges, portals and walls on it and changes
  the pipes little by little, thousands of times, towards the goal of its mode: exactly one solution, few plain pipes, as
  much thinking as asked for. About half a minute a level.
- `tools/pack.mjs` orders the boards in waves and writes `public/packs.js`. New boards: bump `PACK_VERSION`.

`test/gen.test.js` holds every board to that promise.

## Layout

- `public/topo.js` — the shape of a board as a graph: walls, holes, bridges, edges that lead round.
- `public/core.js` — the rules of a board: drawing, cutting, undo, hint, the win. No DOM, runs in the tests.
- `public/pack.js`, `public/packs.js` — the levels of medium and hard.
- `public/gen.js` — the generator, the solver, the chapters and the day. No DOM.
- `public/view.js` — drawing on the canvas: colours, signs, the water, the heads waking up, the win.
- `public/client.js` — screens, the finger, saving; `public/sounds.js` — the sounds, all
  made of the kit's notes: no recordings, no noise.
- `public/lang/*.js` — the game's words in 13 languages; `public/kit/` — the shell from
  [game-kit](https://github.com/zxibizz/game-kit) (screen, sound, updates, languages, settings). **Not edited here.**
- `server/` — Node 22 without dependencies: static files and `/healthz`.

## Checks

```sh
node --test test/*.test.js        # rules, levels (one solution, the solver against plain search), the kit's checks
pwpy e2e/play.py                  # played in Chromium with a mouse: solve, next, reload, undo, hint, the day, layouts
pwpy ../game-kit/e2e/shell.py .   # offline, the update button, the installed iPhone window, 13 languages
pwpy tools/icons.py               # draws public/icons/ with the game's own drawing
```

`?perf` in the address shows the frame strip (kit/perf.js), with the time each level took to make.

## Release

```sh
node tools/release.mjs X.Y.Z   # version.js, sw.js, package.json, the offline file list
git commit -am "release: X.Y.Z" && git tag vX.Y.Z && git push origin main vX.Y.Z
```

The tag builds `ghcr.io/zxibizz/pipes-game:X.Y.Z` (GitHub Actions, after the tests); Flux rolls it out in the lab.
Code, comments and docs are in English (a test fails on Cyrillic outside the Russian words).

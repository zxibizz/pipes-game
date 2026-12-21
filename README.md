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
- **The path**: levels one after another, 5×5 with 4–5 colours at the start up to 9×12 with 11–13 colours from level
  151 on (`LADDER` in `public/gen.js`). The game goes on from the first level not solved yet.
- **The puzzle of the day**: 7×9, the same for everybody on that calendar day (the device's date); solved days are
  marked on the home screen.
- A board half drawn is kept on the device (the path's and the day's apart) and comes back after a reload.
- Settings: volume, vibration (Android), signs on the valves (shapes in addition to colours, for when colours are
  hard to tell apart).
- The look: a plain dark sheet, dots for empty cells, one-colour pipes; the valves are round heads that sleep until their
  pair is joined. Kept quiet on purpose.

## Levels

Levels are made on the device, from the level's number (or the date): nothing is downloaded and there is no end. How
(`public/gen.js`): the board is covered with pipes by random moves, the layout is polished until no pipe runs alongside
itself, and the solver keeps it only if the valves alone have exactly one solution. A seeded generator and step
counts, never time: one number makes the same level on every device. The pipes of the layout are the solution, which
the hint shows.

Any change of the generator changes every level: bump `GEN_VERSION` (a saved board of another version starts afresh)
and rewrite the fingerprints in `test/gen.test.js`. `node tools/levels.mjs` prints, step by step, how long a level
takes to make, its colours and how hard the solver works:

| Levels | Board | Colours | Time to make (claude-vm, p50 / max) |
|---|---|---|---|
| 1–10 | 5×5 | 5 | 4 / 12 ms |
| 11–30 | 6×6 | 5–6 | 6 / 13 ms |
| 31–60 | 6×8 | 7–8 | 9 / 22 ms |
| 61–100 | 7×9 | 8–9 | 15 / 115 ms |
| 101–150 | 8×10 | 9–11 | 32 / 209 ms |
| 151– | 9×12 | 12–13 | 90 / 378 ms |
| day | 7×9 | 8–9 | 15 / 99 ms |

In the page levels are made in a worker (`public/gen-worker.js`), the next one while the current one is played.

## Layout

- `public/core.js` — the rules of a board: drawing, cutting, undo, hint, the win. No DOM, runs in the tests.
- `public/gen.js` — the generator, the solver, the path and the day. No DOM.
- `public/view.js` — drawing on the canvas: colours, signs, the heads waking up, the win.
- `public/client.js` — screens, the finger, saving; `public/sounds.js` — sounds made of the kit's notes.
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

"""The game in Chromium, played with a finger (a mouse, really): pwpy e2e/play.py [game-kit checkout]

- level 1 is solved by dragging along its solution, cell by cell and with fast jumps; the win card shows, and
  "next" opens level 2; the path remembers level 2 after a reload;
- a half-drawn board survives a reload; undo, start over and a hint work from the buttons;
- the puzzle of the day is solved by hints and marked on the home screen;
- the board fits and keeps a finger-sized cell on phones upright and on their side and on a tablet.
The shell itself (offline, update, iPhone window, languages) is checked by game-kit's e2e/shell.py.
Screenshots: ~/tmp/e2e/pipes/.
- the volume slider rules the recorded sounds too (measured at the output);
- a chapter's level with bridges and one with edges that lead round are solved with the finger; the chapters on the home
  screen; the progress of 0.2 is taken over.
"""
import os
import pathlib
import sys

# parts to run (all by default): PARTS=game,chapters,modes,screens,sound — so that they can go side by side
PARTS = os.environ.get('PARTS', 'game,chapters,modes,screens,sound').split(',')
KIT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parents[2] / 'game-kit')
sys.path.insert(0, str(KIT / 'e2e'))
from common import Check, serve, shots, watch_errors  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

GAME = pathlib.Path(__file__).resolve().parents[1]
OUT = shots(GAME)


def centre(page, cell):
    return page.evaluate('(i) => { const v = __pipes.view, [x, y] = v.center(i); return [x / v.dpr, y / v.dpr]; }', cell)


def drag(page, cells, jump=1):
    x, y = centre(page, cells[0])
    page.mouse.move(x, y)
    page.mouse.down()
    for i in range(jump, len(cells), jump):
        page.mouse.move(*centre(page, cells[i]), steps=1)
    page.mouse.move(*centre(page, cells[-1]), steps=1)
    page.mouse.up()


def finger(page, path):
    """A pipe laid with the finger over any board: out over an open edge, up, and on from the other side."""
    legs = page.evaluate("""(p) => { const v = __pipes.view, T = v.topo, legs = [[]];
      p.forEach((x, i) => {
        if (i) { const w = T.way(p[i - 1], x); if (w.over) { const sd = v.turned ? (w.d + 3) & 3 : w.d, [a, b] = v.center(p[i - 1]), o = v.s * 0.95;
          legs.at(-1).push([(a + [o, 0, -o, 0][sd]) / v.dpr, (b + [0, o, 0, -o][sd]) / v.dpr]); legs.push([]); } }
        const [a, b] = v.center(x); legs.at(-1).push([a / v.dpr, b / v.dpr]);
      }); return legs; }""", path)
    for leg in legs:
        if len(leg) == 1:   # joined right over the edge
            continue
        page.mouse.move(*leg[0])
        page.mouse.down()
        for q in leg[1:]:
            page.mouse.move(*q)
        page.mouse.up()


def easy(page):
    page.click('#modes [data-mode=easy]')


def main():
    c = Check('pipes: play')
    with sync_playwright() as p, serve(GAME) as base:
        b = p.chromium.launch()
        if 'game' in PARTS:
            ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
            page = ctx.new_page()
            errors = watch_errors(page)
            page.goto(base + '/')
            page.wait_for_selector('#home:not([hidden])')
            easy(page)
            page.click('#btnPlay')
            page.wait_for_function('__pipes.mode === "play"')
            sol = page.evaluate('__pipes.game.level.solution')
            for k, path in enumerate(sol):
                drag(page, path, jump=1 if k % 2 == 0 else 3)   # every other pipe with a fast finger that skips cells
            page.wait_for_timeout(200)
            c.ok(page.evaluate('__pipes.game.board.solved()'), f'level 1: solved by dragging its {len(sol)} pipes')
            page.screenshot(path=str(OUT / 'win-anim.png'))
            page.wait_for_selector('#win:not([hidden])', timeout=8000)
            page.screenshot(path=str(OUT / 'win.png'))
            page.click('#btnNext')
            page.wait_for_function('__pipes.mode === "play" && __pipes.game.n === 2')
            c.ok(True, 'level 1: "next" opens level 2')

            # a half-drawn board survives a reload
            sol = page.evaluate('__pipes.game.level.solution')
            drag(page, sol[0])
            drag(page, sol[1][: len(sol[1]) // 2 + 1])
            before = page.evaluate('JSON.stringify(__pipes.game.board.paths)')
            page.reload()
            page.wait_for_selector('#home:not([hidden])')
            c.ok(page.inner_text('#homeLevel').strip().endswith('2'), f'the path remembers level 2 ({page.inner_text("#homeLevel")})')
            page.click('#btnPlay')
            page.wait_for_function('__pipes.mode === "play"')
            c.ok(page.evaluate('JSON.stringify(__pipes.game.board.paths)') == before, 'a half-drawn board comes back after a reload')
            page.click('#btnUndo')
            c.ok(page.evaluate('__pipes.game.board.filled()') == len(sol[0]), 'undo takes a stroke back')
            page.click('#btnClear')
            c.ok(page.evaluate('__pipes.game.board.filled()') == 0, 'start over empties the board')
            page.click('#btnUndo')
            c.ok(page.evaluate('__pipes.game.board.filled()') == len(sol[0]), 'and undo brings it back')
            page.click('#btnHint')
            page.wait_for_timeout(300)
            c.ok(page.evaluate('__pipes.game.board.connected()') == 2, 'a hint lays a pipe')
            page.screenshot(path=str(OUT / 'hint.png'))
            page.click('#btnHome')
            page.wait_for_selector('#home:not([hidden])')

            # the puzzle of the day, solved by hints
            page.click('#btnDaily')
            page.wait_for_function('__pipes.mode === "play" && __pipes.game.kind === "day"')
            k = page.evaluate('__pipes.game.board.k')
            for _ in range(k):
                page.click('#btnHint')
                if page.evaluate('__pipes.mode') == 'won':
                    break
            page.wait_for_selector('#win:not([hidden])', timeout=8000)
            page.click('#btnWinHome')
            page.wait_for_selector('#home:not([hidden])')
            c.ok(page.is_visible('#dailyOk'), 'the puzzle of the day is marked solved on the home screen')
            page.screenshot(path=str(OUT / 'home-daily-done.png'))
            c.ok(not errors, 'no errors' + (f': {errors[:3]}' if errors else ''))
            ctx.close()

            # found by review: a turn of the phone under the win card, leaving while a level is made, home after a game on a small phone
            ctx = b.new_context(viewport={'width': 390, 'height': 844})
            page = ctx.new_page()
            errors = watch_errors(page)
            page.goto(base + '/')
            page.wait_for_selector('#home:not([hidden])')
            page.evaluate('__pipes.start("path", 0, 1)')
            page.wait_for_function('__pipes.mode === "play"')
            page.evaluate('__pipes.solveAllBut(1)')
            page.wait_for_function('!__pipes.view.filling(__pipes.game.board)')
            page.evaluate('() => { window.__n = 0; __pipes.view.onArrive = () => { window.__n++; }; }')
            for size in ((400, 700), (844, 390), (390, 844)):
                page.set_viewport_size({'width': size[0], 'height': size[1]})
                page.wait_for_timeout(500)
            c.ok(page.evaluate('window.__n') == 0, 'a turn of the phone does not fill the pipes again')
            last = page.evaluate('__pipes.game.level.solution.at(-1)')
            drag(page, last)
            page.wait_for_selector('#win:not([hidden])', timeout=8000)
            page.set_viewport_size({'width': 844, 'height': 390})
            page.wait_for_timeout(800)
            c.ok(page.evaluate('__pipes.view.s') > 20 and not errors, f'a turn under the win card keeps the board (cell {page.evaluate("__pipes.view.s")})' + (f': {errors[:2]}' if errors else ''))
            page.evaluate('__pipes.start("path", 5, 60); __pipes.goHome()')
            page.wait_for_timeout(1500)
            c.ok(page.evaluate('__pipes.mode') == 'home' and page.is_visible('#home'), 'leaving while a level is made stays home')
            page.set_viewport_size({'width': 568, 'height': 320})
            page.evaluate('__pipes.start("path", 0, 1)')
            page.wait_for_function('__pipes.mode === "play"')
            page.click('#btnHome')
            page.wait_for_timeout(500)
            c.ok(page.evaluate('(!__pipes.view.level || __pipes.view.level.id.endsWith("-1")) && !__pipes.game && __pipes.view.layer && __pipes.view.layer.width > 0'), 'home on a small phone on its side shows no board of the last game, only the chapter\'s')
            page.screenshot(path=str(OUT / 'home-568x320-after.png'))
            ctx.close()

        if 'sound' in PARTS:
            # 0.3.0 played its recordings past the volume slider: measure what comes out
            loud = {}
            for vol in (0.6, 0.3):
                ctx = b.new_context(viewport={'width': 390, 'height': 844})
                page = ctx.new_page()
                page.goto(base + '/')
                page.wait_for_selector('#home:not([hidden])')
                easy(page)
                page.click('#btnPlay')
                page.wait_for_function('__pipes.mode === "play"')
                page.evaluate("""(v) => { const i = document.querySelector('input[data-key="vol"]'); i.value = String(v * 100);
                  i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); }""", vol)   # the player's own slider
                loud[vol] = page.evaluate("""async () => {
                  const { sfx } = await import('./sounds.js'), { audioTap } = await import('./kit/audio.js');
                  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
                  sfx.arrive(); await wait(1500);   // the first sound loads the recordings
                  const { actx, fxOut } = audioTap(), an = actx.createAnalyser(), a = new Float32Array(2048), res = {};
                  an.fftSize = 2048; fxOut.connect(an);
                  for (const [k, f] of [['join', () => sfx.join(9)], ['arrive', () => sfx.arrive()], ['win', () => sfx.win()], ['tap', () => sfx.preview()]]) {
                    let top = 0; f();
                    for (let i = 0; i < 90; i++) { await wait(15); an.getFloatTimeDomainData(a); top = Math.max(top, Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length)); }
                    res[k] = top; await wait(500);
                  }
                  return res; }""")
                ctx.close()
            print('  loudness', {v: {k: round(x, 4) for k, x in r.items()} for v, r in loud.items()})
            for k in ('join', 'arrive', 'win'):
                hi, lo = loud[0.6][k], loud[0.3][k]
                c.ok(0 < lo < hi * 0.45, f'sound "{k}": half the slider is much quieter ({hi:.4f} -> {lo:.4f})')
            c.ok(loud[0.6]['arrive'] < loud[0.6]['tap'] * 1.2, 'the water is no louder than a note')

        if 'chapters' in PARTS:
            # every chapter with the finger; the turned board too
            for (w, h), levels in {(390, 844): [(1, 3), (2, 3), (3, 3), (4, 3), (5, 2)], (844, 390): [(2, 4), (3, 4)]}.items():
                ctx = b.new_context(viewport={'width': w, 'height': h})
                page = ctx.new_page()
                errors = watch_errors(page)
                page.goto(base + '/')
                page.wait_for_selector('#home:not([hidden])')
                for ch, n in levels:
                    page.evaluate(f'__pipes.start("path", {ch}, {n})')
                    page.wait_for_function(f'__pipes.mode === "play" && __pipes.game.ch === {ch}')
                    for path in page.evaluate('__pipes.game.level.solution'):
                        finger(page, path)
                    ok = page.evaluate('__pipes.game.board.solved() && __pipes.mode === "won"')
                    c.ok(ok and not errors, f'{w}x{h}: chapter {ch} level {n} solved with the finger' + (f': {errors[:2]}' if errors else ''))
                    page.wait_for_selector('#win:not([hidden])', timeout=8000)
                page.click('#btnNext')
                page.wait_for_function('__pipes.mode === "play"')
                ctx.close()

            # the chapters on the home screen, and the progress of 0.2 taken over
            ctx = b.new_context(viewport={'width': 360, 'height': 640})
            page = ctx.new_page()
            page.goto(base + '/')
            page.wait_for_selector('#home:not([hidden])')
            page.evaluate("""() => { const k = 'pipes.progress'; const s = JSON.parse(localStorage.getItem(k) || 'null'); window.__fmt = s; }""")
            page.evaluate("""async () => { const { save } = await import('./kit/store.js'); save('pipes.progress', { level: 38, days: { '2026-12-01': { moves: 1, hints: 0 } } }); }""")
            page.reload()
            page.wait_for_selector('#home:not([hidden])')
            got = page.evaluate('[__pipes.progress.done[0], __pipes.progress.solved, __pipes.progress.ch, Object.keys(__pipes.progress.days).length]')
            c.ok(got == [15, 37, 1, 1], f'the progress of 0.2 is taken over {got}')
            easy(page)
            page.locator('#chapters button').nth(3).click()
            page.wait_for_timeout(900)
            page.screenshot(path=str(OUT / 'home-chapters-360.png'))
            inside = page.evaluate("[...document.querySelectorAll('#chapters button, #modes button, #btnDaily, #btnPlay')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })")
            c.ok(inside, 'the home screen fits 360x640')
            page.click('#btnPlay')
            page.wait_for_function('__pipes.mode === "play" && __pipes.game.ch === 3')
            c.ok(True, 'a chapter chosen on the home screen opens')
            ctx.close()

        if 'modes' in PARTS:
            # medium is where a new player starts; medium and hard: every rule from the first levels, any level by the arrows
            ctx = b.new_context(viewport={'width': 390, 'height': 780}, device_scale_factor=2)
            page = ctx.new_page()
            errors = watch_errors(page)
            page.goto(base + '/')
            page.wait_for_selector('#home:not([hidden])')
            c.ok(page.get_attribute('#modes [data-mode=medium]', 'aria-pressed') == 'true' and page.is_visible('#levels') and not page.is_visible('#chapters'), 'a new player starts on medium')
            page.wait_for_timeout(1200)
            c.ok(page.evaluate('__pipes.view.level.id') == 'Lmedium-1', 'the home screen shows the level itself')
            page.screenshot(path=str(OUT / 'home-medium.png'))
            for m, ch in (('medium', 6), ('hard', 7)):
                page.click(f'#modes [data-mode={m}]')
                page.click('#btnFwd')
                page.click('#btnPlay')
                page.wait_for_function(f'__pipes.mode === "play" && __pipes.game.id === "L{m}-2"')
                sol = page.evaluate('__pipes.game.level.solution')
                finger(page, sol[0])
                page.click('#btnHome')
                page.wait_for_timeout(900)
                page.screenshot(path=str(OUT / f'home-{m}-drawn.png'))
                page.click('#btnFwd')     # away to another level and back: the drawn pipe is still there
                page.click('#btnPrev')
                page.click('#btnPlay')
                page.wait_for_function(f'__pipes.mode === "play" && __pipes.game.id === "L{m}-2"')
                c.ok(page.evaluate('__pipes.game.board.connected()') == 1, f'{m}: every level keeps its own drawing')
                for path in sol[1:]:
                    finger(page, path)
                c.ok(page.evaluate('__pipes.game.board.solved()'), f'{m} 2: solved with the finger')
                page.wait_for_selector('#win:not([hidden])', timeout=8000)
                page.click('#btnNext')
                page.wait_for_function(f'__pipes.mode === "play" && __pipes.game.id === "L{m}-3"')
                page.screenshot(path=str(OUT / f'play-{m}.png'))
                page.click('#btnHome')
                c.ok(page.evaluate(f'JSON.stringify(__pipes.progress.ok.{m})') == '[2]' and page.inner_text('#levelsN').startswith('1 /'), f'{m}: the level is counted ({page.inner_text("#levelsN")})')
            page.reload()
            page.wait_for_selector('#home:not([hidden])')
            c.ok(page.evaluate('__pipes.progress.mode') == 'hard' and page.inner_text('#homeLevel').strip().endswith('3'), 'the mode and the level are remembered')
            page.click('#btnDaily')
            page.wait_for_function('__pipes.mode === "play" && __pipes.game.id[0] === "P"')
            page.evaluate('__pipes.solveAllBut(1)')
            finger(page, page.evaluate('__pipes.game.level.solution.at(-1)'))
            page.wait_for_selector('#win:not([hidden])', timeout=8000)
            page.click('#btnWinHome')
            c.ok(page.is_visible('#dailyOk'), 'the puzzle of the day of the harder modes is marked solved')
            easy(page)
            c.ok(not page.is_visible('#dailyOk') and page.is_visible('#chapters'), 'and easy has its own')
            # half drawn on easy, it is still there after the other puzzle of the same day was opened
            page.click('#btnDaily')
            page.wait_for_function('__pipes.mode === "play" && __pipes.game.id[0] === "D"')
            finger(page, page.evaluate('__pipes.game.level.solution[0]'))
            drawn = page.evaluate('JSON.stringify(__pipes.game.board.paths)')
            page.click('#btnHome')
            page.click('#modes [data-mode=medium]')
            page.evaluate('localStorage.removeItem("pipes.day.pack")')   # solved above: once more from the start
            page.click('#btnDaily')
            page.wait_for_function('__pipes.mode === "play" && __pipes.game.id[0] === "P"')
            page.click('#btnHome')
            easy(page)
            page.click('#btnDaily')
            page.wait_for_function('__pipes.mode === "play" && __pipes.game.id[0] === "D"')
            c.ok(page.evaluate('__pipes.game.board.connected()') == 1 and page.evaluate('JSON.stringify(__pipes.game.board.paths)') == drawn, 'the two puzzles of the day keep their own drawings')
            c.ok(not errors, 'no errors' + (f': {errors[:3]}' if errors else ''))
            ctx.close()

        if 'screens' in PARTS:
            # the board on screens of every shape: on the screen, clear of the bars, cells of at least 34 px
            for w, h, n in [(375, 667, 6), (390, 844, 6), (844, 390, 6), (568, 320, 6), (820, 1180, 6), (1180, 820, 6), (375, 667, 1), (390, 844, 'hard'), (844, 390, 'hard'), (360, 640, 'hard')]:
                ctx = b.new_context(viewport={'width': w, 'height': h})
                page = ctx.new_page()
                page.goto(base + '/')
                page.wait_for_selector('#home:not([hidden])')
                page.evaluate(f'__pipes.start("path", {5 if n == 6 else 0}, {n})' if n != 'hard' else '(async () => { const { PACKS } = await import("./packs.js"); const area = PACKS.hard.map((s) => { const [w, h] = s.split("|")[0].split(","); return w * h; }); __pipes.start("path", 7, area.indexOf(Math.max(...area)) + 1); })()')
                page.wait_for_function('__pipes.mode === "play"')
                page.evaluate('__pipes.solveAllBut(2)')
                page.wait_for_timeout(1300)
                r = page.evaluate('''() => { const v = __pipes.view, d = v.dpr, box = { l: v.x0 / d, t: v.y0 / d, r: (v.x0 + v.s * v.cols) / d, b: (v.y0 + v.s * v.rows) / d };
                  const bars = [...document.querySelectorAll('#hud > button, #title, #stats span, #tools button')].map((e) => e.getBoundingClientRect());
                  const hit = (a) => !(a.right <= box.l + 1 || a.left >= box.r - 1 || a.bottom <= box.t + 1 || a.top >= box.b - 1);
                  return { cell: v.s / d, box, turned: v.turned, over: bars.some(hit), w: innerWidth, h: innerHeight }; }''')
                fits = r['box']['l'] >= 0 and r['box']['t'] >= 0 and r['box']['r'] <= w and r['box']['b'] <= h
                least = 32 if h <= 320 else 34   # the smallest phone on its side, the biggest board: a little under a finger
                c.ok(fits and not r['over'] and r['cell'] >= least,
                     f'{w}x{h} level {n}: the board fits clear of the bars, cell {r["cell"]:.0f} px{" (turned)" if r["turned"] else ""}')
                page.screenshot(path=str(OUT / f'board-{w}x{h}-{n}.png'))
                ctx.close()
        b.close()
    print(f'screenshots: {OUT}')
    c.done()


if __name__ == '__main__':
    main()

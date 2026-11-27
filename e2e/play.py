"""The game in Chromium, played with a finger (a mouse, really): pwpy e2e/play.py [game-kit checkout]

- level 1 is solved by dragging along its solution, cell by cell and with fast jumps; the win card shows, and
  "next" opens level 2; the path remembers level 2 after a reload;
- a half-drawn board survives a reload; undo, start over and a hint work from the buttons;
- the puzzle of the day is solved by hints and marked on the home screen;
- the board fits and keeps a finger-sized cell on phones upright and on their side and on a tablet.
The shell itself (offline, update, iPhone window, languages) is checked by game-kit's e2e/shell.py.
Screenshots: ~/tmp/e2e/pipes/.
"""
import os
import pathlib
import sys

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


def main():
    c = Check('pipes: play')
    with sync_playwright() as p, serve(GAME) as base:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        page = ctx.new_page()
        errors = watch_errors(page)
        page.goto(base + '/')
        page.wait_for_selector('#home:not([hidden])')
        page.click('#btnPlay')
        page.wait_for_function('__pipes.mode === "play"')
        sol = page.evaluate('__pipes.game.level.solution')
        for k, path in enumerate(sol):
            drag(page, path, jump=1 if k % 2 == 0 else 3)   # every other pipe with a fast finger that skips cells
        page.wait_for_timeout(200)
        c.ok(page.evaluate('__pipes.game.board.solved()'), f'level 1: solved by dragging its {len(sol)} pipes')
        page.screenshot(path=str(OUT / 'win-anim.png'))
        page.wait_for_selector('#win:not([hidden])', timeout=3000)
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
        page.wait_for_selector('#win:not([hidden])', timeout=3000)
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
        page.evaluate('__pipes.start("path", 1)')
        page.wait_for_function('__pipes.mode === "play"')
        page.evaluate('__pipes.solveAllBut(1)')
        last = page.evaluate('__pipes.game.level.solution.at(-1)')
        drag(page, last)
        page.wait_for_selector('#win:not([hidden])', timeout=3000)
        page.set_viewport_size({'width': 844, 'height': 390})
        page.wait_for_timeout(800)
        c.ok(page.evaluate('__pipes.view.s') > 20 and not errors, f'a turn under the win card keeps the board (cell {page.evaluate("__pipes.view.s")})' + (f': {errors[:2]}' if errors else ''))
        page.evaluate('__pipes.start("path", 400); __pipes.goHome()')
        page.wait_for_timeout(1500)
        c.ok(page.evaluate('__pipes.mode') == 'home' and page.is_visible('#home'), 'leaving while a level is made stays home')
        page.set_viewport_size({'width': 568, 'height': 320})
        page.evaluate('__pipes.start("path", 1)')
        page.wait_for_function('__pipes.mode === "play"')
        page.click('#btnHome')
        page.wait_for_timeout(500)
        c.ok(page.evaluate('__pipes.view.level === null && __pipes.view.layer && __pipes.view.layer.width > 0'), 'home on a small phone on its side shows no board of the last game')
        page.screenshot(path=str(OUT / 'home-568x320-after.png'))
        ctx.close()

        # the board on screens of every shape: on the screen, clear of the bars, cells of at least 34 px
        for w, h, n in [(375, 667, 160), (390, 844, 160), (844, 390, 160), (568, 320, 160), (820, 1180, 160), (1180, 820, 160), (375, 667, 1)]:
            ctx = b.new_context(viewport={'width': w, 'height': h})
            page = ctx.new_page()
            page.goto(base + '/')
            page.wait_for_selector('#home:not([hidden])')
            page.evaluate(f'__pipes.start("path", {n})')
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

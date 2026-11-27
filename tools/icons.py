"""Draws the game's icons with the game's own drawing (view.js, the "night" look): pwpy tools/icons.py [game-kit checkout]

A 4×4 board with three joined pipes on the page colour, full bleed (the icons are maskable: the board keeps inside
the middle 80 %, which every launcher shape keeps). Writes public/icons/*.png.
"""
import base64
import pathlib
import sys

KIT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parents[2] / 'game-kit')
sys.path.insert(0, str(KIT / 'e2e'))
from common import serve  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

GAME = pathlib.Path(__file__).resolve().parents[1]
JS = '''async ([size, inner]) => {
  const { createView } = await import('./view.js');
  const { Board } = await import('./core.js');
  const level = { w: 4, h: 4, ends: [[0, 11], [4, 15], [5, 9]],
    solution: [[0, 1, 2, 3, 7, 11], [4, 8, 12, 13, 14, 15], [5, 6, 10, 9]] };
  const b = new Board(level);
  level.solution.forEach((p, i) => { b.paths[i] = p.slice(); });
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const v = createView(); v.setLook('night');
  const pad = (size * (1 - inner)) / 2;
  v.layout(level, { x: pad, y: pad, w: size - pad * 2, h: size - pad * 2 }, size, size, 1);
  v.draw(cv.getContext('2d'), b, 0);
  return cv.toDataURL('image/png');
}'''

with sync_playwright() as p, serve(GAME) as base:
    page = p.chromium.launch().new_page()
    page.goto(base + '/manifest.webmanifest')   # a page of the origin at its root, for the modules
    for name, size, inner in [('icon-512.png', 512, 0.66), ('icon-192.png', 192, 0.66), ('apple-touch-icon.png', 180, 0.74), ('favicon-64.png', 64, 0.92)]:
        url = page.evaluate(JS, [size, inner])
        (GAME / 'public/icons' / name).write_bytes(base64.b64decode(url.split(',', 1)[1]))
        print(name)

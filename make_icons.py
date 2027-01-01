"""Draw the app icons from the brand mark in page.html, for the web manifest and the iPad home screen.

Run after changing that mark, with Playwright's Chromium installed: python3 make_icons.py
"""
import re
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent
brand = re.search(r'<div class="brand">\s*(<svg.*?</svg>)', (root / 'page.html').read_text(encoding='utf-8'), re.S)[1]
# The mark sits in the middle, so that a home screen may round or mask the edges. The background is opaque:
# a home screen fills transparency with black.
page_html = ('<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%}'
             'body{display:grid;place-items:center;background:#f4f5f2}svg{width:58%;height:58%}</style>' + brand)
with sync_playwright() as pw:
    with pw.chromium.launch() as browser:
        page = browser.new_page()
        for size in (180, 192, 512):
            page.set_viewport_size({'width': size, 'height': size})
            page.set_content(page_html)
            page.screenshot(path=str(root / f'icon-{size}.png'))
print('Wrote icon-180.png, icon-192.png and icon-512.png')

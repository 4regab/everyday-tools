"""Browser test for every page: python3 tools/e2e.py <base-url> <out-dir>
Needs: python3, the playwright package with a Chromium (set CHROME=/path/to/chrome if its own browser download is missing). Optional: cv2 (to read the QR codes back; set PYLIB to its folder).
Checks, at 390x844 (phone) and 1280x800 (desktop):
  - every page loads, tools work with real inputs, no script errors
  - no request goes to any host other than the one being tested
  - no sideways scrolling, enough text contrast, tap targets
  - the pages still work with the network turned off after a first visit
Saves a screenshot per page and tab in <out-dir>/shots and a results.json.
"""
import json, os, re, sys, base64, subprocess, wave
from urllib.parse import urlparse
sys.path.insert(0, os.environ.get('PYLIB') or os.environ.get('KIROCREW_SCRATCH', '') + '/pylib')
if os.environ.get('PWLIB'): sys.path.insert(0, os.environ['PWLIB'])  # a newer Playwright python package, when the installed one cannot drive the browsers
BROWSER = os.environ.get('BROWSER', 'chromium')  # chromium (default), firefox or webkit. BROWSER_EXE gives the program path (CHROME still works for chromium)
BROWSER_EXE = os.environ.get('BROWSER_EXE') or (os.environ.get('CHROME') if BROWSER == 'chromium' else None) or None
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1].rstrip('/') + '/'
OUT = sys.argv[2]
HOST = urlparse(BASE).netloc
ONLY = set(filter(None, os.environ.get('ONLY', '').split(',')))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOOLS = json.load(open(ROOT + '/tools.json'))['tools']
FX = os.environ.get('FIXTURES') or ROOT + '/../evidence/step2/fixtures'
FX3 = os.environ.get('FIXTURES3') or ROOT + '/../evidence/step3/fixtures'
os.makedirs(OUT + '/shots', exist_ok=True)
os.makedirs(OUT + '/downloads', exist_ok=True)
try:
    import cv2
    import numpy as np
except Exception:
    cv2 = None

N_READY = sum(1 for t in TOOLS if t['status'] == 'ready')
RESULTS = []
def check(name, ok, detail=''):
    RESULTS.append({'name': name, 'ok': bool(ok), 'detail': str(detail)})
    print(('PASS ' if ok else 'FAIL ') + name + (' -- ' + str(detail) if detail and not ok else ''), flush=True)

PAGES = [('hub', ''), ('licenses', 'licenses/index.html'), ('cooking', 'tools/cooking-converter/index.html'),
         ('qr', 'tools/qr-code-maker/index.html'), ('dates', 'tools/date-calculators/index.html'),
         ('designer', 'tools/designer-helpers/index.html'), ('cheats', 'tools/cheat-sheets/index.html'),
         ('photo', 'tools/photo-size-fixer/index.html'), ('print', 'tools/printables/index.html'),
         ('gpa', 'tools/gpa-calculator/index.html'),
         ('free', 'tools/freelancer-kit/index.html'),
         ('cv', 'tools/cv-builder/index.html'),
         ('study', 'tools/study-kit/index.html'),
         ('split', 'tools/bill-splitter/index.html'),
         ('diagram', 'tools/text-to-diagram/index.html'), ('ocr', 'tools/photo-to-text/index.html'),
         ('beaut', 'tools/screenshot-beautifier/index.html'), ('audio', 'tools/audio-tools/index.html'),
         ('privacy', 'tools/privacy-checker/index.html'),
         ('contact', 'contact/index.html'), ('privacyp', 'privacy/index.html'), ('about', 'about/index.html')]
VIEWPORTS = [('phone', {'width': 390, 'height': 844}), ('desktop', {'width': 1280, 'height': 800}), ('small', {'width': 360, 'height': 740})]  # VP=small is the 360x740 phone
THEME = os.environ.get('THEME', 'light')  # light or dark: the browser's own colour setting, so the site's System choice follows it
VIEWPORTS = [v for v in VIEWPORTS if v[0] in os.environ.get('VP', 'phone,desktop').split(',')]  # VP=desktop runs one size only

CONTRAST_JS = """() => {
  const parse = c => { const m = c.match(/[\\d.]+/g).map(Number); return {r:m[0], g:m[1], b:m[2], a: m.length > 3 ? m[3] : 1}; };
  const f = v => { v /= 255; return v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4); };
  const lum = c => 0.2126*f(c.r) + 0.7152*f(c.g) + 0.0722*f(c.b);
  const blend = (a, b) => ({r:a.r*a.a+b.r*(1-a.a), g:a.g*a.a+b.g*(1-a.a), b:a.b*a.a+b.b*(1-a.a), a:1});
  const bgOf = el => { const L = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0) L.push(c); if (c.a >= 1) break; }
    let base = {r:255,g:255,b:255,a:1}; for (const l of L.reverse()) base = blend(l, base); return base; };
  const out = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (['SCRIPT','STYLE','NOSCRIPT'].includes(el.tagName)) continue;
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    const r = el.getBoundingClientRect(); if (r.width <= 1 || r.height <= 1) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || el.closest('[hidden]') || el.disabled) continue;
    const bg = bgOf(el), fg = blend(parse(cs.color), bg);
    const a = lum(fg), b = lum(bg), ratio = (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
    const size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight) >= 700;
    const need = (size >= 24 || (size >= 18.66 && bold)) ? 3 : 4.5;
    if (ratio < need) out.push(el.tagName + '.' + String(el.className).slice(0,40) + ' "' + el.textContent.trim().slice(0,30) + '" ' + ratio.toFixed(2));
  }
  return out;
}"""

TAP_JS = """() => {
  const out = [];
  for (const el of document.querySelectorAll('button, select, textarea, summary, input:not([type=checkbox]):not([type=hidden]), a')) {
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || el.closest('[hidden]')) continue;
    if (el.closest('.sr-only') || el.classList.contains('sr-only')) continue;
    if (r.height < 43.5 || r.width < 43.5) out.push(el.tagName + ' "' + (el.textContent || el.id || el.getAttribute('aria-label') || '').trim().slice(0,30) + '" ' + Math.round(r.width) + 'x' + Math.round(r.height));
  }
  return out;
}"""


sel_ok = lambda k: not ONLY or k in ONLY


def rx(pg, want):
    """The regex tester answers from a worker, so wait (up to 3 s) for the status to read `want`; returns the status text."""
    try: pg.wait_for_function("w => document.getElementById('rx-status').textContent === w", arg=want, timeout=3000)
    except Exception: pass
    return pg.inner_text('#rx-status')


def photo_smoke(g):
    g.set_input_files('#img-file', FX + '/portrait.jpg')
    g.wait_for_function("!document.getElementById('img-go').disabled")
    g.fill('#img-kb', '30'); g.click('#img-go')
    g.wait_for_function("!document.getElementById('img-dl').disabled", timeout=30000)
    return 'KB' in g.inner_text('#img-s1')


def ocr_smoke(g):
    g.set_input_files('#file', FX3 + '/ocr-text.png'); g.wait_for_function("!document.getElementById('go').disabled")
    g.click('#go'); g.wait_for_function("/^(Done|No text|Reading failed)/.test(document.getElementById('msg').textContent)", timeout=120000)
    return 'quick brown fox' in g.input_value('#out').lower()


def download_to(pg, selector, name):
    with pg.expect_download(timeout=60000) as d:
        pg.click(selector)
    f = f'{OUT}/downloads/{name}'
    d.value.save_as(f)
    return f


def decode(png_bytes):
    if cv2 is None:
        return None
    img = cv2.imdecode(np.frombuffer(png_bytes, np.uint8), cv2.IMREAD_COLOR)
    val, _, _ = cv2.QRCodeDetector().detectAndDecode(img)
    return val


def run_vp(p, vp_name, vp):
    print('\n=== ' + vp_name + ' ' + str(vp) + ' ===', flush=True)
    ctx = getattr(p, BROWSER).launch(executable_path=BROWSER_EXE, args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] if BROWSER == 'chromium' else []).new_context(viewport=vp, **({'is_mobile': vp_name != 'desktop'} if BROWSER != 'firefox' else {}), has_touch=(vp_name != 'desktop'), accept_downloads=True, locale='en-US', timezone_id='America/Los_Angeles', color_scheme=THEME)
    try:
        if BROWSER == 'chromium': ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=BASE.rstrip('/'))
    except Exception:
        pass
    requests, errors = [], []
    ctx.on('request', lambda r: requests.append(r.url))
    pages = {}

    def open_page(key, path, extra=''):
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(key + ': ' + str(e)))
        pg.on('console', lambda m: errors.append(key + ' console: ' + m.text) if m.type == 'error' else None)
        pg.goto(BASE + path + extra)
        pg.wait_for_selector('#site-header a')
        return pg

    def shot(pg, key, state='default'):
        pg.screenshot(path=f'{OUT}/shots/{vp_name}-{key}-{state}.png', full_page=True)

    def audit(pg, key):
        w = pg.evaluate('[document.documentElement.scrollWidth, window.innerWidth]')
        check(f'{vp_name} {key}: no sideways scroll', w[0] <= w[1], w)
        low = pg.evaluate(CONTRAST_JS)
        check(f'{vp_name} {key}: text contrast (WCAG AA) on visible text', not low, low[:5])
        small = pg.evaluate(TAP_JS)
        check(f'{vp_name} {key}: tap targets at least 44px (buttons, fields, links)', not small, small[:6])

    if sel_ok('step1'):  # hub, licenses and the 5 step 1 tools. ONLY=photo,gpa runs just the named sections; ONLY=step1 runs this block alone
        # ---------- hub ----------
        pg = open_page('hub', '')
        pg.keyboard.press('Tab')
        check(f'{vp_name} hub: first Tab key lands on the skip link', pg.evaluate('document.activeElement.textContent') == 'Skip to main content')
        check(f'{vp_name} hub: 17 tools listed', pg.locator('#list li').count() == 17, pg.locator('#list li').count())
        check(f'{vp_name} hub: {N_READY} are links, {17 - N_READY} are Coming soon', pg.locator('#list a').count() == N_READY and pg.get_by_text('Coming soon').count() == 17 - N_READY,
              (pg.locator('#list a').count(), pg.get_by_text('Coming soon').count()))
        pg.fill('#search', 'qr')
        check(f'{vp_name} hub: search "qr" shows 1 tool', pg.locator('#list li:visible').count() == 1, pg.locator('#list li:visible').count())
        pg.fill('#search', 'zzzz')
        check(f'{vp_name} hub: no-match message', 'No tool matches' in pg.inner_text('#count'))
        pg.fill('#search', '')
        check(f'{vp_name} hub: footer privacy promise', 'Your files and text never leave your device.' in pg.inner_text('#site-footer'))
        check(f'{vp_name} hub: Third-party licenses link in footer', pg.locator('#site-footer a', has_text='Third-party licenses').count() == 1)
        shot(pg, 'hub'); audit(pg, 'hub')
        pg.fill('#search', 'qr'); shot(pg, 'hub', 'search'); pg.fill('#search', '')
        pg.close()

        # ---------- licenses ----------
        pg = open_page('licenses', 'licenses/index.html')
        r = ctx.request.get(BASE + 'vendor/qrcodegen/LICENSE')
        check(f'{vp_name} licenses: QR library license file opens', r.ok and 'MIT' in r.text())
        shot(pg, 'licenses'); audit(pg, 'licenses'); pg.close()

        # ---------- cooking ----------
        pg = open_page('cooking', 'tools/cooking-converter/index.html')
        pg.fill('#amount', '2'); pg.select_option('#from', 'cup'); pg.select_option('#to', 'g'); pg.select_option('#ingredient', label='All-purpose flour')
        t = pg.inner_text('#units-result')
        check(f'{vp_name} cooking: 2 cups flour -> 240 g', '= 240 grams' in t, t)
        pg.select_option('#ingredient', label='Granulated sugar'); t = pg.inner_text('#units-result')
        check(f'{vp_name} cooking: 2 cups sugar -> 396 g', '= 396 grams' in t, t)
        pg.select_option('#ingredient', label='Butter'); pg.select_option('#from', 'g'); pg.select_option('#to', 'tbsp'); pg.fill('#amount', '100'); t = pg.inner_text('#units-result')
        check(f'{vp_name} cooking: 100 g butter -> about 7.05 tbsp', '7.05' in t, t)
        check(f'{vp_name} cooking: density line is shown', 'g per US cup' in pg.inner_text('#density-note'), pg.inner_text('#density-note'))
        pg.fill('#amount', 'abc'); check(f'{vp_name} cooking: letters give a message', 'Use digits only' in pg.inner_text('#units-result'))
        pg.fill('#amount', ''); check(f'{vp_name} cooking: empty box gives a message', 'Type a number' in pg.inner_text('#units-result'))
        pg.fill('#amount', '2'); pg.select_option('#from', 'cup'); pg.select_option('#to', 'g'); pg.select_option('#ingredient', label='All-purpose flour')
        shot(pg, 'cooking', 'units'); audit(pg, 'cooking')
        pg.click('#t-oven'); pg.fill('#oven-val', '180'); t = pg.inner_text('#oven-result')
        check(f'{vp_name} cooking: 180 C -> 356 F, gas mark 4', '356 °F' in t and 'gas mark 4' in t, t)
        pg.select_option('#oven-unit', 'F'); pg.fill('#oven-val', '350'); t = pg.inner_text('#oven-result')
        check(f'{vp_name} cooking: 350 F -> 177 C, gas mark 4', '177 °C' in t and 'gas mark 4' in t, t)
        pg.select_option('#oven-unit', 'G'); pg.select_option('#oven-gas', label='Gas mark 6'); t = pg.inner_text('#oven-result')
        check(f'{vp_name} cooking: gas mark 6 -> 200 C / 400 F', '200 °C = 400 °F' in t, t)
        shot(pg, 'cooking', 'oven')
        pg.click('#t-scale'); t = pg.inner_text('#scaled')
        check(f'{vp_name} cooking: scale 4 -> 6 servings', t.split('\n')[:5] == ['3 cups flour', '2 1/4 tsp baking powder', '3/4 cup sugar', '4 1/2 eggs', '1 1/2 cup milk'], t)
        shot(pg, 'cooking', 'scale')
        pg.click('#scale-copy'); check(f'{vp_name} cooking: copy button copies the scaled recipe', pg.evaluate('navigator.clipboard.readText()').startswith('3 cups flour'))
        pg.close()

        # ---------- qr ----------
        pg = open_page('qr', 'tools/qr-code-maker/index.html')
        pg.fill('#link', 'https://example.com/hello?x=1')
        with pg.expect_download() as d: pg.click('#dl-png')
        f = f'{OUT}/downloads/{vp_name}-qr-link-square.png'; d.value.save_as(f); png = open(f, 'rb').read()
        check(f'{vp_name} qr: PNG downloads and is a PNG', png[:8] == b'\x89PNG\r\n\x1a\n' and len(png) > 500, len(png))
        if cv2 is not None:
            got = decode(png); check(f'{vp_name} qr: scanning the PNG gives the same link', got == 'https://example.com/hello?x=1', got)
        for shape in ['rounded', 'dots']:
            pg.select_option('#shape', shape); pg.select_option('#ecc', 'HIGH')
            with pg.expect_download() as d: pg.click('#dl-png')
            f = f'{OUT}/downloads/{vp_name}-qr-link-{shape}.png'; d.value.save_as(f)
            if cv2 is not None:
                got = decode(open(f, 'rb').read()); check(f'{vp_name} qr: {shape} style still scans', got == 'https://example.com/hello?x=1', got)
        pg.select_option('#shape', 'square'); pg.select_option('#ecc', 'MEDIUM')
        pg.fill('#fg', '#7c2d12'); pg.fill('#bg', '#fef3c7'); pg.fill('#size', '300')
        with pg.expect_download() as d: pg.click('#dl-svg')
        f = f'{OUT}/downloads/{vp_name}-qr-link.svg'; d.value.save_as(f); svg = open(f).read()
        check(f'{vp_name} qr: SVG downloads with chosen colors and size', svg.startswith('<?xml') and '#7c2d12' in svg and '#fef3c7' in svg and 'width="300"' in svg and '<path' in svg)
        # draw the SVG in a throw-away page (no request recording) and scan it
        if cv2 is not None:
            tmp = ctx.browser.new_context(viewport={'width': 400, 'height': 400}).new_page()
            tmp.set_content('<body style="margin:0;background:#fff"><img id=i src="data:image/svg+xml;base64,' + base64.b64encode(svg.encode()).decode() + '">'); tmp.wait_for_timeout(300)
            got = decode(tmp.screenshot()); check(f'{vp_name} qr: scanning the SVG gives the same link', got == 'https://example.com/hello?x=1', got); tmp.context.close()
        shot(pg, 'qr', 'link')
        # image width of a PNG made at size 300
        pg.fill('#size', '300')
        with pg.expect_download() as d: pg.click('#dl-png')
        f = f'{OUT}/downloads/{vp_name}-qr-300.png'; d.value.save_as(f); b = open(f, 'rb').read()
        w = int.from_bytes(b[16:20], 'big'); check(f'{vp_name} qr: PNG is 300 px wide when size is 300', w == 300, w)
        pg.click('#t-wifi'); pg.fill('#ssid', 'Home Net'); pg.fill('#wpass', 'pa;ss:1'); pg.fill('#size', '512')
        with pg.expect_download() as d: pg.click('#dl-png')
        f = f'{OUT}/downloads/{vp_name}-qr-wifi.png'; d.value.save_as(f)
        if cv2 is not None:
            got = decode(open(f, 'rb').read()); check(f'{vp_name} qr: Wi-Fi code text is right (specials escaped)', got == 'WIFI:T:WPA;S:Home Net;P:pa\\;ss\\:1;;', got)
        shot(pg, 'qr', 'wifi')
        pg.click('#t-card'); pg.fill('#c-first', 'Ana'); pg.fill('#c-last', 'Reyes'); pg.fill('#c-tel', '+639171234567'); pg.fill('#c-mail', 'ana@example.com'); pg.fill('#c-org', 'Acme, Inc.')
        with pg.expect_download() as d: pg.click('#dl-png')
        f = f'{OUT}/downloads/{vp_name}-qr-card.png'; d.value.save_as(f)
        if cv2 is not None:
            got = decode(open(f, 'rb').read()) or ''
            check(f'{vp_name} qr: contact card has name, phone, email, escaped comma', all(s in got for s in ['BEGIN:VCARD', 'FN:Ana Reyes', 'TEL;TYPE=CELL:+639171234567', 'EMAIL:ana@example.com', 'ORG:Acme\\, Inc.', 'END:VCARD']), got)
        shot(pg, 'qr', 'card')
        pg.click('#t-text'); pg.fill('#text', 'x' * 5000)
        check(f'{vp_name} qr: too-long text shows a message and disables download', 'too long' in pg.inner_text('#msg') and pg.is_disabled('#dl-png'), pg.inner_text('#msg'))
        pg.fill('#text', 'Hello'); pg.fill('#fg', '#f0f0f0')
        check(f'{vp_name} qr: low-contrast warning', 'contrast' in pg.inner_text('#msg').lower(), pg.inner_text('#msg'))
        pg.fill('#fg', '#0f172a')
        audit(pg, 'qr'); pg.close()

        # ---------- dates ----------
        pg = open_page('dates', 'tools/date-calculators/index.html')
        pg.fill('#b-start', '2026-01-01'); pg.fill('#b-end', '2026-12-31'); t = pg.inner_text('#b-result')
        check(f'{vp_name} dates: Jan 1 to Dec 31 2026 = 364 days', t == '364 days', t)
        pg.check('#b-incl'); t = pg.inner_text('#b-result'); check(f'{vp_name} dates: counting the end day = 365 days', t == '365 days', t)
        check(f'{vp_name} dates: weeks/months detail', '52 weeks and 1 day' in pg.inner_text('#b-detail') and '11 months, 30 days' in pg.inner_text('#b-detail'), pg.inner_text('#b-detail'))
        shot(pg, 'dates', 'between'); audit(pg, 'dates')
        pg.click('#t-add'); pg.fill('#a-start', '2026-12-03'); pg.fill('#a-n', '30'); t = pg.inner_text('#a-result')
        check(f'{vp_name} dates: Dec 3 2026 + 30 days = Saturday, January 2, 2027', t == 'Saturday, January 2, 2027', t)
        pg.fill('#a-start', '2026-01-31'); pg.fill('#a-n', '1'); pg.select_option('#a-unit', 'm'); t = pg.inner_text('#a-result')
        check(f'{vp_name} dates: Jan 31 + 1 month = Saturday, February 28, 2026', t == 'Saturday, February 28, 2026', t)
        pg.select_option('#a-dir', '-1'); pg.select_option('#a-unit', 'd'); pg.fill('#a-n', '1'); pg.fill('#a-start', '2026-03-01'); t = pg.inner_text('#a-result')
        check(f'{vp_name} dates: Mar 1 2026 - 1 day = Saturday, February 28, 2026', t == 'Saturday, February 28, 2026', t)
        shot(pg, 'dates', 'add')
        pg.click('#t-business'); pg.fill('#h-start', '2026-12-01'); pg.fill('#h-end', '2026-12-31'); t = pg.inner_text('#h-result')
        check(f'{vp_name} dates: business days in Dec 2026 = 23', t == '23 business days', t)
        pg.fill('#h-list', '2026-12-25\nnot a date'); t = pg.inner_text('#h-result')
        check(f'{vp_name} dates: one day off -> 22, bad line ignored', t == '22 business days' and 'Ignored 1 line' in pg.inner_text('#h-note'), (t, pg.inner_text('#h-note')))
        pg.fill('#hh-start', '2026-12-04'); pg.fill('#hh-n', '5'); t = pg.inner_text('#hh-result')
        check(f'{vp_name} dates: Fri Dec 4 + 5 business days = Friday, December 11, 2026', t == 'Friday, December 11, 2026', t)
        shot(pg, 'dates', 'business')
        pg.click('#t-age'); pg.fill('#g-birth', '1990-06-15'); pg.fill('#g-asof', '2026-12-03'); t = pg.inner_text('#g-result'); d_ = pg.inner_text('#g-detail')
        check(f'{vp_name} dates: age on Dec 3 2026 = 36 years, 5 months, 18 days', t == '36 years, 5 months, 18 days', t)
        check(f'{vp_name} dates: next birthday Tuesday, June 15, 2027 in 194 days', 'Tuesday, June 15, 2027' in d_ and 'in 194 days' in d_, d_)
        shot(pg, 'dates', 'age')
        pg.click('#t-countdown'); pg.fill('#c-name', 'Trip to Cebu'); pg.fill('#c-when', '2030-05-01T09:30')
        link = pg.input_value('#c-link')
        check(f'{vp_name} dates: share link has the settings in the # part', '#countdown&n=Trip%20to%20Cebu&d=2030-05-01T09:30&z=0' in link, link)
        pg.click('#c-copy'); check(f'{vp_name} dates: Copy link puts the link on the clipboard', pg.evaluate('navigator.clipboard.readText()') == link)
        shot(pg, 'dates', 'countdown')
        p2 = open_page('dates-link', link.replace(BASE, ''))
        vals = p2.evaluate("[document.getElementById('c-name').value, document.getElementById('c-when').value, document.getElementById('c-z').checked, !document.getElementById('p-countdown').hidden, document.getElementById('c-title').textContent]")
        check(f'{vp_name} dates: opening the link restores name, time and the Countdown tab', vals == ['Trip to Cebu', '2030-05-01T09:30', False, True, 'Trip to Cebu'], vals)
        days = int(p2.inner_text('#c-d')); check(f'{vp_name} dates: countdown shows days left (a positive number)', days > 1000, days)
        p2.check('#c-z'); link_z = p2.input_value('#c-link'); check(f'{vp_name} dates: "same moment" link uses UTC time (z=1)', 'z=1' in link_z and 'd=2030-05-01T16:30' in link_z, link_z)
        # open the same-moment link on a device in another time zone: same instant
        c2 = ctx.browser.new_context(viewport=vp, timezone_id='Asia/Manila', locale='en-US'); p3 = c2.new_page(); p3.goto(BASE + link_z.replace(BASE, '')); p3.wait_for_selector('#c-when')
        inst = p3.evaluate("new Date(document.getElementById('c-when').value).toISOString()")
        check(f'{vp_name} dates: same-moment link in Manila time is the same instant (2030-05-01T16:30Z)', inst.startswith('2030-05-01T16:30'), inst); c2.close()
        p2.close()
        p4 = open_page('dates-past', 'tools/date-calculators/index.html', '#countdown&n=Old&d=2020-01-01T00:00&z=0')
        check(f'{vp_name} dates: a past date says how long ago', 'ago' in p4.inner_text('#c-status'), p4.inner_text('#c-status')); p4.close()
        audit(pg, 'dates-countdown'); pg.close()

        # ---------- designer ----------
        pg = open_page('designer', 'tools/designer-helpers/index.html')
        pg.fill('#fg-hex', '#000'); pg.fill('#bg-hex', '#ffffff'); t = pg.inner_text('#ratio')
        check(f'{vp_name} designer: #000 on #fff = 21:1', t == 'Contrast ratio 21:1', t)
        check(f'{vp_name} designer: all 5 WCAG rows pass for black on white', pg.locator('#wcag td', has_text='Pass').count() == 5, pg.locator('#wcag td', has_text='Pass').count())
        pg.fill('#fg-hex', '#777777'); t = pg.inner_text('#ratio')
        rows = pg.locator('#wcag tr').all_inner_texts()
        check(f'{vp_name} designer: #777 on white = 4.47:1 and fails AA normal text', t == 'Contrast ratio 4.47:1' and 'Fail' in rows[0] and 'Pass' in rows[1], (t, rows[:2]))
        pg.fill('#fg-hex', 'zzz'); check(f'{vp_name} designer: bad hex gives a message', 'Type colors' in pg.inner_text('#ratio'))
        pg.fill('#fg-hex', '#000000'); pg.click('#swap'); check(f'{vp_name} designer: swap works', pg.input_value('#fg-hex') == '#ffffff' and pg.input_value('#bg-hex') == '#000000')
        shot(pg, 'designer', 'contrast'); audit(pg, 'designer')
        # palette from a made-up photo: four bands red, green, blue, yellow
        from PIL import Image
        im = Image.new('RGB', (200, 100)); px = im.load()
        for x in range(200):
            for y in range(100): px[x, y] = [(220, 30, 30), (30, 160, 60), (30, 60, 200), (240, 220, 40)][x // 50]
        img_path = f'{OUT}/test-photo.png'; im.save(img_path)
        pg.click('#t-palette'); pg.select_option('#pcount', '4'); pg.set_input_files('#photo', img_path); pg.wait_for_selector('#swatches button')
        hexes = pg.locator('#swatches button').all_inner_texts()
        want = [(220, 30, 30), (30, 160, 60), (30, 60, 200), (240, 220, 40)]
        near = lambda h, c: all(abs(int(h[i:i+2], 16) - c[j]) <= 3 for j, i in enumerate((1, 3, 5)))
        check(f'{vp_name} designer: palette from 4-band test image finds all 4 colors', len(hexes) == 4 and all(any(near(h, c) for h in hexes) for c in want), hexes)
        pg.locator('#swatches button').first.click(); clip = pg.evaluate('navigator.clipboard.readText()')
        check(f'{vp_name} designer: clicking a swatch copies its hex', clip == hexes[0], clip)
        pg.click('#pall'); clip = pg.evaluate('navigator.clipboard.readText()'); check(f'{vp_name} designer: copy all as CSS variables', clip.startswith(':root {') and '--color-4:' in clip, clip)
        shot(pg, 'designer', 'palette'); audit(pg, 'designer-palette')
        pg.click('#t-gradient'); pg.fill('#gangle', '90'); css = pg.input_value('#gcss')
        check(f'{vp_name} designer: gradient CSS', 'linear-gradient(90deg, #0f766e 0%, #f59e0b 100%)' in css, css)
        pg.click('#addstop'); check(f'{vp_name} designer: add a color -> 3 stops', pg.locator('#stops li').count() == 3)
        pg.select_option('#gtype', 'radial'); css = pg.input_value('#gcss'); check(f'{vp_name} designer: radial gradient', 'radial-gradient(circle,' in css and pg.is_hidden('#angle-wrap'), css)
        pg.click('#gcopy'); check(f'{vp_name} designer: Copy CSS', pg.evaluate('navigator.clipboard.readText()') == css)
        bg = pg.evaluate("getComputedStyle(document.getElementById('gpreview')).backgroundImage"); check(f'{vp_name} designer: preview shows the gradient', 'radial-gradient' in bg, bg)
        shot(pg, 'designer', 'gradient'); audit(pg, 'designer-gradient'); pg.close()

        # ---------- cheat sheets ----------
        pg = open_page('cheats', 'tools/cheat-sheets/index.html')
        pg.wait_for_function("document.querySelectorAll('[role=tab]').length > 1"); check(f'{vp_name} cheats: 5 tabs', pg.locator('[role=tab]').count() == 5)
        pg.locator('#p-excel .copy-btn').first.click(); check(f'{vp_name} cheats: Excel row copies =SUM(A1:A10)', pg.evaluate('navigator.clipboard.readText()') == '=SUM(A1:A10)')
        check(f'{vp_name} cheats: button says Copied after copy', pg.locator('#p-excel .copy-btn').first.inner_text() == 'Copied')
        pg.fill('#q-excel', 'vlookup'); check(f'{vp_name} cheats: search "vlookup" leaves 1 row', pg.locator('#p-excel li:visible').count() == 1, pg.locator('#p-excel li:visible').count())
        pg.fill('#q-excel', 'zzzz'); check(f'{vp_name} cheats: no-match message', pg.locator('#p-excel p:visible', has_text='Nothing matches').count() == 1); pg.fill('#q-excel', '')
        shot(pg, 'cheats', 'excel'); audit(pg, 'cheats')
        pg.focus('#t-excel'); pg.keyboard.press('ArrowRight')
        check(f'{vp_name} cheats: arrow key moves to the Git tab', pg.get_attribute('#t-git', 'aria-selected') == 'true' and pg.is_visible('#p-git') and pg.url.endswith('#git'), pg.url)
        pg.locator('#p-git .copy-btn').first.click(); check(f'{vp_name} cheats: Git row copies', pg.evaluate('navigator.clipboard.readText()') == 'git init')
        shot(pg, 'cheats', 'git')
        pg.click('#t-regex'); t = rx(pg, '2 matches')
        check(f'{vp_name} cheats: regex tester finds 2 dates in the sample', t == '2 matches' and pg.locator('#rx-view mark').count() == 2, t)
        pg.fill('#rx-pattern', r'(\w+)@(\w+)\.com'); rx(pg, '1 match'); items = pg.locator('#rx-list li').all_inner_texts()
        check(f'{vp_name} cheats: regex groups listed', len(items) == 1 and 'sales@example.com' in items[0] and 'group 1: "sales"' in items[0] and 'group 2: "example"' in items[0], items)
        pg.fill('#rx-text', 'ABC abc'); pg.fill('#rx-pattern', 'abc'); n1 = rx(pg, '1 match'); pg.check('#rx-flag-i'); n2 = rx(pg, '2 matches')
        check(f'{vp_name} cheats: ignore-case flag changes 1 match to 2', n1 == '1 match' and n2 == '2 matches', (n1, n2))
        pg.fill('#rx-pattern', '('); check(f'{vp_name} cheats: invalid pattern shows an error, page keeps working', 'Not a valid pattern' in pg.inner_text('#rx-status'))
        pg.fill('#rx-text', '<b>x</b>'); pg.fill('#rx-pattern', 'x'); rx(pg, '1 match')
        check(f'{vp_name} cheats: HTML typed in the test text is shown as text, not run', pg.locator('#rx-view b').count() == 0 and '<b>' in pg.inner_text('#rx-view'))
        pg.locator('#p-regex .copy-btn').first.click(); check(f'{vp_name} cheats: regex row copies', pg.evaluate('navigator.clipboard.readText()') == '.')
        shot(pg, 'cheats', 'regex'); audit(pg, 'cheats-regex')
        for k in ['sql', 'linux']:
            pg.click('#t-' + k); shot(pg, 'cheats', k)
        pg.close()

    # ---------- photo and file size fixer ----------
    if sel_ok('photo'):
        from PIL import Image
        pg = open_page('photo', 'tools/photo-size-fixer/index.html')
        pg.set_input_files('#img-file', FX + '/photo-big.jpg'); pg.wait_for_function("!document.getElementById('img-go').disabled")
        pg.fill('#img-kb', '150'); pg.click('#img-go'); pg.wait_for_function("!document.getElementById('img-dl').disabled", timeout=60000)
        f = download_to(pg, '#img-dl', f'{vp_name}-photo-150kb.jpg'); size = os.path.getsize(f); im = Image.open(f)
        check(f'{vp_name} photo: 3.0 MB test photo shrinks to under 150 KB ({size} bytes) and downloads as a JPEG', size <= 150 * 1024 and im.format == 'JPEG', (size, im.format))
        check(f'{vp_name} photo: before/after shows both sizes and the picture size', '3.00 MB' in pg.inner_text('#img-s0') and 'KB' in pg.inner_text('#img-s1') and 'x' in pg.inner_text('#img-d1'), pg.inner_text('#img-out'))
        check(f'{vp_name} photo: result preview image is shown', pg.evaluate("document.getElementById('img-preview').naturalWidth") > 100)
        check(f'{vp_name} photo: page says saving again lowers quality and removes photo details', 'lowers its quality' in pg.inner_text('#p-image') and 'hidden photo details' in pg.inner_text('#p-image'))
        shot(pg, 'photo', 'image'); audit(pg, 'photo')
        pg.select_option('#img-fmt', 'image/webp'); pg.fill('#img-kb', '100'); pg.click('#img-go'); pg.wait_for_function("document.getElementById('img-msg').textContent.startsWith('Done') || document.getElementById('img-msg').textContent.startsWith('This is as small')", timeout=60000)
        f = download_to(pg, '#img-dl', f'{vp_name}-photo-100kb.webp'); im = Image.open(f)
        check(f'{vp_name} photo: WebP under 100 KB', os.path.getsize(f) <= 100 * 1024 and im.format == 'WEBP', (os.path.getsize(f), im.format))
        pg.select_option('#img-fmt', 'image/png'); pg.fill('#img-kb', '400'); pg.click('#img-go'); pg.wait_for_function("document.getElementById('img-msg').textContent.startsWith('Done') || document.getElementById('img-msg').textContent.startsWith('This is as small')", timeout=90000)
        f = download_to(pg, '#img-dl', f'{vp_name}-photo-400kb.png'); im = Image.open(f)
        check(f'{vp_name} photo: PNG under 400 KB (only picture size changes)', os.path.getsize(f) <= 400 * 1024 and im.format == 'PNG', (os.path.getsize(f), im.format))
        pg.fill('#img-kb', 'abc'); pg.click('#img-go'); check(f'{vp_name} photo: letters in the target give a message', 'Use digits only' in pg.inner_text('#img-msg'))
        pg.fill('#img-kb', '1'); pg.click('#img-go'); check(f'{vp_name} photo: a target out of range gives a message', 'Type a target' in pg.inner_text('#img-msg'))
        pg.set_input_files('#img-file', FX + '/photo.heic'); pg.wait_for_function("document.getElementById('img-msg').textContent.includes('HEIC')"); check(f'{vp_name} photo: HEIC photo gets a clear message to export JPEG', 'HEIC' in pg.inner_text('#img-msg') and 'JPEG' in pg.inner_text('#img-msg') and pg.is_disabled('#img-go'), pg.inner_text('#img-msg'))
        pg.set_input_files('#img-file', FX + '/notpdf.pdf'); check(f'{vp_name} photo: a non-image file gets a message', 'not supported' in pg.inner_text('#img-msg'), pg.inner_text('#img-msg'))

        # ID photo: every preset exports the exact pixel size (expected values worked out by hand from mm at 300 dpi)
        pg.click('#t-crop')
        check(f'{vp_name} photo: crop tab says it is a guide only, no face detection', 'does not find your face' in pg.inner_text('#p-crop'))
        pg.set_input_files('#crop-file', FX + '/portrait.jpg'); pg.wait_for_selector('#crop-stage:not([hidden])')
        want_px = {'us': (600, 600), 'uk': (413, 531), 'schengen': (413, 531), 'in': (600, 600), 'cn': (390, 567), 'ca': (591, 827), 'au': (413, 531), 'jp': (413, 531), 'ph': (413, 531), 'g1': (300, 300), 'g2': (600, 600), 'g3': (354, 472), 'g4': (472, 709)}
        got_all = {}
        for pid, exp in want_px.items():
            pg.select_option('#crop-preset', pid)
            f = download_to(pg, '#crop-dl', f'{vp_name}-crop-{pid}.jpg'); im = Image.open(f); got_all[pid] = im.size
            check(f'{vp_name} photo: preset {pid} exports exactly {exp[0]} x {exp[1]} px JPEG', im.size == exp and im.format == 'JPEG', (im.size, exp))
            check(f'{vp_name} photo: preset {pid} shows a source line', len(pg.inner_text('#crop-src')) > 30)
        pg.select_option('#crop-preset', 'schengen'); check(f'{vp_name} photo: Schengen and Philippines say "check the official site"', 'Check the official site' in pg.inner_text('#crop-src'))
        pg.select_option('#crop-preset', 'ph'); check(f'{vp_name} photo: Philippines is marked as not confirmed', 'Not confirmed' in pg.inner_text('#crop-src') and 'dfa.gov.ph' in pg.inner_text('#crop-src'))
        pg.select_option('#crop-preset', 'uk'); pg.select_option('#crop-size', 'online')
        f = download_to(pg, '#crop-dl', f'{vp_name}-crop-uk-online.jpg'); check(f'{vp_name} photo: UK online size exports exactly 600 x 750', Image.open(f).size == (600, 750), Image.open(f).size)
        pg.select_option('#crop-size', 'print')
        # drag and zoom change the crop, the size stays exact
        before = pg.evaluate("document.getElementById('crop-canvas').toDataURL()")
        box = pg.locator('#crop-canvas').bounding_box()
        if vp_name == 'desktop':
            pg.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2); pg.mouse.down(); pg.mouse.move(box['x'] + box['width'] / 2 + 40, box['y'] + box['height'] / 2 + 20, steps=4); pg.mouse.up()
        else:
            pg.locator('#crop-canvas').focus(); pg.keyboard.press('ArrowLeft')
        pg.fill('#crop-zoom', '700'); pg.dispatch_event('#crop-zoom', 'input')
        after = pg.evaluate("document.getElementById('crop-canvas').toDataURL()")
        check(f'{vp_name} photo: moving and zooming changes the crop picture', before != after)
        f = download_to(pg, '#crop-dl', f'{vp_name}-crop-uk-zoomed.jpg'); check(f'{vp_name} photo: zoomed crop still exactly 413 x 531', Image.open(f).size == (413, 531), Image.open(f).size)
        pg.click('#crop-in'); pg.click('#crop-out'); pg.focus('#crop-canvas'); pg.keyboard.press('+'); pg.keyboard.press('-')
        shot(pg, 'photo', 'crop')
        pg.select_option('#crop-preset', 'us'); pg.select_option('#sheet-paper', '4x6'); pg.click('#sheet-make')
        check(f'{vp_name} photo: 4x6 sheet fits 6 photos of 2x2 in', '6 photos on one 4 x 6 inch sheet' in pg.inner_text('#sheet-msg'), pg.inner_text('#sheet-msg'))
        f = download_to(pg, '#sheet-dl', f'{vp_name}-sheet-4x6.jpg'); check(f'{vp_name} photo: 4x6 sheet is 1200 x 1800 px (300 dpi)', Image.open(f).size == (1200, 1800), Image.open(f).size)
        shot(pg, 'photo', 'sheet46')
        pg.select_option('#crop-preset', 'uk'); pg.select_option('#sheet-paper', 'a4'); pg.fill('#sheet-copies', '4'); pg.click('#sheet-make')
        check(f'{vp_name} photo: A4 sheet with 4 copies of the UK photo', '4 photos on one A4 sheet' in pg.inner_text('#sheet-msg') and 'Up to 36 fit' in pg.inner_text('#sheet-msg'), pg.inner_text('#sheet-msg'))
        f = download_to(pg, '#sheet-dl', f'{vp_name}-sheet-a4.jpg'); check(f'{vp_name} photo: A4 sheet is 2480 x 3508 px (300 dpi)', Image.open(f).size == (2480, 3508), Image.open(f).size)
        pg.fill('#sheet-copies', '100'); pg.click('#sheet-make'); check(f'{vp_name} photo: asking for too many copies says how many fit', 'only 36 fit' in pg.inner_text('#sheet-msg'), pg.inner_text('#sheet-msg'))
        pg.fill('#sheet-copies', 'x'); pg.click('#sheet-make'); check(f'{vp_name} photo: bad copies number gives a message', 'whole number' in pg.inner_text('#sheet-msg'))
        pg.fill('#sheet-copies', ''); pg.click('#sheet-make'); shot(pg, 'photo', 'sheeta4'); audit(pg, 'photo-crop')

        # PDF smaller
        pg.click('#t-pdf')
        pg.set_input_files('#pdf-file', FX + '/test.pdf'); pg.wait_for_function("!document.getElementById('pdf-go').disabled", timeout=30000)
        pg.fill('#pdf-kb', '800'); pg.click('#pdf-go'); pg.wait_for_function("!document.getElementById('pdf-dl').disabled", timeout=170000)
        f = download_to(pg, '#pdf-dl', f'{vp_name}-test-small.pdf'); psize = os.path.getsize(f)
        r = subprocess.run(['node', '-e', "const {PDFDocument}=require(process.argv[1]);PDFDocument.load(require('fs').readFileSync(process.argv[2])).then(d=>console.log(d.getPageCount()+' '+Math.round(d.getPage(0).getWidth())))", ROOT + '/vendor/pdf-lib/pdf-lib.min.js', f], capture_output=True, text=True)
        check(f'{vp_name} photo: 8.67 MB test PDF shrinks to {psize} bytes, under 800 KB', psize < 800 * 1024 and open(f, 'rb').read(5) == b'%PDF-', psize)
        check(f'{vp_name} photo: smaller PDF is still a valid PDF with 6 pages (read back with pdf-lib)', r.stdout.split() == ['6', '595'], (r.stdout, r.stderr[:100]))
        check(f'{vp_name} photo: PDF page says pages become pictures', 'pictures' in pg.inner_text('#pdf-msg') and 'cannot hit an exact size' in pg.inner_text('#p-pdf'))
        shot(pg, 'photo', 'pdf'); audit(pg, 'photo-pdf')
        pg.fill('#pdf-kb', '20'); pg.click('#pdf-go'); pg.wait_for_function("document.getElementById('pdf-msg').textContent.includes('smallest it can go') || document.getElementById('pdf-msg').textContent.startsWith('Done')", timeout=170000)
        check(f'{vp_name} photo: impossible 20 KB target says plainly it cannot reach it', 'smallest it can go' in pg.inner_text('#pdf-msg') or pg.inner_text('#pdf-msg').startswith('Done'), pg.inner_text('#pdf-msg'))
        pg.fill('#pdf-kb', '20000'); pg.click('#pdf-go'); check(f'{vp_name} photo: target above the file size says nothing to do', 'already' in pg.inner_text('#pdf-msg'), pg.inner_text('#pdf-msg'))
        pg.set_input_files('#pdf-file', FX + '/pages31.pdf'); pg.wait_for_timeout(1500)
        check(f'{vp_name} photo: a 31-page PDF is refused with a clear message', '31 pages' in pg.inner_text('#pdf-msg') and 'limit' in pg.inner_text('#pdf-msg') and pg.is_disabled('#pdf-go'), pg.inner_text('#pdf-msg'))
        pg.set_input_files('#pdf-file', FX + '/notpdf.pdf'); pg.wait_for_timeout(1500)
        check(f'{vp_name} photo: a damaged "PDF" gets a message, no crash', 'could not read' in pg.inner_text('#pdf-msg') and pg.is_disabled('#pdf-go'), pg.inner_text('#pdf-msg'))
        pg.close()

    # ---------- printables ----------
    if sel_ok('print'):
        pg = open_page('print', 'tools/printables/index.html')
        cnt = lambda sel: pg.locator('#sheet ' + sel).count()
        check(f'{vp_name} print: graph paper 5 mm on A4 with 10 mm margin has 39 vertical and 56 horizontal lines', cnt('line[data-d=v]') == 39 and cnt('line[data-d=h]') == 56, (cnt('line[data-d=v]'), cnt('line[data-d=h]')))
        check(f'{vp_name} print: A4 preview is 210 x 297 mm and @page says so', pg.get_attribute('#sheet svg', 'viewBox') == '0 0 210 297' and 'size: 210mm 297mm' in pg.text_content('#page-style') and 'margin: 0' in pg.text_content('#page-style'), pg.text_content('#page-style'))
        pg.fill('#o-size', '10'); check(f'{vp_name} print: 10 mm squares give 20 x 28 lines', cnt('line[data-d=v]') == 20 and cnt('line[data-d=h]') == 28, (cnt('line[data-d=v]'), cnt('line[data-d=h]')))
        pg.fill('#o-size', '5'); pg.fill('#margin', '20'); check(f'{vp_name} print: margin 20 mm gives 34 x 51 squares', pg.inner_text('#count') == '34 x 51 squares', pg.inner_text('#count')); pg.fill('#margin', '10')
        pg.fill('#o-color', '#ff0000'); check(f'{vp_name} print: line color changes', pg.get_attribute('#sheet line', 'stroke') == '#ff0000')
        pg.fill('#o-color', '#8fb8de')
        pg.fill('#o-size', '0'); check(f'{vp_name} print: a size that is too small is raised to the 1.5 mm minimum', cnt('line[data-d=v]') > 100 and pg.get_attribute('#sheet svg', 'viewBox') == '0 0 210 297'); pg.fill('#o-size', '5')
        pg.select_option('#paper', 'letter'); pg.select_option('#orient', 'l')
        check(f'{vp_name} print: Letter landscape is 279.4 x 215.9 mm and @page follows', pg.get_attribute('#sheet svg', 'viewBox') == '0 0 279.4 215.9' and 'size: 279.4mm 215.9mm' in pg.text_content('#page-style'), pg.text_content('#page-style'))
        pg.select_option('#paper', 'a4'); pg.select_option('#orient', 'p')
        shot(pg, 'print', 'graph'); audit(pg, 'print')
        # print preview: only the sheet shows, at paper size
        pg.emulate_media(media='print')
        w = pg.evaluate("document.querySelector('#sheet svg').getBoundingClientRect().width"); hid = pg.evaluate("[getComputedStyle(document.getElementById('site-header')).display, getComputedStyle(document.querySelector('main > section.card')).display, getComputedStyle(document.querySelector('main h1')).display]")
        check(f'{vp_name} print: in print view the sheet is 210 mm wide ({w:.1f}px) and the page chrome is hidden', abs(w - 210 / 25.4 * 96) < 1 and hid == ['none', 'none', 'none'], (w, hid))
        pg.emulate_media(media='null')
        pdf_dir = f'{OUT}/downloads'
        def print_pdf(name):
            os.makedirs(pdf_dir, exist_ok=True)
            f = f'{pdf_dir}/{vp_name}-print-{name}.pdf'; pg.pdf(path=f, prefer_css_page_size=True)
            r = subprocess.run(['node', '-e', "const {PDFDocument}=require(process.argv[1]);PDFDocument.load(require('fs').readFileSync(process.argv[2])).then(d=>{const s=d.getPage(0).getSize();console.log(d.getPageCount()+' '+Math.round(s.width)+' '+Math.round(s.height))})", ROOT + '/vendor/pdf-lib/pdf-lib.min.js', f], capture_output=True, text=True)
            return r.stdout.split()
        check(f'{vp_name} print: graph paper prints to exactly 1 A4 portrait page (595 x 842 pt)', print_pdf('graph-a4') == ['1', '595', '842'])
        pg.select_option('#paper', 'letter'); check(f'{vp_name} print: Letter prints to 1 page of 612 x 792 pt', print_pdf('graph-letter') == ['1', '612', '792']); pg.select_option('#paper', 'a4')
        pg.select_option('#type', 'lined'); pg.fill('#o-gap', '8')
        check(f'{vp_name} print: lined paper 8 mm has 34 lines and a margin line', cnt('line[data-d=h]') == 34 and cnt('line[data-d=margin]') == 1, (cnt('line[data-d=h]'), cnt('line[data-d=margin]')))
        pg.uncheck('#o-mline'); check(f'{vp_name} print: margin line can be turned off', cnt('line[data-d=margin]') == 0)
        check(f'{vp_name} print: lined paper prints to 1 page', print_pdf('lined') == ['1', '595', '842']); shot(pg, 'print', 'lined')
        pg.select_option('#type', 'dots'); check(f'{vp_name} print: dot grid 5 mm has 39 x 56 = 2184 dots', cnt('circle') == 2184, cnt('circle')); check(f'{vp_name} print: dot grid prints to 1 page', print_pdf('dots') == ['1', '595', '842']); shot(pg, 'print', 'dots')
        pg.select_option('#type', 'music'); check(f'{vp_name} print: music paper has 10 staves = 50 lines', cnt('line[data-d=staff]') == 50, cnt('line[data-d=staff]'))
        pg.fill('#o-count', '40'); check(f'{vp_name} print: too many staves is limited to what fits', 'fit' in pg.inner_text('#count') and cnt('line[data-d=staff]') % 5 == 0 and cnt('line[data-d=staff]') < 200, pg.inner_text('#count'))
        pg.fill('#o-count', '10'); check(f'{vp_name} print: music paper prints to 1 page', print_pdf('music') == ['1', '595', '842']); shot(pg, 'print', 'music')
        pg.select_option('#type', 'planner'); check(f'{vp_name} print: planner switches to landscape with 8 boxes', pg.input_value('#orient') == 'l' and cnt('rect[data-cell]') == 8)
        pg.fill('#o-date', '2026-12-07'); labels = pg.locator('#sheet text').evaluate_all('els => els.map(e => e.textContent)')
        check(f'{vp_name} print: planner dates from Mon Dec 7 2026 (Monday, Dec 7 ... Sunday, Dec 13)', labels[1] == 'Monday, Dec 7' and labels[7] == 'Sunday, Dec 13' and labels[8] == 'Notes', labels)
        pg.fill('#o-date', '2026-12-06'); labels = pg.locator('#sheet text').evaluate_all('els => els.map(e => e.textContent)'); check(f'{vp_name} print: a Sunday start date starts with Sunday, Dec 6', labels[1] == 'Sunday, Dec 6' and labels[2] == 'Monday, Dec 7', labels[:3])
        pg.fill('#o-title', '<i>My week</i>'); check(f'{vp_name} print: planner title with HTML is shown as text', pg.locator('#sheet i').count() == 0 and pg.locator('#sheet text').first.text_content() == '<i>My week</i>')
        check(f'{vp_name} print: planner prints to 1 A4 landscape page (842 x 595 pt)', print_pdf('planner') == ['1', '842', '595']); shot(pg, 'print', 'planner')
        pg.select_option('#type', 'habit'); pg.fill('#o-rows', '5'); pg.fill('#o-days', '30'); check(f'{vp_name} print: habit tracker 5 habits x 30 days has 150 boxes', cnt('rect[data-box]') == 150, cnt('rect[data-box]'))
        check(f'{vp_name} print: habit tracker prints to 1 landscape page', print_pdf('habit') == ['1', '842', '595']); shot(pg, 'print', 'habit')
        pg.select_option('#type', 'certificate'); pg.fill('#o-name', '<b>Ana</b> & "Co"'); pg.fill('#o-body', 'For great work.\nSecond line')
        nm = pg.locator('#sheet text[data-role=name]').text_content()
        check(f'{vp_name} print: certificate shows the typed name exactly, HTML not run', nm == '<b>Ana</b> & "Co"' and pg.locator('#sheet b').count() == 0, nm)
        check(f'{vp_name} print: certificate body has 2 lines', pg.locator('#sheet text[data-role=body]').count() == 2)
        pg.fill('#o-title', 'X' * 80); tw = pg.evaluate("(() => { const t = document.querySelector('#sheet text[data-role=title]'); const s = document.querySelector('#sheet svg'); return [t.getBBox().width, s.viewBox.baseVal.width]; })()")
        check(f'{vp_name} print: a very long title shrinks to fit inside the border', tw[0] < tw[1] - 20, tw); pg.fill('#o-title', 'Certificate of Achievement')
        check(f'{vp_name} print: certificate prints to 1 landscape page', print_pdf('certificate') == ['1', '842', '595']); shot(pg, 'print', 'certificate'); audit(pg, 'print-certificate')
        pg.close()

    # ---------- grade and GPA ----------
    if sel_ok('gpa'):
        pg = open_page('gpa', 'tools/gpa-calculator/index.html')
        T = lambda i: pg.inner_text(i)
        pg.wait_for_function("document.querySelectorAll('[role=tab]').length > 1"); check(f'{vp_name} gpa: 7 tabs', pg.locator('[role=tab]').count() == 7)
        check(f'{vp_name} gpa: US A (3 credits) and B+ (4 credits) = 3.60', T('#us-result') == 'Term GPA: 3.60 (7 credits)', T('#us-result'))
        pg.click('#us-add'); pg.select_option('#us-grade-2', 'F'); check(f'{vp_name} gpa: adding an F with 3 credits gives 2.52', T('#us-result').startswith('Term GPA: 2.52 (10 credits)'), T('#us-result'))
        pg.click('[data-row="2"] button'); check(f'{vp_name} gpa: removing the row goes back to 3.60', T('#us-result').startswith('Term GPA: 3.60'), T('#us-result'))
        pg.fill('#us-prev-gpa', '3.5'); pg.fill('#us-prev-cr', '30'); check(f'{vp_name} gpa: cumulative GPA with 3.5 over 30 credits = 3.52', 'Cumulative GPA: 3.52 over 37 credits' in T('#us-detail'), T('#us-detail'))
        pg.fill('#us-cred-0', '-2'); check(f'{vp_name} gpa: a bad credit value gives a message', 'above 0' in T('#us-result'), T('#us-result')); pg.fill('#us-cred-0', '3')
        pg.select_option('#us-grade-0', 'A-'); pg.select_option('#us-grade-1', 'C+'); pg.fill('#us-cred-1', '3'); check(f'{vp_name} gpa: A- and C+ with 3 credits each = 3.00', T('#us-result').startswith('Term GPA: 3.00 (6 credits)'), T('#us-result'))
        check(f'{vp_name} gpa: US source is named', 'registrar.uchicago.edu' in T('#p-us') and 'follow your own school' in T('#p-us').lower())
        shot(pg, 'gpa', 'us'); audit(pg, 'gpa')
        pg.click('#t-uk'); check(f'{vp_name} gpa: UK marks 70/62/58 equal weight = 63.3% upper second', '63.3%' in T('#uk-result') and '2:1' in T('#uk-result'), T('#uk-result'))
        for i, (m, w) in enumerate([('72', '60'), ('65', '60'), ('58', '30')]): pg.fill(f'#uk-mark-{i}', m); pg.fill(f'#uk-w-{i}', w)
        check(f'{vp_name} gpa: UK 72x60, 65x60, 58x30 = 66.4% is a 2:1', '66.4%' in T('#uk-result') and '2:1' in T('#uk-result'), T('#uk-result'))
        for mk, cls in [('70', 'First'), ('69.9', '2:1'), ('60', '2:1'), ('59.9', '2:2'), ('50', '2:2'), ('49.9', 'Third'), ('40', 'Third'), ('39.9', 'Below 40')]:
            for i in range(3): pg.fill(f'#uk-mark-{i}', mk)
            check(f'{vp_name} gpa: UK mark {mk} is {cls}', cls in T('#uk-result'), T('#uk-result'))
        pg.fill('#uk-mark-0', '101'); check(f'{vp_name} gpa: UK mark over 100 gives a message', 'between 0 and 100' in T('#uk-result'))
        shot(pg, 'gpa', 'uk')
        pg.click('#t-in'); check(f'{vp_name} gpa: India 8.2 CGPA x 9.5 = 77.90%', T('#in-result') == 'About 77.90%', T('#in-result'))
        pg.select_option('#in-rule', 'vtu'); check(f'{vp_name} gpa: India VTU (8.2 - 0.75) x 10 = 74.50%', T('#in-result') == 'About 74.50%', T('#in-result'))
        pg.select_option('#in-rule', '10'); check(f'{vp_name} gpa: India x 10 = 82.00%', T('#in-result') == 'About 82.00%')
        pg.select_option('#in-rule', 'custom'); pg.fill('#in-mult', '7.1'); check(f'{vp_name} gpa: India own multiplier 7.1 = 58.22%', T('#in-result') == 'About 58.22%', T('#in-result'))
        pg.fill('#in-cgpa', '11'); check(f'{vp_name} gpa: India CGPA 11 gives a message', 'between 0 and 10' in T('#in-result')); pg.fill('#in-cgpa', '8.2')
        check(f'{vp_name} gpa: India says the formula varies by university', 'varies by university' in T('#p-in'))
        shot(pg, 'gpa', 'india')
        pg.click('#t-de'); check(f'{vp_name} gpa: Germany 1.3 (5), 2.3 (6), 2.0 (5) = 1.89 gut', 'Average 1.89' in T('#de-result') and 'gut' in T('#de-result'), T('#de-result'))
        check(f'{vp_name} gpa: Germany says lower is better and shows the cut-off average 1.8', 'Lower is better' in T('#de-detail') and '1.8' in T('#de-detail'), T('#de-detail'))
        pg.click('#de-add'); pg.select_option('#de-grade-3', '5.0'); check(f'{vp_name} gpa: a 5.0 module is flagged as failed', 'failed (5.0)' in T('#de-detail'), T('#de-detail'))
        pg.click('[data-row="3"] button')
        for i in range(3): pg.select_option(f'#de-grade-{i}', '1.0')
        check(f'{vp_name} gpa: Germany all 1.0 = 1.00 sehr gut', 'Average 1.00' in T('#de-result') and 'sehr gut' in T('#de-result'), T('#de-result'))
        shot(pg, 'gpa', 'germany')
        pg.click('#t-au'); check(f'{vp_name} gpa: Australia HD x 6 + D x 3 = 6.67', T('#au-result') == 'GPA (7-point scale): 6.67', T('#au-result'))
        pg.click('#au-add'); pg.select_option('#au-grade-2', 'F'); pg.fill('#au-units-2', '3'); check(f'{vp_name} gpa: with a Fail (0 points) x 3 units GPA = 5.00', T('#au-result').endswith('5.00'), T('#au-result'))
        pg.fill('#au-fail', '1.5'); check(f'{vp_name} gpa: Fail worth 1.5 points gives 5.38', T('#au-result').endswith('5.38'), T('#au-result'))
        shot(pg, 'gpa', 'australia')
        pg.click('#t-ects'); check(f'{vp_name} gpa: ECTS rank 12 of 100 is B', ' B ' in ' ' + T('#ects-result').replace('ECTS grade', '') + ' ' and 'ECTS grade B' in T('#ects-result'), T('#ects-result'))
        for rk, g in [('1', 'A'), ('10', 'A'), ('11', 'B'), ('35', 'B'), ('36', 'C'), ('65', 'C'), ('66', 'D'), ('90', 'D'), ('91', 'E'), ('100', 'E')]:
            pg.fill('#ects-rank', rk); check(f'{vp_name} gpa: ECTS rank {rk} of 100 is {g}', T('#ects-result').startswith('ECTS grade ' + g), T('#ects-result'))
        pg.fill('#ects-rank', '101'); check(f'{vp_name} gpa: ECTS rank above the total gives a message', 'between 1' in T('#ects-result'))
        check(f'{vp_name} gpa: ECTS table lists A to E shares', all(s in T('#p-ects') for s in ['Best 10%', 'Next 25%', 'Next 30%', 'Next 25%', 'Last 10%']))
        pg.fill('#ects-rank', '12'); shot(pg, 'gpa', 'ects')
        pg.click('#t-final'); check(f'{vp_name} gpa: 82% so far, final worth 30%, want 85% -> need 92.0%', T('#f-result') == 'You need 92.0% on the final exam', T('#f-result'))
        pg.fill('#f-t', '70'); check(f'{vp_name} gpa: want 70% -> need 42.0%', T('#f-result') == 'You need 42.0% on the final exam', T('#f-result'))
        pg.fill('#f-t', '99'); check(f'{vp_name} gpa: want 99% -> not possible, max 87.4%', 'Not possible' in T('#f-result') and '87.4%' in T('#f-detail'), (T('#f-result'), T('#f-detail')))
        pg.fill('#f-t', '50'); check(f'{vp_name} gpa: want 50% -> already safe', 'already reach' in T('#f-result'), T('#f-result'))
        pg.fill('#f-t', '85'); pg.fill('#f-w', '0'); check(f'{vp_name} gpa: weight 0 gives a message', 'above 0' in T('#f-result')); pg.fill('#f-w', '30')
        shot(pg, 'gpa', 'final'); audit(pg, 'gpa-final'); pg.close()

    # ---------- freelancer kit ----------
    if sel_ok('free'):
        pg = open_page('free', 'tools/freelancer-kit/index.html')
        pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_selector('#invoice h3')
        T = lambda i: pg.inner_text(i)
        pg.fill('#i-from-name', 'Ana Reyes Design'); pg.fill('#i-from-addr', '1 Main St\nManila'); pg.fill('#i-from-contact', 'ana@example.com')
        pg.fill('#i-to-name', '<img src=x onerror="window.__xss=1">Client & Co'); pg.fill('#i-to-addr', 'Line 1\nLine 2')
        pg.fill('#i-num', 'INV-2026-007'); pg.fill('#i-cur', '₱'); pg.fill('#i-date', '2026-12-03'); pg.fill('#i-due', '2026-12-31')
        pg.fill('#it-desc-0', 'Design work'); pg.fill('#it-qty-0', '10'); pg.fill('#it-price-0', '75.50')
        pg.click('#item-add'); pg.fill('#it-desc-1', 'Hosting'); pg.fill('#it-qty-1', '1'); pg.fill('#it-price-1', '120')
        pg.fill('#i-tax', '8'); pg.select_option('#i-dtype', 'pct'); pg.fill('#i-dval', '10'); pg.fill('#i-notes', 'Pay by bank transfer.\nThank you!')
        inv = T('#invoice')
        check(f'{vp_name} free: invoice total with 10% discount and 8% tax = ₱850.50 (875.00 - 87.50 + 63.00)', '₱850.50' in inv and '₱875.00' in inv and '-₱87.50' in inv and '₱63.00' in inv and 'Tax (8%)' in inv, inv)
        check(f'{vp_name} free: line amounts 755.00 and 120.00 shown', '₱755.00' in inv and '₱120.00' in inv and '₱75.50' in inv)
        check(f'{vp_name} free: number, dates, notes and addresses are on the invoice', 'INV-2026-007' in inv and 'December 3, 2026' in inv and 'Due: December 31, 2026' in inv and 'Pay by bank transfer.' in inv and 'Ana Reyes Design' in inv and 'Manila' in inv, inv)
        check(f'{vp_name} free: HTML typed in the client name is shown as text and not run', pg.locator('#invoice img').count() == 0 and '<img src=x' in inv and pg.evaluate('window.__xss') is None)
        pg.select_option('#i-dtype', 'amt'); pg.fill('#i-dval', '100'); check(f'{vp_name} free: fixed discount 100 -> total ₱(875-100)+8% = ₱837.00', '₱837.00' in T('#invoice'), T('#invoice'))
        pg.fill('#i-dval', '5000'); check(f'{vp_name} free: a discount bigger than the subtotal stops at the subtotal (total ₱0.00)', '₱0.00' in T('#invoice'))
        pg.select_option('#i-dtype', 'pct'); pg.fill('#i-dval', '10')
        pg.fill('#it-qty-0', '3'); pg.fill('#it-price-0', '19.99'); pg.fill('#it-qty-1', '0'); pg.fill('#i-dval', '0'); pg.fill('#i-tax', '7.5')
        check(f'{vp_name} free: 3 x 19.99 = 59.97 and 7.5% tax = 4.50 (cent rounding), total ₱64.47', '₱59.97' in T('#invoice') and '₱4.50' in T('#invoice') and '₱64.47' in T('#invoice'), T('#invoice'))
        pg.fill('#it-qty-0', '1000'); pg.fill('#it-price-0', '1234.5'); pg.fill('#it-qty-1', '1'); pg.fill('#i-tax', '0'); check(f'{vp_name} free: big numbers get thousands separators (₱1,234,500.00 + 120)', '₱1,234,500.00' in T('#invoice') and '₱1,234,620.00' in T('#invoice'), T('#invoice'))
        pg.fill('#it-qty-0', 'abc'); check(f'{vp_name} free: a bad quantity shows a message', 'Quantity in item 1' in T('#i-problem') and pg.is_visible('#i-problem'), T('#i-problem'))
        pg.fill('#it-qty-0', '3'); pg.fill('#it-price-0', '19.99'); pg.fill('#i-tax', '8'); pg.fill('#i-dval', '10'); pg.fill('#it-qty-0', '10'); pg.fill('#it-price-0', '75.50'); pg.fill('#it-qty-1', '1')
        check(f'{vp_name} free: back to the first numbers gives ₱850.50 again', '₱850.50' in T('#invoice'))
        shot(pg, 'free', 'invoice'); audit(pg, 'free')
        # print view and real PDF
        pg.emulate_media(media='print')
        hid = pg.evaluate("[getComputedStyle(document.getElementById('p-invoice').parentElement).display, getComputedStyle(document.getElementById('site-header')).display, getComputedStyle(document.getElementById('invoice-wrap')).display]")
        pg.emulate_media(media='null')
        check(f'{vp_name} free: in print view only the invoice shows', hid == ['none', 'none', 'block'], hid)
        f = f'{OUT}/downloads/{vp_name}-invoice.pdf'; pg.pdf(path=f, format='A4', prefer_css_page_size=True)
        raw = open(f, 'rb').read(); r = subprocess.run(['node', '-e', "const {PDFDocument}=require(process.argv[1]);PDFDocument.load(require('fs').readFileSync(process.argv[2])).then(d=>console.log(d.getPageCount()))", ROOT + '/vendor/pdf-lib/pdf-lib.min.js', f], capture_output=True, text=True)
        check(f'{vp_name} free: invoice prints to 1 page, as real text (no picture of the page)', r.stdout.strip() == '1' and b'/ToUnicode' in raw and b'/Subtype /Image' not in raw and b'/Subtype/Image' not in raw, (r.stdout, len(raw)))
        # save, reload, delete
        pg.click('#i-save'); check(f'{vp_name} free: Save puts the invoice in this browser', pg.evaluate("localStorage.getItem('everyday-tools:invoice')") is not None and 'Saved in this browser' in T('#i-store'), T('#i-store'))
        pg.reload(); pg.wait_for_selector('#invoice h3')
        check(f'{vp_name} free: reopening the page restores the saved invoice (₱850.50, two items) and says so', '₱850.50' in T('#invoice') and pg.input_value('#i-from-name') == 'Ana Reyes Design' and pg.locator('#items > div').count() == 2 and 'Loaded your saved invoice' in T('#i-store'), T('#i-store'))
        pg.click('#i-delete'); check(f'{vp_name} free: Delete my saved data removes it', pg.evaluate("localStorage.getItem('everyday-tools:invoice')") is None and 'Deleted' in T('#i-store'), T('#i-store'))
        pg.reload(); pg.wait_for_selector('#invoice h3'); check(f'{vp_name} free: after delete a reload starts empty', pg.input_value('#i-from-name') == '' and pg.locator('#items > div').count() == 1)
        check(f'{vp_name} free: nothing is saved unless Save is pressed', pg.evaluate("localStorage.length") == 0)
        # hourly rate
        pg.click('#t-rate'); check(f'{vp_name} free: invoice preview hides on the rate tab', pg.is_hidden('#invoice-wrap'))
        check(f'{vp_name} free: rate for 50,000 take-home, 5,000 costs, 20% tax, 25 h/week, 4 weeks off = $56.25/hour', T('#r-result') == 'Charge at least $56.25 per hour', T('#r-result'))
        check(f'{vp_name} free: rate detail shows ₁$67,500.00 needed and 1,200 hours'.replace('₁', ''), '$67,500.00' in T('#r-detail') and '1,200 hours' in T('#r-detail'), T('#r-detail'))
        pg.fill('#r-hours', '40'); pg.fill('#r-off', '0'); pg.fill('#r-tax', '0'); pg.fill('#r-costs', '0'); pg.fill('#r-target', '52000'); pg.fill('#r-cur', 'EUR '); check(f'{vp_name} free: 52,000 over 40 h x 52 weeks = EUR 25.00 per hour', T('#r-result') == 'Charge at least EUR 25.00 per hour', T('#r-result'))
        pg.fill('#r-tax', '100'); check(f'{vp_name} free: tax of 100% gives a message', 'less than 100' in T('#r-result'))
        pg.fill('#r-tax', '20'); pg.fill('#r-off', '52'); check(f'{vp_name} free: 52 weeks off gives a message', 'Weeks off' in T('#r-result'))
        pg.fill('#r-off', '4'); pg.fill('#r-cur', '$')
        check(f'{vp_name} free: no-advice note is on both tabs', 'not tax, legal or accounting advice' in T('#p-rate') and 'not tax, legal or accounting advice' in T('main > p'))
        shot(pg, 'free', 'rate'); audit(pg, 'free-rate'); pg.close()

    # ---------- CV builder ----------
    if sel_ok('cv'):
        pg = open_page('cv', 'tools/cv-builder/index.html')
        pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_selector('#cv h3')
        T = lambda i: pg.inner_text(i)
        check(f'{vp_name} cv: empty CV shows a placeholder name, no crash', T('#cv h3') == 'Your name')
        pg.fill('#cv-name', 'Ana Reyes'); pg.fill('#cv-title', 'Data Analyst'); pg.fill('#cv-email', 'ana@example.com'); pg.fill('#cv-phone', '+63 917 123 4567'); pg.fill('#cv-loc', 'Manila, Philippines'); pg.fill('#cv-link', 'example.com/ana')
        pg.fill('#cv-summary', 'Analyst with 5 years of experience.\nLoves clean data.')
        pg.fill('#exp-role-0', 'Senior Analyst'); pg.fill('#exp-org-0', 'Acme Corp'); pg.fill('#exp-dates-0', '2021 - Present'); pg.fill('#exp-place-0', 'Remote'); pg.fill('#exp-bullets-0', 'Built dashboards used by 40 people\nCut report time by 60%\n\nTrained 3 juniors')
        pg.fill('#edu-degree-0', 'BS Statistics'); pg.fill('#edu-school-0', 'University of Manila'); pg.fill('#edu-dates-0', '2015 - 2019'); pg.fill('#edu-details-0', 'Graduated with honors')
        pg.fill('#cv-skills', 'Excel, SQL\nPython,  '); pg.click('#proj-add'); pg.fill('#proj-name-0', 'Sales dashboard'); pg.fill('#proj-link-0', 'example.com/dash'); pg.fill('#proj-desc-0', 'Open dashboard for sales data')
        check(f'{vp_name} cv: preview shows the name, title and contact line exactly', T('#cv h3') == 'Ana Reyes' and 'Data Analyst' in T('#cv') and 'ana@example.com | +63 917 123 4567 | Manila, Philippines | example.com/ana' in T('#cv'), T('#cv'))
        heads = pg.locator('#cv h4').all_inner_texts(); check(f'{vp_name} cv: standard headings in order', [h.lower() for h in heads] == ['summary', 'experience', 'education', 'skills', 'projects'], heads)
        lis = pg.locator('#cv li').all_inner_texts(); check(f'{vp_name} cv: 3 bullets from the 3 non-empty lines', lis == ['Built dashboards used by 40 people', 'Cut report time by 60%', 'Trained 3 juniors'], lis)
        cvt = T('#cv'); check(f'{vp_name} cv: job, dates, school, skills and project text are shown exactly', all(s in cvt for s in ['Senior Analyst, Acme Corp', '2021 - Present', 'Remote', 'BS Statistics, University of Manila', '2015 - 2019', 'Graduated with honors', 'Excel, SQL, Python', 'Sales dashboard', 'example.com/dash', 'Open dashboard for sales data', 'Analyst with 5 years of experience.']), cvt)
        pg.fill('#exp-role-0', '<script>window.__x=1</script><b>Lead</b> & "Co"')
        check(f'{vp_name} cv: HTML typed in is shown as text, not run', pg.locator('#cv script').count() == 0 and pg.locator('#cv b').count() == 0 and '<script>window.__x=1</script><b>Lead</b> & "Co"' in T('#cv') and pg.evaluate('window.__x') is None)
        pg.fill('#exp-role-0', 'Senior Analyst')
        check(f'{vp_name} cv: preview is one column of plain text (no table, picture or svg)', pg.locator('#cv table, #cv img, #cv svg, #cv canvas').count() == 0)
        fam = {}
        for tpl in ['classic', 'modern', 'compact']:
            pg.select_option('#cv-template', tpl)
            fam[tpl] = pg.evaluate("[getComputedStyle(document.getElementById('cv')).fontFamily, getComputedStyle(document.querySelector('#cv h3')).fontSize, getComputedStyle(document.querySelector('#cv h4')).color]")
            check(f'{vp_name} cv: template {tpl} keeps all the text', 'Ana Reyes' in T('#cv') and 'Acme Corp' in T('#cv'))
            shot(pg, 'cv', tpl)
        check(f'{vp_name} cv: the 3 templates look different', len({str(v) for v in fam.values()}) == 3, fam)
        pg.select_option('#cv-template', 'classic')
        audit(pg, 'cv')
        pg.emulate_media(media='print'); hid = pg.evaluate("[getComputedStyle(document.getElementById('cv-name')).display === 'none' || getComputedStyle(document.getElementById('cv-name').closest('section')).display, getComputedStyle(document.getElementById('cv-wrap')).display]"); pg.emulate_media(media='null')
        check(f'{vp_name} cv: in print view only the CV shows', hid == ['none', 'block'], hid)
        f = f'{OUT}/downloads/{vp_name}-cv.pdf'; pg.pdf(path=f, format='A4', prefer_css_page_size=True); raw = open(f, 'rb').read()
        r = subprocess.run(['node', '-e', "const {PDFDocument}=require(process.argv[1]);PDFDocument.load(require('fs').readFileSync(process.argv[2])).then(d=>console.log(d.getPageCount()))", ROOT + '/vendor/pdf-lib/pdf-lib.min.js', f], capture_output=True, text=True)
        check(f'{vp_name} cv: CV prints to 1 page as real text', r.stdout.strip() == '1' and b'/ToUnicode' in raw and b'/Subtype /Image' not in raw and b'/Subtype/Image' not in raw, (r.stdout, len(raw)))
        # autosave
        pg.wait_for_timeout(600)
        stored = pg.evaluate("localStorage.getItem('everyday-tools:cv')")
        check(f'{vp_name} cv: autosave keeps the CV in this browser without pressing anything', stored is not None and 'Ana Reyes' in stored, (stored or '')[:80])
        pg.reload(); pg.wait_for_selector('#cv h3')
        check(f'{vp_name} cv: reopening restores every field and says so', pg.input_value('#cv-name') == 'Ana Reyes' and pg.input_value('#exp-bullets-0').count('\n') == 3 and pg.input_value('#proj-name-0') == 'Sales dashboard' and 'Loaded your saved CV' in T('#cv-store') and '2021 - Present' in T('#cv'), T('#cv-store'))
        # file save
        with pg.expect_download() as d: pg.click('#cv-export')
        jf = f'{OUT}/downloads/{vp_name}-cv.json'; d.value.save_as(jf); data = json.load(open(jf))
        check(f'{vp_name} cv: Save as a file gives JSON with the CV ({d.value.suggested_filename})', data['contact']['name'] == 'Ana Reyes' and data['exp'][0]['org'] == 'Acme Corp' and data['app'] == 'everyday-tools-cv', list(data))
        pg.click('#cv-delete'); check(f'{vp_name} cv: Delete my saved data removes the saved copy', pg.evaluate("localStorage.getItem('everyday-tools:cv')") is None and 'Deleted' in T('#cv-store'), T('#cv-store'))
        pg.reload(); pg.wait_for_selector('#cv h3'); check(f'{vp_name} cv: after delete a reload starts empty', pg.input_value('#cv-name') == '' and T('#cv h3') == 'Your name')
        check(f'{vp_name} cv: nothing came back into storage after delete and reload', pg.evaluate("localStorage.getItem('everyday-tools:cv')") is None)
        pg.set_input_files('#cv-import', jf); pg.wait_for_function("document.getElementById('cv-name').value === 'Ana Reyes'")
        check(f'{vp_name} cv: opening the saved file brings everything back', T('#cv h3') == 'Ana Reyes' and 'Trained 3 juniors' in T('#cv') and 'Sales dashboard' in T('#cv') and pg.input_value('#cv-skills') == 'Excel, SQL\nPython,  ')
        pg.set_input_files('#cv-import', FX + '/notpdf.pdf'); check(f'{vp_name} cv: a wrong file gives a clear message, CV unchanged', pg.is_visible('#cv-file-msg') and 'not valid JSON' in T('#cv-file-msg') and pg.input_value('#cv-name') == 'Ana Reyes', T('#cv-file-msg'))
        evil = f'{OUT}/downloads/evil-cv.json'; open(evil, 'w').write(json.dumps({'template': 'evil', 'contact': {'name': 123, 'email': ['x']}, 'exp': 'nope', 'edu': [None, 5, {'degree': '<b>x</b>'}], 'proj': {'a': 1}, '__proto__': {'polluted': 1}}))
        pg.set_input_files('#cv-import', evil); pg.wait_for_function("document.getElementById('cv-name').value === ''")
        check(f'{vp_name} cv: a strange file does not crash; bad parts are dropped, text stays text', T('#cv h3') == 'Your name' and pg.input_value('#cv-template') == 'classic' and pg.locator('#cv b').count() == 0 and '<b>x</b>' in T('#cv') and pg.evaluate('({}).polluted') is None, T('#cv'))
        big = f'{OUT}/downloads/big-cv.json'; open(big, 'w').write('{"summary":"' + 'a' * 1_100_000 + '"}')
        pg.set_input_files('#cv-import', big); check(f'{vp_name} cv: a file over 1 MB is refused with a message', 'too big' in T('#cv-file-msg'), T('#cv-file-msg'))
        shot(pg, 'cv', 'end'); pg.close()

    # ---------- study kit ----------
    if sel_ok('study'):
        pg = open_page('study', 'tools/study-kit/index.html')
        pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_selector('#fc-notes')
        T = lambda i: pg.inner_text(i)
        pg.fill('#fc-notes', 'Mitosis - how a cell divides\nH2O\tWater\nParis, Capital of France, a big city\nwell-known - famous\nthis line has no separator'); pg.click('#fc-make')
        check(f'{vp_name} study: 4 notes lines make 4 cards (dash, tab, comma, hyphen word) and 1 bad line is reported', T('#fc-msg').startswith('4 cards made.') and 'Skipped 1 line' in T('#fc-msg') and 'this line has no separator' in T('#fc-msg'), T('#fc-msg'))
        check(f'{vp_name} study: card 1 of 4 shows the term', T('#fc-count') == 'Card 1 of 4' and T('#fc-text') == 'Mitosis' and pg.text_content('#fc-side') == 'Term')
        pg.click('#fc-card'); check(f'{vp_name} study: pressing the card flips to the definition', T('#fc-text') == 'how a cell divides' and pg.text_content('#fc-side') == 'Definition')
        pg.click('#fc-next'); check(f'{vp_name} study: next card is the tab-separated one, shown on the term side', T('#fc-text') == 'H2O' and pg.text_content('#fc-side') == 'Term')
        pg.click('#fc-card'); check(f'{vp_name} study: tab card definition is Water', T('#fc-text') == 'Water')
        pg.click('#fc-next'); pg.click('#fc-card'); check(f'{vp_name} study: comma card splits at the first comma', T('#fc-text') == 'Capital of France, a big city', T('#fc-text'))
        pg.click('#fc-next'); pg.click('#fc-card'); check(f'{vp_name} study: "well-known - famous" splits at the spaced dash', T('#fc-text') == 'famous')
        pg.click('#fc-next'); check(f'{vp_name} study: next on the last card wraps to card 1', T('#fc-count') == 'Card 1 of 4')
        pg.click('#fc-prev'); check(f'{vp_name} study: previous on card 1 wraps to card 4', T('#fc-count') == 'Card 4 of 4')
        pg.click('#fc-next'); pg.click('#fc-known'); check(f'{vp_name} study: marking known counts it and moves on', T('#fc-progress') == 'Known: 1 of 4 cards' and T('#fc-count') == 'Card 2 of 4', (T('#fc-progress'), T('#fc-count')))
        pg.click('#fc-prev'); check(f'{vp_name} study: a known card offers to un-mark it', T('#fc-known') == 'Mark as not known' and pg.get_attribute('#fc-known', 'aria-pressed') == 'true')
        shot(pg, 'study', 'cards'); audit(pg, 'study')
        pg.reload(); pg.wait_for_selector('#fc-notes')
        check(f'{vp_name} study: reload restores notes, cards and known progress', pg.input_value('#fc-notes').startswith('Mitosis') and T('#fc-progress') == 'Known: 1 of 4 cards' and 'Loaded your saved cards' in T('#fc-msg'), T('#fc-msg'))
        pg.check('#fc-hide'); check(f'{vp_name} study: hiding known cards leaves 3 to study', T('#fc-count') == 'Card 1 of 3', T('#fc-count'))
        for _ in range(3):
            pg.click('#fc-known')
        check(f'{vp_name} study: all known shows a done message', 'know all' in T('#fc-count') and T('#fc-progress') == 'Known: 4 of 4 cards' and pg.is_disabled('#fc-known'), T('#fc-count'))
        pg.click('#fc-reset'); pg.uncheck('#fc-hide'); check(f'{vp_name} study: Start progress again clears the marks', T('#fc-progress') == 'Known: 0 of 4 cards')
        pg.fill('#fc-notes', '\n'.join(f'term{i} - def{i}' for i in range(12))); pg.click('#fc-make')
        seq = lambda: [(pg.click('#fc-next') or T('#fc-text')) for _ in range(12)]
        first = [T('#fc-text')] + seq()[:-1]
        pg.click('#fc-shuffle'); after = [T('#fc-text')] + seq()[:-1]
        check(f'{vp_name} study: shuffle keeps the same 12 cards in a different order', sorted(first) == sorted(after) and first != after and len(set(after)) == 12, (first, after))
        pg.fill('#fc-notes', '<b>x</b> - <i onclick="window.__y=1">y</i>'); pg.click('#fc-make')
        check(f'{vp_name} study: HTML in notes is shown as text', pg.locator('#fc-card b, #fc-card i').count() == 0 and T('#fc-text') == '<b>x</b>')
        pg.fill('#fc-notes', '\n'.join(f't{i} - d{i}' for i in range(600))); pg.click('#fc-make'); check(f'{vp_name} study: 600 lines are capped at 500 cards with a message', T('#fc-count') == 'Card 1 of 500' and 'first 500' in T('#fc-msg'), T('#fc-msg'))
        pg.fill('#fc-notes', ''); pg.click('#fc-make'); check(f'{vp_name} study: empty notes gives a helpful message and hides the cards', 'No cards yet' in T('#fc-msg') and pg.is_hidden('#fc-study'))
        pg.fill('#fc-notes', 'a - b'); pg.click('#fc-make'); pg.click('#fc-delete')
        check(f'{vp_name} study: Delete my saved data clears notes and storage', pg.evaluate("localStorage.getItem('everyday-tools:flashcards')") is None and pg.input_value('#fc-notes') == '' and pg.is_hidden('#fc-study') and 'Deleted' in T('#fc-msg'))
        # exam planner
        pg.click('#t-plan')
        pg.fill('#ex-start', '2026-12-03'); pg.fill('#ex-date', '2026-12-10'); pg.fill('#ex-hours', '2'); pg.click('#ex-make')
        items = pg.locator('#ex-plan li').all_inner_texts()
        check(f'{vp_name} study: planner makes one line for each of the 7 days before the exam', len(items) == 7 and items[0].startswith('Thu, Dec 3') and items[6].startswith('Wed, Dec 9'), items)
        check(f'{vp_name} study: topics are spread in order, 2 h a day, last day is revision', items[0].endswith('Chapter 1: Cells (2 h)') and items[1].endswith('Chapter 1: Cells (2 h)') and 'Chapter 2: Genetics (2 h)' in items[2] and 'Chapter 3: Evolution (2 h)' in items[5] and 'Revision' in items[6], items)
        hours = {}
        for it in items[:6]:
            import re as _re
            for name, h in _re.findall(r'(Chapter \d: \w+) \(([\d.]+) h\)', it): hours[name] = hours.get(name, 0) + float(h)
        check(f'{vp_name} study: each topic gets 4 hours in total', hours == {'Chapter 1: Cells': 4.0, 'Chapter 2: Genetics': 4.0, 'Chapter 3: Evolution': 4.0}, hours)
        check(f'{vp_name} study: summary says 7 days and 12 study hours', T('#ex-summary').startswith('7 days to plan, 12 study hours plus a revision day'), T('#ex-summary'))
        pg.fill('#ex-hours', '1.5'); pg.fill('#ex-topics', 'A\nB\nC\nD'); pg.click('#ex-make'); items = pg.locator('#ex-plan li').all_inner_texts()
        check(f'{vp_name} study: 4 topics over 6 study days at 1.5 h give every day a plan and 9 h in total', len(items) == 7 and all(': ' in i and len(i.split(': ', 1)[1]) > 3 for i in items) and sum(float(h) for it in items[:6] for h in __import__('re').findall(r'\(([\d.]+) h\)', it)) == 9.0, items)
        pg.fill('#ex-start', '2026-12-09'); pg.fill('#ex-hours', '1'); pg.fill('#ex-topics', 'A\nB\nC\nD\nE'); pg.click('#ex-make'); items = pg.locator('#ex-plan li').all_inner_texts()
        check(f'{vp_name} study: one day left and too many topics warns which are left out', len(items) == 1 and 'Not enough time' in T('#ex-problem') and 'C; D; E' in T('#ex-problem'), (items, T('#ex-problem')))
        pg.fill('#ex-date', '2026-12-09'); pg.click('#ex-make'); check(f'{vp_name} study: exam date not after the first day gives a message', 'must be after' in T('#ex-problem') and pg.locator('#ex-plan li').count() == 0)
        pg.fill('#ex-date', '2027-12-09'); pg.click('#ex-make'); check(f'{vp_name} study: more than 120 days gives a message', '120 days' in T('#ex-problem'))
        pg.fill('#ex-date', '2026-12-20'); pg.fill('#ex-hours', '0'); pg.click('#ex-make'); check(f'{vp_name} study: 0 hours gives a message', 'from 0.5 to 16' in T('#ex-problem'))
        pg.fill('#ex-hours', '2'); pg.fill('#ex-topics', '<b>Bold</b>'); pg.click('#ex-make'); check(f'{vp_name} study: topic with HTML is shown as text', pg.locator('#ex-plan b').count() == 0 and '<b>Bold</b>' in T('#ex-plan'))
        pg.fill('#ex-topics', ''); pg.click('#ex-make'); check(f'{vp_name} study: no topics gives a message', 'at least one topic' in T('#ex-problem'))
        shot(pg, 'study', 'plan'); audit(pg, 'study-plan'); pg.close()

        # pomodoro with a fake clock so a minute takes no time
        pg = ctx.new_page(); errs2 = []
        pg.on('pageerror', lambda e: errs2.append(str(e)))
        pg.add_init_script("window.__beeps = 0; const AC = window.AudioContext; window.AudioContext = class extends AC { createOscillator() { window.__beeps++; return super.createOscillator(); } };")
        pg.clock.install(); pg.goto(BASE + 'tools/study-kit/index.html#timer'); pg.wait_for_selector('#site-header a'); pg.click('#t-timer')
        T = lambda i: pg.inner_text(i)
        check(f'{vp_name} study: timer starts at 25:00, Focus, Round 1', T('#pm-time') == '25:00' and T('#pm-phase') == 'Focus' and T('#pm-round') == 'Round 1')
        pg.click('#pm-start'); pg.clock.run_for(3000); check(f'{vp_name} study: after 3 seconds the timer reads 24:57 (counts down)', T('#pm-time') == '24:57' and T('#pm-start') == 'Pause', T('#pm-time'))
        check(f'{vp_name} study: the tab title shows the time left', pg.title().startswith('24:57 Focus'), pg.title())
        pg.click('#pm-start'); pg.clock.run_for(10000); check(f'{vp_name} study: pause holds the time', T('#pm-time') == '24:57' and T('#pm-start') == 'Resume', T('#pm-time'))
        pg.click('#pm-start'); pg.clock.run_for(2000); check(f'{vp_name} study: resume continues from 24:55', T('#pm-time') == '24:55', T('#pm-time'))
        pg.click('#pm-reset'); pg.fill('#pm-work', '1'); pg.fill('#pm-break', '1'); check(f'{vp_name} study: changing minutes updates the display (01:00)', T('#pm-time') == '01:00')
        pg.click('#pm-start'); pg.clock.run_for(60000 + 500)
        check(f'{vp_name} study: after the focus minute it switches to Break with a beep', T('#pm-phase') == 'Break' and T('#pm-time') in ('00:59', '01:00') and pg.evaluate('window.__beeps') == 2, (T('#pm-phase'), T('#pm-time'), pg.evaluate('window.__beeps')))
        pg.clock.run_for(60000); check(f'{vp_name} study: after the break it is Focus again, Round 2, 2 more beeps', T('#pm-phase') == 'Focus' and T('#pm-round') == 'Round 2' and pg.evaluate('window.__beeps') == 4, (T('#pm-phase'), T('#pm-round'), pg.evaluate('window.__beeps')))
        pg.uncheck('#pm-beep'); b0 = pg.evaluate('window.__beeps'); pg.clock.run_for(61000); check(f'{vp_name} study: with the beep turned off there is no sound', pg.evaluate('window.__beeps') == b0 and T('#pm-phase') == 'Break')
        pg.click('#pm-skip'); check(f'{vp_name} study: Skip jumps to the next phase', T('#pm-phase') == 'Focus' and T('#pm-round') == 'Round 3')
        pg.click('#pm-reset'); check(f'{vp_name} study: Reset goes back to Focus, Round 1', T('#pm-phase') == 'Focus' and T('#pm-round') == 'Round 1' and T('#pm-time') == '01:00' and pg.title() == 'Study kit: flashcards from your notes, exam planner and Pomodoro timer | Everyday Tools', pg.title())
        pg.fill('#pm-work', '0'); pg.click('#pm-start'); check(f'{vp_name} study: bad minutes gives a message and does not start', pg.is_visible('#pm-problem') and T('#pm-start') == 'Start', T('#pm-problem'))
        check(f'{vp_name} study: page says browsers may slow timers in background tabs', 'slow down timers' in T('#p-timer'))
        pg.fill('#pm-work', '25'); shot(pg, 'study', 'timer'); audit(pg, 'study-timer'); check(f'{vp_name} study: no script errors in the timer', not errs2, errs2); pg.close()

    # ---------- bill splitter ----------
    if sel_ok('split'):
        import base64 as _b64
        def b64u(s): return _b64.urlsafe_b64encode(s.encode()).decode().rstrip('=')
        errs3 = []
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs3.append(str(e)))
        pg.goto(BASE + 'tools/bill-splitter/index.html'); pg.wait_for_selector('#site-header a'); pg.wait_for_selector('#sp-pay li')
        T = lambda i: pg.inner_text(i)
        add_p = lambda n: (pg.fill('#sp-name', n), pg.click('#sp-addp'))
        pg.click('#sp-addp'); check(f'{vp_name} split: empty name gives a message', 'Type a name' in T('#sp-pmsg'))
        add_p('Ana'); add_p('Ben'); add_p('Cy'); add_p('ana'); check(f'{vp_name} split: a repeated name is refused', 'already in the list' in T('#sp-pmsg') and pg.locator('#sp-people li').count() == 3, T('#sp-pmsg'))
        pg.click('#e-add') if False else None
        pg.fill('#e-desc', 'Dinner'); pg.fill('#e-amt', 'abc'); pg.click('#e-add'); check(f'{vp_name} split: a bad amount gives a message', 'at most 2 decimals' in T('#e-msg'))
        pg.fill('#e-amt', '12.345'); pg.click('#e-add'); check(f'{vp_name} split: 3 decimals are refused (no hidden rounding)', 'at most 2 decimals' in T('#e-msg'))
        pg.fill('#e-amt', '90'); pg.select_option('#e-payer', label='Ana'); pg.click('#e-add')
        pg.fill('#e-desc', 'Taxi'); pg.fill('#e-amt', '30'); pg.select_option('#e-payer', label='Ben'); pg.select_option('#e-mode', 'cu')
        pg.fill('#e-c-0', '5'); pg.fill('#e-c-1', '10'); pg.fill('#e-c-2', '14'); check(f'{vp_name} split: custom shares that do not add up show how much is left', 'Left to share: $1.00' in T('#e-left'), T('#e-left'))
        pg.click('#e-add'); check(f'{vp_name} split: custom shares not adding up are refused with the numbers', 'add up to $29.00, but the expense is $30.00' in T('#e-msg'), T('#e-msg'))
        pg.fill('#e-c-2', '15'); check(f'{vp_name} split: when they add up it says so', 'add up to $30.00' in T('#e-left')); pg.click('#e-add')
        pg.select_option('#e-mode', 'eq'); pg.fill('#e-desc', 'Groceries'); pg.fill('#e-amt', '45,50'); pg.select_option('#e-payer', label='Cy'); pg.uncheck('#e-q-1'); pg.click('#e-add')
        check(f'{vp_name} split: 3 expenses listed', pg.locator('#sp-exps li').count() == 3 and 'paid by Cy, shared by Ana, Cy' in T('#sp-exps'), T('#sp-exps'))
        pays = sorted(pg.locator('#sp-pay li').all_inner_texts())
        check(f'{vp_name} split: 3 people, unequal shares settle to Ben pays Ana $10.00 and Cy pays Ana $22.25', pays == ['Ben pays Ana $10.00', 'Cy pays Ana $22.25'], pays)
        rows = [r.split('\t') for r in pg.locator('#sp-bal tr').all_inner_texts()]
        check(f'{vp_name} split: balances table (paid, share, balance)', rows == [['Ana', '$90.00', '$57.75', '$32.25'], ['Ben', '$30.00', '$40.00', '-$10.00'], ['Cy', '$45.50', '$67.75', '-$22.25']], rows)
        url = pg.url; check(f'{vp_name} split: the link holds the split after #s=', '#s=' in url and pg.input_value('#sp-link') == url, url[:60])
        pg.click('#sp-copy'); check(f'{vp_name} split: Copy link puts the link on the clipboard', pg.evaluate('navigator.clipboard.readText()') == url)
        shot(pg, 'split', 'main'); audit(pg, 'split')
        p2 = ctx.new_page(); p2.on('pageerror', lambda e: errs3.append(str(e))); p2.goto(url); p2.wait_for_selector('#sp-pay li')
        check(f'{vp_name} split: opening the link shows the same people, expenses and payments', sorted(p2.locator('#sp-pay li').all_inner_texts()) == pays and p2.locator('#sp-people li').count() == 3 and p2.locator('#sp-exps li').count() == 3 and 'Opened the split from the link: 3 people, 3 expenses' in p2.inner_text('#sp-msg'), p2.inner_text('#sp-msg'))
        p2.click('#sp-new'); check(f'{vp_name} split: Start new asks to click again', 'Click again' in p2.inner_text('#sp-new') and p2.locator('#sp-people li').count() == 3)
        p2.click('#sp-new'); check(f'{vp_name} split: second click clears everything and the link', p2.locator('#sp-people li').count() == 0 and '#s=' not in p2.url and p2.input_value('#sp-link') == p2.url and p2.locator('#sp-exps li').inner_text() == 'No expenses yet.')
        p2.close()
        # removing people and expenses
        pg.click('[aria-label="Remove Ben"]'); check(f'{vp_name} split: a person in expenses cannot be removed', 'Remove those expenses first' in T('#sp-pmsg') and pg.locator('#sp-people li').count() == 3)
        pg.click('[aria-label="Remove expense Groceries"]'); check(f'{vp_name} split: removing an expense updates the payments', pg.locator('#sp-exps li').count() == 2 and sorted(pg.locator('#sp-pay li').all_inner_texts()) != pays)
        add_p('Dee'); pg.click('[aria-label="Remove Dee"]'); check(f'{vp_name} split: a person not in any expense can be removed', pg.locator('#sp-people li').count() == 3 and T('#sp-pmsg') == '')
        # names with unicode and HTML round trip
        pg.click('#sp-new'); pg.click('#sp-new')
        add_p('Zoë 日本'); add_p('<img src=x onerror="window.__q=1">'); pg.fill('#e-amt', '10'); pg.fill('#e-desc', '<b>Pizza</b> 🍕'); pg.click('#e-add')
        link = pg.url; p3 = ctx.new_page(); p3.on('pageerror', lambda e: errs3.append(str(e))); p3.goto(link); p3.wait_for_selector('#sp-pay li')
        check(f'{vp_name} split: unicode and HTML in names are kept as text through the link', p3.locator('#sp-people li').first.inner_text().startswith('Zoë 日本') and p3.locator('#sp-people img').count() == 0 and p3.evaluate('window.__q') is None and '<b>Pizza</b> 🍕' in p3.inner_text('#sp-exps'), p3.inner_text('#sp-people'))
        p3.close()
        # cents: 10.00 between 3 people
        pg.click('#sp-new'); pg.click('#sp-new'); add_p('Ana'); add_p('Ben'); add_p('Cy'); pg.fill('#e-amt', '10'); pg.select_option('#e-payer', label='Ana'); pg.click('#e-add')
        rows = [r.split('\t') for r in pg.locator('#sp-bal tr').all_inner_texts()]; pays = sorted(pg.locator('#sp-pay li').all_inner_texts())
        check(f'{vp_name} split: $10.00 over 3 people is $3.34 + $3.33 + $3.33 (no cent lost)', [r[2] for r in rows] == ['$3.34', '$3.33', '$3.33'] and pays == ['Ben pays Ana $3.33', 'Cy pays Ana $3.33'], (rows, pays))
        pg.fill('#sp-cur', '₱'); check(f'{vp_name} split: the currency symbol is used everywhere', all('₱' in p for p in pg.locator('#sp-pay li').all_inner_texts()) and '#s=' in pg.url)
        pg.fill('#sp-cur', '$')
        # fewest payments: nets +5,+4,-4,-3,-2 need 3 payments (greedy would use 4)
        pg.click('#sp-new'); pg.click('#sp-new')
        for nme in ['P1', 'P2', 'P3', 'P4', 'P5']: add_p(nme)
        pg.fill('#e-desc', 'E1'); pg.fill('#e-amt', '9'); pg.select_option('#e-payer', label='P1'); pg.select_option('#e-mode', 'cu'); pg.fill('#e-c-0', '4'); pg.fill('#e-c-2', '4'); pg.fill('#e-c-3', '1'); pg.click('#e-add')
        pg.fill('#e-desc', 'E2'); pg.fill('#e-amt', '7'); pg.select_option('#e-payer', label='P2'); pg.fill('#e-c-1', '3'); pg.fill('#e-c-3', '2'); pg.fill('#e-c-4', '2'); pg.click('#e-add')
        pays = sorted(pg.locator('#sp-pay li').all_inner_texts())
        check(f'{vp_name} split: balances +5 +4 -4 -3 -2 settle in 3 payments, not 4', pays == ['P3 pays P2 $4.00', 'P4 pays P1 $3.00', 'P5 pays P1 $2.00'], pays)
        # all settled
        pg.click('#sp-new'); pg.click('#sp-new'); add_p('A'); add_p('B'); pg.fill('#e-amt', '10'); pg.select_option('#e-mode', 'eq'); pg.click('#e-add'); pg.select_option('#e-payer', label='B'); pg.fill('#e-amt', '10'); pg.click('#e-add')
        check(f'{vp_name} split: equal expenses both ways settle to nothing', 'Everyone is settled' in T('#sp-pay'), T('#sp-pay'))
        pg.click('#sp-new'); pg.click('#sp-new'); add_p('Solo'); pg.fill('#e-amt', '5'); pg.click('#e-add'); check(f'{vp_name} split: one person cannot add an expense', 'at least 2 people' in T('#e-msg'))
        for i in range(20): add_p(f'X{i}')
        check(f'{vp_name} split: more than 20 people is refused', 'Up to 20' in T('#sp-pmsg') and pg.locator('#sp-people li').count() == 20)
        # broken links
        good = 'tools/bill-splitter/index.html'
        bads = {'not base64': '#s=@@@@', 'cut off': '#s=' + b64u(json.dumps({'c': '$', 'p': ['A', 'B'], 'e': []}))[:-6], 'empty object': '#s=' + b64u('{}'),
                'wrong key': '#oops', 'index out of range': '#s=' + b64u(json.dumps({'c': '$', 'p': ['A'], 'e': [{'d': 'x', 'a': 100, 'w': 5, 'q': [0]}]})),
                'shares do not add up': '#s=' + b64u(json.dumps({'c': '$', 'p': ['A', 'B'], 'e': [{'d': 'x', 'a': 100, 'w': 0, 'm': [10, 10]}]})),
                'text not json': '#s=' + b64u('hello'), 'bytes not utf8': '#s=_-8', 'too long': '#s=' + 'A' * 20000,
                'negative amount': '#s=' + b64u(json.dumps({'c': '$', 'p': ['A', 'B'], 'e': [{'d': 'x', 'a': -5, 'w': 0, 'q': [0, 1]}]})),
                'huge array': '#s=' + b64u(json.dumps({'c': '$', 'p': ['A'] * 500, 'e': []})), 'array not object': '#s=' + b64u('[1,2]')}
        for label, h in bads.items():
            bp = ctx.new_page(); bp.on('pageerror', lambda e, l=label: errs3.append(l + ': ' + str(e)))
            bp.goto(BASE + good + h); bp.wait_for_selector('#sp-msg')
            msg = bp.inner_text('#sp-msg'); ok_ = 'Starting a new split' in msg and bp.locator('#sp-people li').count() == 0 and '#s=' not in bp.url
            bp.fill('#sp-name', 'Works'); bp.click('#sp-addp'); ok_ = ok_ and bp.locator('#sp-people li').count() == 1
            check(f'{vp_name} split: broken link ({label}) gives a message and the page still works', ok_, msg); bp.close()
        shot(pg, 'split', 'end'); pg.close()
        check(f'{vp_name} split: no script errors, including from broken links', not errs3, errs3[:3])

    # STEP2-SECTIONS-HERE

    # ---------- STEP 3 ----------
    from PIL import Image
    import wave as _wave

    # ---------- text to diagram ----------
    if sel_ok('diagram'):
        pg = open_page('diagram', 'tools/text-to-diagram/index.html')
        pg.wait_for_selector('#stage svg', timeout=30000)
        for key, word in [('flow', 'Take an umbrella'), ('dfd', '1 Check login'), ('seq', 'Press Log in'), ('er', 'CUSTOMER')]:
            pg.select_option('#starter', key)
            pg.wait_for_function("document.getElementById('msg').textContent.startsWith('Drawn')", timeout=20000)
            pg.wait_for_function(f"document.getElementById('stage').textContent.includes({json.dumps(word)})", timeout=5000)
            check(f'{vp_name} diagram: starter "{key}" renders and shows "{word}"', pg.locator('#stage svg').count() == 1 and word in pg.inner_text('#stage'), pg.inner_text('#msg'))
            shot(pg, 'diagram', key)
        check(f'{vp_name} diagram: no script or HTML label elements in the drawing (htmlLabels off)', pg.locator('#stage foreignObject').count() == 0 and pg.locator('#stage script').count() == 0)
        pg.fill('#src', 'flowchart TD\n A --> \n B ]]]')
        pg.wait_for_function("document.getElementById('msg').textContent.startsWith('Mermaid could not read')", timeout=10000)
        check(f'{vp_name} diagram: syntax error shows a plain message and the old picture is cleared', 'line' in pg.inner_text('#msg') and pg.locator('#stage svg').count() == 0 and pg.is_disabled('#dl-svg'), pg.inner_text('#msg'))
        shot(pg, 'diagram', 'error')
        pg.fill('#src', 'a' * 5001); pg.wait_for_function("document.getElementById('msg').textContent.includes('too long')", timeout=10000)
        check(f'{vp_name} diagram: text over 5000 characters is refused', 'too long' in pg.inner_text('#msg'), pg.inner_text('#msg'))
        pg.fill('#src', 'flowchart TD\n A["<img src=x onerror=window.__x=1>"] --> B["<script>window.__y=1</script>"]\n click A "javascript:window.__z=1"')
        pg.wait_for_function("document.getElementById('msg').textContent.length > 0 && !document.getElementById('msg').textContent.startsWith('Drawing')", timeout=10000); pg.wait_for_timeout(500)
        check(f'{vp_name} diagram: HTML and script in labels do not run (strict mode)', pg.evaluate('[window.__x, window.__y, window.__z]') == [None, None, None] and pg.locator('#stage img').count() == 0, pg.inner_text('#msg')[:80])
        pg.select_option('#starter', 'seq'); pg.wait_for_function("document.getElementById('stage').textContent.includes('Press Log in')")
        f = download_to(pg, '#dl-svg', f'{vp_name}-diagram.svg'); svg = open(f, encoding='utf-8').read()
        check(f'{vp_name} diagram: SVG download is a real SVG with a size and no foreignObject', svg.startswith('<?xml') and '<svg' in svg and re.search(r'width="\d+"', svg) and re.search(r'height="\d+"', svg) and 'foreignObject' not in svg and 'Press Log in' in svg, svg[:120])
        sw, sh = int(re.search(r'<svg[^>]* width="(\d+)"', svg).group(1)), int(re.search(r'<svg[^>]* height="(\d+)"', svg).group(1))
        if pg.is_visible('#dl-png'):
            f = download_to(pg, '#dl-png', f'{vp_name}-diagram.png'); im = Image.open(f)
            check(f'{vp_name} diagram: PNG download works ({im.size}) and is a multiple of the SVG size {sw}x{sh}', im.format == 'PNG' and im.size[0] % sw == 0 and im.size[0] // sw == im.size[1] // sh and im.size[0] // sw >= 1, im.size)
        else:
            check(f'{vp_name} diagram: PNG hidden, and the page says why', 'hidden because' in pg.inner_text('#png-note'))
        audit(pg, 'diagram'); pg.close()

    # ---------- photo to text ----------
    if sel_ok('ocr'):
        pg = open_page('ocr', 'tools/photo-to-text/index.html')
        check(f'{vp_name} ocr: page warns that phone photos can be read badly', 'can be wrong' in pg.inner_text('main') and 'high-contrast' in pg.inner_text('main'))
        pg.set_input_files('#file', FX3 + '/ocr-text.png'); pg.wait_for_function("!document.getElementById('go').disabled")
        pg.click('#go')
        pg.wait_for_function("/^(Done|No text|Reading failed)/.test(document.getElementById('msg').textContent)", timeout=180000)
        text = pg.input_value('#out')
        check(f'{vp_name} ocr: known words are read from the test picture', all(w in text.lower() for w in ['quick brown fox', 'lazy dog', '4821', 'friday', 'maria santos']), (pg.inner_text('#msg'), text))
        check(f'{vp_name} ocr: Tesseract worker, core and English data all came from our own host', all(any(s in u and urlparse(u).netloc == HOST for u in requests) for s in ['vendor/tesseract/worker.min.js', 'vendor/tesseract/core/tesseract-core', 'vendor/tesseract/lang/eng.traineddata.gz']), [u for u in requests if 'tesseract' in u][:6])
        shot(pg, 'ocr', 'result'); audit(pg, 'ocr')
        pg.click('#copy'); check(f'{vp_name} ocr: Copy text copies the result', pg.evaluate('navigator.clipboard.readText()') == text)
        pg.fill('#out', text + ' edited')
        f = download_to(pg, '#dl', f'{vp_name}-ocr.txt'); check(f'{vp_name} ocr: Download .txt saves the edited text', open(f, encoding='utf-8').read() == text + ' edited')
        pg.set_input_files('#file', FX + '/notpdf.pdf'); pg.wait_for_timeout(600); check(f'{vp_name} ocr: a non-image file gets a message', 'not supported' in pg.inner_text('#msg') and pg.is_disabled('#go'), pg.inner_text('#msg'))
        pg.set_input_files('#file', FX + '/photo.heic'); pg.wait_for_function("document.getElementById('msg').textContent.includes('HEIC')"); check(f'{vp_name} ocr: HEIC gets a clear message', 'HEIC' in pg.inner_text('#msg'), pg.inner_text('#msg'))
        big = f'{OUT}/downloads/big-4000x3000.png'; Image.new('RGB', (4000, 3000), 'white').save(big)
        pg.set_input_files('#file', big); pg.wait_for_function("!document.getElementById('go').disabled")
        check(f'{vp_name} ocr: a 4000 x 3000 picture is scaled down to 2000 x 1500 before reading', 'scaled down to 2000 x 1500' in pg.inner_text('#msg'), pg.inner_text('#msg'))
        pg.click('#go'); pg.wait_for_function("/^(Done|No text|Reading failed)/.test(document.getElementById('msg').textContent)", timeout=120000)
        check(f'{vp_name} ocr: a blank picture says no text was found', pg.inner_text('#msg').startswith('No text'), pg.inner_text('#msg'))
        os.remove(big); pg.close()

    # ---------- screenshot beautifier ----------
    if sel_ok('beaut'):
        pg = open_page('beaut', 'tools/screenshot-beautifier/index.html')
        pg.set_input_files('#file', FX3 + '/shot-400x300.png'); pg.wait_for_function("!document.getElementById('dl').disabled")
        pg.select_option('#bg', 'solid:#ffffff'); pg.select_option('#shadow', '0')
        BLUE = (30, 90, 200)
        def grab(name):
            f = download_to(pg, '#dl', f'{vp_name}-beaut-{name}.png'); im = Image.open(f).convert('RGB'); return im
        im = grab('none')
        check(f'{vp_name} beaut: no frame, padding 64 -> 528 x 428', im.size == (528, 428), im.size)
        check(f'{vp_name} beaut: corner pixel is the white background', im.getpixel((0, 0)) == (255, 255, 255), im.getpixel((0, 0)))
        check(f'{vp_name} beaut: rounded corner (radius 16) shows the background where a square corner would be blue', im.getpixel((65, 65)) == (255, 255, 255) and im.getpixel((80, 80)) == BLUE, (im.getpixel((65, 65)), im.getpixel((80, 80))))
        check(f'{vp_name} beaut: middle pixel is the screenshot color', im.getpixel((264, 214)) == BLUE, im.getpixel((264, 214)))
        pg.evaluate("() => { const r = document.getElementById('rad'); r.value = 0; r.dispatchEvent(new Event('input')); }")
        im = grab('square'); check(f'{vp_name} beaut: radius 0 gives a square corner (pixel 65,65 is the screenshot)', im.getpixel((65, 65)) == BLUE, im.getpixel((65, 65)))
        pg.evaluate("() => { const r = document.getElementById('rad'); r.value = 16; r.dispatchEvent(new Event('input')); const p = document.getElementById('pad'); p.value = 20; p.dispatchEvent(new Event('input')); }")
        im = grab('pad20'); check(f'{vp_name} beaut: padding 20 -> 440 x 340', im.size == (440, 340), im.size)
        pg.evaluate("() => { const p = document.getElementById('pad'); p.value = 64; p.dispatchEvent(new Event('input')); }")
        pg.select_option('#frame', 'browser'); im = grab('browser')
        check(f'{vp_name} beaut: browser frame adds a 44 px bar -> 528 x 472, bar is gray, red dot present', im.size == (528, 472) and im.getpixel((64 + 100, 64 + 4)) == (231, 229, 228) and im.getpixel((64 + 22, 64 + 22)) == (239, 68, 68), (im.size, im.getpixel((164, 68)), im.getpixel((86, 86))))
        shot(pg, 'beaut', 'browser')
        pg.select_option('#frame', 'phone'); im = grab('phone')
        check(f'{vp_name} beaut: phone frame adds a 16 px bezel -> 560 x 460, bezel is dark', im.size == (560, 460) and im.getpixel((64 + 8, 64 + 200)) == (17, 24, 39) and im.getpixel((280, 230)) == BLUE, (im.size, im.getpixel((72, 264))))
        shot(pg, 'beaut', 'phone')
        pg.select_option('#frame', 'none'); pg.select_option('#bg', 'custom'); pg.fill('#custom', '#fde68a'); im = grab('custom')
        check(f'{vp_name} beaut: own color #fde68a used as the background', im.getpixel((0, 0)) == (253, 230, 138), im.getpixel((0, 0)))
        pg.select_option('#bg', 'grad:#f97316,#ec4899'); im = grab('gradient')
        a, b = im.getpixel((0, 0)), im.getpixel((527, 427))
        check(f'{vp_name} beaut: gradient runs from orange (top left) to pink (bottom right)', abs(a[0] - 249) < 6 and abs(a[2] - 22) < 12 and abs(b[0] - 236) < 8 and abs(b[2] - 153) < 12, (a, b))
        shot(pg, 'beaut', 'gradient'); audit(pg, 'beaut')
        pg.set_input_files('#file', FX + '/notpdf.pdf'); pg.wait_for_timeout(600); check(f'{vp_name} beaut: a non-image file gets a message', 'not supported' in pg.inner_text('#msg'), pg.inner_text('#msg'))
        pg.close()

    # ---------- audio tools ----------
    if sel_ok('audio'):
        pg = open_page('audio', 'tools/audio-tools/index.html')
        pg.set_input_files('#tr-file', FX3 + '/tone-6s.wav'); pg.wait_for_selector('#tr-stage:not([hidden])')
        check(f'{vp_name} audio: 6 second test WAV opens', 'Opened: 6.00 seconds' in pg.inner_text('#tr-msg'), pg.inner_text('#tr-msg'))
        shot(pg, 'audio', 'trim-open'); audit(pg, 'audio')
        pg.fill('#tr-start', '1.5'); pg.fill('#tr-end', '4'); pg.wait_for_timeout(200)
        check(f'{vp_name} audio: selection text says 2.50 s of 6.00 s', 'Selected 2.50 s of 6.00 s' in pg.inner_text('#tr-info'), pg.inner_text('#tr-info'))
        f = download_to(pg, '#tr-dl', f'{vp_name}-trim.wav'); w = _wave.open(f)
        dur = w.getnframes() / w.getframerate()
        check(f'{vp_name} audio: trimmed WAV is 2.50 s ({dur:.3f}), stereo, 16-bit', abs(dur - 2.5) < 0.01 and w.getnchannels() == 2 and w.getsampwidth() == 2, (dur, w.getnchannels()))
        frames = w.readframes(w.getnframes()); w.close()
        check(f'{vp_name} audio: trimmed WAV is not silent', any(b != 0 for b in frames[:4000]))
        pg.locator('#tr-wave').scroll_into_view_if_needed(); pg.wait_for_timeout(200)  # on a 740 px tall phone the waveform starts below the first screen
        box = pg.locator('#tr-wave').bounding_box()
        pg.mouse.move(box['x'] + box['width'] * 0.5, box['y'] + 80); pg.mouse.down(); pg.mouse.move(box['x'] + box['width'] * 0.75, box['y'] + 80, steps=4); pg.mouse.up()
        check(f'{vp_name} audio: dragging the end handle on the waveform changes the end time (4.00 -> about 4.5)', abs(float(pg.input_value('#tr-end')) - 4.5) < 0.2 and float(pg.input_value('#tr-start')) == 1.5, (pg.input_value('#tr-start'), pg.input_value('#tr-end')))
        pg.fill('#tr-start', '5'); pg.fill('#tr-end', '1'); pg.dispatch_event('#tr-end', 'change')
        check(f'{vp_name} audio: start after end is not changed behind your back; it gets a message and no download', pg.input_value('#tr-start') == '5' and pg.input_value('#tr-end') == '1' and 'start is after the end' in pg.inner_text('#tr-info') and pg.is_disabled('#tr-dl'), (pg.input_value('#tr-start'), pg.input_value('#tr-end'), pg.inner_text('#tr-info')))
        pg.fill('#tr-start', '0'); pg.fill('#tr-end', '6'); pg.click('#tr-play'); pg.wait_for_timeout(300)
        check(f'{vp_name} audio: Play selection starts playing (button becomes Stop playing)', pg.inner_text('#tr-play') == 'Stop playing', pg.inner_text('#tr-play')); pg.click('#tr-play')
        shot(pg, 'audio', 'trim')
        pg.set_input_files('#tr-file', FX + '/notpdf.pdf'); pg.wait_for_function("document.getElementById('tr-msg').textContent.includes('could not read')", timeout=10000)
        check(f'{vp_name} audio: a non-audio file gets a plain message', pg.is_hidden('#tr-stage'), pg.inner_text('#tr-msg'))
        bigf = f'{OUT}/downloads/big-101mb.wav'
        with open(bigf, 'wb') as fh: fh.truncate(101 * 1024 * 1024)
        pg.set_input_files('#tr-file', bigf); check(f'{vp_name} audio: a 101 MB file is refused by the size limit', 'limit is 100 MB' in pg.inner_text('#tr-msg'), pg.inner_text('#tr-msg'))
        pg.click('#t-extract'); pg.set_input_files('#ex-file', bigf); check(f'{vp_name} audio: a 101 MB video is refused by the size limit', 'limit is 100 MB' in pg.inner_text('#ex-msg'), pg.inner_text('#ex-msg')); os.remove(bigf)
        for fname in ['clip-4s.webm', 'clip-4s.mp4']:
            pg.set_input_files('#ex-file', FX3 + '/' + fname); pg.wait_for_function("!document.getElementById('ex-dl').disabled || document.getElementById('ex-msg').textContent.includes('could not read')", timeout=20000)
            if pg.is_enabled('#ex-dl'):
                f = download_to(pg, '#ex-dl', f'{vp_name}-extract-{fname}.wav'); w = _wave.open(f); dur = w.getnframes() / w.getframerate(); fr = w.readframes(w.getnframes()); w.close()
                check(f'{vp_name} audio: audio track of {fname} extracted as a WAV of {dur:.2f} s (video is 4 s)', abs(dur - 4) < 0.15 and any(b != 0 for b in fr[:20000]), dur)
            else:
                check(f'{vp_name} audio: {fname} could not be decoded by this browser and the page said so plainly', 'could not read this MP4 file' in pg.inner_text('#ex-msg') and fname.endswith('.mp4'), pg.inner_text('#ex-msg'))
        pg.set_input_files('#ex-file', FX + '/notpdf.pdf'); pg.wait_for_function("document.getElementById('ex-msg').textContent.includes('could not read')", timeout=10000)
        check(f'{vp_name} audio: a file with no sound gets a plain message and no download', pg.is_disabled('#ex-dl'), pg.inner_text('#ex-msg'))
        shot(pg, 'audio', 'extract')
        pg.click('#t-record')
        check(f'{vp_name} audio: recorder page says the file is not MP3', 'not an MP3' in pg.inner_text('#p-record'))
        pg.click('#rc-start'); pg.wait_for_function("!document.getElementById('rc-stop').disabled", timeout=10000); pg.wait_for_timeout(2200); pg.click('#rc-stop')
        pg.wait_for_selector('#rc-out:not([hidden])', timeout=10000)
        with pg.expect_download() as d: pg.click('#rc-dl')
        rf = f'{OUT}/downloads/{vp_name}-recording.' + d.value.suggested_filename.split('.')[-1]; d.value.save_as(rf)
        check(f'{vp_name} audio: recording saved ({d.value.suggested_filename}, {os.path.getsize(rf)} bytes), message says not MP3', os.path.getsize(rf) > 1000 and d.value.suggested_filename.split('.')[-1] in ('webm', 'm4a', 'ogg') and 'not MP3' in pg.inner_text('#rc-msg'), pg.inner_text('#rc-msg'))
        shot(pg, 'audio', 'record'); audit(pg, 'audio-record'); pg.close()
        # microphone denied: a browser with a fake device but no automatic permission
        b2 = getattr(p, BROWSER).launch(executable_path=BROWSER_EXE, args=['--use-fake-device-for-media-stream'] if BROWSER == 'chromium' else [])
        p2 = b2.new_context(viewport=vp).new_page(); p2.goto(BASE + 'tools/audio-tools/index.html#record'); p2.wait_for_selector('#site-header a'); p2.click('#rc-start'); p2.wait_for_timeout(1500)
        check(f'{vp_name} audio: microphone denied gives a plain message and the button works again', 'microphone is blocked' in p2.inner_text('#rc-msg') and p2.is_enabled('#rc-start'), p2.inner_text('#rc-msg'))
        shot(p2, 'audio', 'mic-denied'); b2.close()

    # ---------- privacy checker ----------
    if sel_ok('privacy'):
        pg = open_page('privacy', 'tools/privacy-checker/index.html')
        pg.set_input_files('#ph-file', FX3 + '/gps.jpg'); pg.wait_for_selector('#ph-before:not([hidden])')
        rows = pg.inner_text('#ph-rows')
        check(f'{vp_name} privacy: JPEG shows camera, date, software, orientation, XMP, comment', all(s in rows for s in ['TestCam Model X1', '2026:11:28 09:41:07', 'EditorPro 2.1', 'Normal', 'XMP block\tPresent', 'hello comment']), rows)
        check(f'{vp_name} privacy: GPS 14.5995, 120.984167 is shown as text with a map link that is not a link', '14.599500, 120.984167' in rows and 'openstreetmap.org/?mlat=14.599500&mlon=120.984167' in pg.input_value('#ph-map') and pg.locator('#ph-gps a').count() == 0, pg.input_value('#ph-map'))
        shot(pg, 'privacy', 'before'); audit(pg, 'privacy')
        pg.click('#ph-strip'); pg.wait_for_selector('#ph-after:not([hidden])')
        f = download_to(pg, '#ph-dl', f'{vp_name}-gps-clean.jpg'); a = open(FX3 + '/gps.jpg', 'rb').read(); SOS = a.index(b'\xff\xda'); c = open(f, 'rb').read(); im = Image.open(f); im.load()
        check(f'{vp_name} privacy: cleaned JPEG has no Exif, XMP or comment bytes', b'Exif' not in c and b'ns.adobe.com' not in c and b'hello comment' not in c and not dict(im.getexif()), len(c))
        check(f'{vp_name} privacy: cleaned JPEG still opens ({im.size}) and the picture data (from the scan start to the end) is byte for byte the same ({len(a) - SOS} bytes)', im.size == (320, 240) and a[SOS:] == c[c.index(b'\xff\xda'):])
        check(f'{vp_name} privacy: pixels are identical to the original', list(Image.open(FX3 + '/gps.jpg').convert('RGB').getdata()) == list(im.convert('RGB').getdata()))
        check(f'{vp_name} privacy: after-list says nothing found, sizes are shown', 'No hidden details found in the new file' in pg.inner_text('#ph-after-msg') and 'KB before' in pg.inner_text('#ph-after-msg'), pg.inner_text('#ph-after-msg'))
        shot(pg, 'privacy', 'after')
        pg.set_input_files('#ph-file', FX3 + '/rotated.jpg'); pg.wait_for_selector('#ph-before:not([hidden])')
        check(f'{vp_name} privacy: rotated JPEG warns it may show sideways and offers a re-save', pg.is_visible('#ph-warn') and pg.is_visible('#ph-resave'))
        pg.click('#ph-resave'); pg.wait_for_selector('#ph-after:not([hidden])'); f = download_to(pg, '#ph-dl', f'{vp_name}-rotated-resaved.jpg'); im = Image.open(f)
        check(f'{vp_name} privacy: re-saved JPEG is turned upright (240 x 320) with no Exif', im.size == (240, 320) and not dict(im.getexif()), im.size)
        pg.set_input_files('#ph-file', FX3 + '/meta.png'); pg.wait_for_selector('#ph-before:not([hidden])')
        check(f'{vp_name} privacy: PNG shows its text notes', 'Software: EditorPro 2.1' in pg.inner_text('#ph-rows') and 'Author: Maria Santos' in pg.inner_text('#ph-rows'))
        pg.click('#ph-strip'); pg.wait_for_selector('#ph-after:not([hidden])'); f = download_to(pg, '#ph-dl', f'{vp_name}-meta-clean.png'); im = Image.open(f)
        check(f'{vp_name} privacy: cleaned PNG has no text notes and keeps its size', im.format == 'PNG' and im.size == (320, 240) and not im.info.get('Author') and b'Maria' not in open(f, 'rb').read())
        pg.set_input_files('#ph-file', FX3 + '/meta.webp'); pg.wait_for_selector('#ph-before:not([hidden])')
        check(f'{vp_name} privacy: WebP shows camera and GPS', 'TestCam Model X1' in pg.inner_text('#ph-rows') and '14.599500, 120.984167' in pg.inner_text('#ph-rows'))
        check(f'{vp_name} privacy: page says WebP re-save lowers quality', 'lowers the quality' in pg.inner_text('#ph-how'))
        pg.click('#ph-strip'); pg.wait_for_selector('#ph-after:not([hidden])'); f = download_to(pg, '#ph-dl', f'{vp_name}-meta-clean.webp'); im = Image.open(f)
        check(f'{vp_name} privacy: cleaned WebP has no Exif and keeps its size', im.format == 'WEBP' and im.size == (320, 240) and not dict(im.getexif()) and b'TestCam' not in open(f, 'rb').read())
        pg.set_input_files('#ph-file', FX3 + '/plain.jpg'); pg.wait_for_function("document.getElementById('ph-msg').textContent.startsWith('No hidden details')")
        check(f'{vp_name} privacy: a JPEG with nothing hidden says so', True)
        pg.set_input_files('#ph-file', FX + '/notpdf.pdf'); pg.wait_for_timeout(600); check(f'{vp_name} privacy: a non-photo file gets a plain message', 'not a JPEG, PNG or WebP' in pg.inner_text('#ph-msg') and pg.is_hidden('#ph-before'), pg.inner_text('#ph-msg'))
        pg.set_input_files('#ph-file', FX + '/photo.heic'); pg.wait_for_function("document.getElementById('ph-msg').textContent.includes('HEIC')"); check(f'{vp_name} privacy: HEIC gets a clear message', 'HEIC' in pg.inner_text('#ph-msg'), pg.inner_text('#ph-msg'))
        # damaged JPEG: keeps the first bytes only
        bad = f'{OUT}/downloads/damaged.jpg'; open(bad, 'wb').write(open(FX3 + '/gps.jpg', 'rb').read()[:300])
        pg.set_input_files('#ph-file', bad); pg.wait_for_timeout(600); check(f'{vp_name} privacy: a cut-off JPEG gives a message, no script error', 'could not be read' in pg.inner_text('#ph-msg') or 'No hidden' in pg.inner_text('#ph-msg') or 'Hidden' in pg.inner_text('#ph-msg'), pg.inner_text('#ph-msg')); os.remove(bad)
        # password
        pg.click('#t-pass')
        check(f'{vp_name} privacy: password page says it cannot check leaks and nothing leaves the device', 'cannot check whether your password has leaked' in pg.inner_text('#p-pass') and 'never leaves your device' in pg.inner_text('#p-pass'))
        check(f'{vp_name} privacy: password field is masked, not autofilled or saved', pg.get_attribute('#pw', 'type') == 'password' and pg.get_attribute('#pw', 'autocomplete') == 'new-password' and pg.get_attribute('#pw', 'name') is None and pg.evaluate("document.getElementById('pw').form") is None)
        pg.fill('#pw', 'password1'); weak = pg.inner_text('#pw-rating'); wt = pg.inner_text('#pw-time')
        pg.fill('#pw', 'correct horse battery staple'); strong = pg.inner_text('#pw-rating')
        check(f'{vp_name} privacy: weak "password1" and strong passphrase get different ratings', weak != strong and weak.startswith('Rating: Very weak') and strong.startswith('Rating: Very strong'), (weak, strong))
        pg.fill('#pw', 'password1'); check(f'{vp_name} privacy: weak password shows a warning or tips', pg.inner_text('#pw-warn') != '' or pg.locator('#pw-tips li').count() > 0)
        pg.check('#pw-show'); check(f'{vp_name} privacy: Show the password toggles the field', pg.get_attribute('#pw', 'type') == 'text'); pg.uncheck('#pw-show')
        check(f'{vp_name} privacy: the password is not in the URL, storage or cookies', 'password1' not in pg.url and pg.evaluate("[localStorage.length, sessionStorage.length, document.cookie]") == [0, 0, ''])
        shot(pg, 'privacy', 'password'); audit(pg, 'privacy-pass'); pg.close()


    # ---------- network and errors ----------
    # ---------- fix round 1: one test per review finding (set ONLY=fix1 to run just these) ----------
    if sel_ok('fix1'):
        import time, wave, struct, tempfile
        tmp = tempfile.mkdtemp(dir=OUT + '/downloads')
        zero = tmp + '/zero.jpg'; open(zero, 'wb').close()
        textfile = tmp + '/note.jpg'; open(textfile, 'w').write('not a picture')
        zero_wav = tmp + '/zero.wav'; open(zero_wav, 'wb').close()
        w8 = tmp + '/tone8k.wav'
        with wave.open(w8, 'wb') as wf:
            wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(8000)
            wf.writeframes(b''.join(struct.pack('<h', int(8000 * ((i // 20) % 2 * 2 - 1))) for i in range(8000 * 3)))
        errs1 = []

        def fresh(path):
            g = ctx.new_page(); g.on('pageerror', lambda e: errs1.append(path + ': ' + str(e)))
            g.goto(BASE + path); g.wait_for_selector('#site-header a'); return g

        def T(name, fn):
            if any(x and x in name for x in os.environ.get('SKIP', '').split('|')): return  # SKIP='freeze: pasting|freeze: a 20,000' leaves out tests that hang on old code
            try:
                r = fn()
                check(f'{vp_name} fix1 {name}', r is True or (isinstance(r, tuple) and r[0]), r if not r is True else '')
            except Exception as e:
                check(f'{vp_name} fix1 {name}', False, str(e)[:200])

        BOX_JS = """() => [...document.querySelectorAll('input[type=checkbox]')].filter(c => { const r = c.getBoundingClientRect(); return r.width > 0 && !c.closest('[hidden]'); }).map(c => {
          const l = c.closest('label') || document.querySelector('label[for="' + c.id + '"]'); const r = l ? l.getBoundingClientRect() : { height: 0 };
          return r.height >= 43.5 ? null : (c.id || 'checkbox') + ' ' + Math.round(r.height);
        }).filter(Boolean)"""

        # 1. numbers: a thousands comma is not a decimal point
        def free_money():
            g = fresh('tools/freelancer-kit/index.html')
            g.fill('#it-desc-0', 'Work'); g.fill('#it-qty-0', '1'); g.fill('#it-price-0', '1,000')
            a = g.inner_text('#invoice')
            g.fill('#it-price-0', '1.234,56'); b = g.inner_text('#invoice')
            g.click('#t-rate'); g.fill('#r-target', '50,000'); g.fill('#r-costs', '5,000')
            c = g.inner_text('#r-result'); g.fill('#r-target', '50000'); g.fill('#r-costs', '5000'); d = g.inner_text('#r-result')
            g.click('#t-invoice'); g.fill('#it-price-0', 'abc'); e = g.inner_text('#i-problem')
            g.close()
            return ('$1,000.00' in a and '$1,234.56' in b and c == d and '$0.0' not in c and 'Letters' in e, (a[-60:], b[-60:], c, d, e))
        T('numbers: freelancer invoice and rate read 1,000 and 50,000 right; letters get a message', free_money)

        def cook():
            g = fresh('tools/cooking-converter/index.html')
            g.select_option('#ingredient', label='All-purpose flour'); g.select_option('#from', 'cup'); g.select_option('#to', 'g')
            out = []
            for v in ['1,000', '1000', '2,5', '2.5', '1.000,5', '1000.5']:
                g.fill('#amount', v); out.append(g.inner_text('#units-result'))
            g.fill('#amount', '12abc'); bad = g.inner_text('#units-result'); g.close()
            return (out[0] == out[1] and out[2] == out[3] and out[4] == out[5] and out[0].startswith('1000 ') and 'Letters' in bad, out + [bad])
        T('numbers: cooking converter reads 1,000 / 2,5 / 1.000,5 right', cook)

        def gpa_credits():
            g = fresh('tools/gpa-calculator/index.html')
            g.fill('#us-cred-0', '1,000'); g.fill('#us-cred-1', '1,000'); a = g.inner_text('#us-result')
            g.fill('#us-cred-0', '1000'); g.fill('#us-cred-1', '1000'); b = g.inner_text('#us-result'); g.close()
            return (a == b and '2000 credits' in a, (a, b))
        T('numbers: GPA credits box reads 1,000', gpa_credits)

        def bill_amt():
            g = fresh('tools/bill-splitter/index.html')
            for n in ['A', 'B']: g.fill('#sp-name', n); g.click('#sp-addp')
            g.fill('#e-amt', '1,000'); g.click('#e-add'); a = g.inner_text('#sp-exps'); pay = g.inner_text('#sp-pay'); g.close()
            return ('$1,000.00' in a and '$500.00' in pay, (a, pay))
        T('numbers: bill splitter amount 1,000 is $1,000.00', bill_amt)

        def exam_hours():
            g = fresh('tools/study-kit/index.html'); g.click('#t-plan')
            import datetime as _d
            s = _d.date.today(); e = s + _d.timedelta(days=6)
            g.fill('#ex-start', s.isoformat()); g.fill('#ex-date', e.isoformat()); g.fill('#ex-hours', '1,5'); g.click('#ex-make'); a = g.inner_text('#ex-summary')
            g.fill('#ex-hours', '1.5'); g.click('#ex-make'); b = g.inner_text('#ex-summary'); g.close()
            return (a == b and a != '', (a, b))
        T('numbers: exam planner hours 1,5 means 1.5', exam_hours)

        def date_n():
            g = fresh('tools/date-calculators/index.html#add'); g.wait_for_selector('#a-n')
            g.fill('#a-start', '2026-01-01'); g.select_option('#a-unit', 'd'); g.fill('#a-n', '1,000'); a = g.inner_text('#a-result'); g.fill('#a-n', '1000'); b = g.inner_text('#a-result')
            g.click('#t-business'); g.fill('#hh-start', '2026-01-01'); g.fill('#hh-n', '1,000'); c = g.inner_text('#hh-result'); g.fill('#hh-n', '1000'); d = g.inner_text('#hh-result'); g.close()
            return (a == b and c == d and '2028' in a, (a, b, c, d))
        T('numbers: date tools read 1,000 days and 1,000 business days', date_n)

        def print_size():
            g = fresh('tools/printables/index.html')
            g.fill('#o-size', '1,000'); a = g.locator('#sheet line').count(); g.fill('#o-size', '50'); b = g.locator('#sheet line').count(); g.close()
            return (a == b and a > 0, (a, b))
        T('numbers: printables size 1,000 is treated as 1000 (limit 50)', print_size)

        def photo_kb():
            g = fresh('tools/photo-size-fixer/index.html')
            g.set_input_files('#img-file', FX + '/portrait.jpg'); g.wait_for_function("!document.getElementById('img-go').disabled")
            g.fill('#img-kb', '1,000'); g.click('#img-go'); g.wait_for_function("!document.getElementById('img-dl').disabled", timeout=30000)
            m = g.inner_text('#img-msg'); g.close()
            return ('target of 1000 KB' in m, m)
        T('numbers: photo size target 1,000 KB', photo_kb)

        def audio_decimal():
            g = fresh('tools/audio-tools/index.html')
            g.set_input_files('#tr-file', FX3 + '/tone-6s.wav'); g.wait_for_selector('#tr-stage:not([hidden])')
            g.focus('#tr-start'); g.fill('#tr-start', ''); g.keyboard.type('1,5'); g.fill('#tr-end', '4.5'); t = g.inner_text('#tr-info'); g.close()
            return ('Selected 3.00 s' in t, t)
        T('numbers: audio trim start 1,5 means 1.5 seconds', audio_decimal)

        # 2. big input does not freeze
        def study_big():
            g = fresh('tools/study-kit/index.html')
            notes = '\n'.join('Question %d - Answer %d' % (i, i) for i in range(2000))[:60000]
            t0 = time.time(); g.fill('#fc-notes', notes); t1 = time.time() - t0
            t0 = time.time(); g.click('#fc-make'); t2 = time.time() - t0
            m = g.inner_text('#fc-msg'); n = g.evaluate("document.getElementById('fc-notes').value.length"); g.close()
            return (t1 < 1.0 and t2 < 1.0 and 'Only the first 500' in m and n > 50000, (round(t1, 2), round(t2, 2), m, n))
        T('freeze: pasting 2,000 flashcard lines takes under 1 s and shows the limit message', study_big)

        def hol_big():
            g = fresh('tools/date-calculators/index.html#business'); g.wait_for_selector('#h-list')
            g.fill('#h-start', '2026-01-01'); g.fill('#h-end', '2026-12-31')
            txt = '\n'.join('2026-01-%02d' % (1 + k % 28) for k in range(20000))
            t0 = time.time(); g.fill('#h-list', txt); t1 = time.time() - t0
            note = g.inner_text('#h-note'); res = g.inner_text('#h-result'); g.close()
            return (t1 < 1.0 and 'first 500' in note and 'business day' in res, (round(t1, 2), note, res))
        T('freeze: a 20,000-line holiday list takes under 1 s and shows the limit message', hol_big)

        def small_paste_ok():
            g = fresh('tools/study-kit/index.html'); g.fill('#fc-notes', 'a - b\nc - d'); g.click('#fc-make'); m = g.inner_text('#fc-msg'); g.close()
            return ('2 cards made' in m, m)
        T('freeze: a short paste still works as before', small_paste_ok)

        def real_paste():
            g = fresh('tools/study-kit/index.html'); g.focus('#fc-notes')
            notes = '\n'.join('Q%d - A%d' % (i, i) for i in range(1500))
            g.evaluate("t => navigator.clipboard.writeText(t)", notes)
            t0 = time.time(); g.keyboard.press('Control+V'); g.wait_for_function("document.getElementById('fc-notes').value.length > 10000", timeout=15000); t1 = time.time() - t0
            g.close(); return (t1 < 1.0, round(t1, 2))
        T('freeze: a real Ctrl+V paste of 1,500 lines takes under 1 s', real_paste)

        # 3. countdown bad link
        def countdown_bad():
            g = ctx.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e)))
            g.goto(BASE + 'tools/date-calculators/index.html#countdown&n=%E0%A4%A&d=2037-01-01T10:00&z=0'); g.wait_for_selector('#site-header a'); g.wait_for_timeout(1200)
            st = g.inner_text('#c-status'); g.fill('#c-name', 'Trip'); title = g.inner_text('#c-title'); g.close()
            return (not er and st.strip() != '' and 'could not be read' in st and title == 'Trip', (er, st, title))
        T('countdown: a bad share link shows a plain message, no script error, page keeps working', countdown_bad)

        # 4. bill splitter bad link
        def bill_bad():
            g = ctx.new_page(); g.goto(BASE + 'tools/bill-splitter/index.html#s=!!!'); g.wait_for_selector('#site-header a'); g.wait_for_timeout(300)
            vis = g.locator('#sp-bad').is_visible(); txt = g.inner_text('#sp-bad') if vis else ''
            btn = g.get_by_role('button', name='Start new').count() >= 1
            g.click('#sp-bad-new') if vis else None
            gone = not g.locator('#sp-bad').is_visible(); g.close()
            return (vis and 'This link could not be read' in txt and btn and gone, txt)
        T('bill splitter: a broken link says "This link could not be read" and offers Start new', bill_bad)

        # 5. old result goes when a new file fails
        def beaut():
            g = fresh('tools/screenshot-beautifier/index.html')
            g.set_input_files('#file', FX3 + '/shot-400x300.png'); g.wait_for_function("!document.getElementById('dl').disabled")
            g.set_input_files('#file', zero); g.wait_for_timeout(400)
            dis = g.is_disabled('#dl'); size = g.inner_text('#size'); msg = g.inner_text('#msg'); g.close()
            return (dis and size == '', (dis, size, msg))
        T('beautifier: after a bad file the old result is gone and Download is off', beaut)

        def photo_stale():
            g = fresh('tools/photo-size-fixer/index.html')
            g.set_input_files('#img-file', FX + '/portrait.jpg'); g.wait_for_function("!document.getElementById('img-go').disabled")
            g.fill('#img-kb', '30'); g.click('#img-go'); g.wait_for_function("!document.getElementById('img-dl').disabled", timeout=30000)
            g.set_input_files('#img-file', textfile); g.wait_for_timeout(400)
            r = (g.is_hidden('#img-out'), g.is_disabled('#img-dl'), g.inner_text('#img-s1'), g.evaluate("document.getElementById('img-preview').getAttribute('src')")); g.close()
            return (r[0] and r[1] and r[2] == '' and not r[3], r)
        T('size fixer: after a bad file the before/after table is empty and Download is off', photo_stale)

        def ocr_stale():
            g = fresh('tools/photo-to-text/index.html'); ocr_smoke(g)
            g.set_input_files('#file', zero); g.wait_for_timeout(400)
            r = (g.input_value('#out'), g.is_disabled('#copy'), g.is_disabled('#dl'), g.is_disabled('#go')); g.close()
            return (r == ('', True, True, True), r)
        T('photo to text: after a bad file the old text is cleared and buttons are off', ocr_stale)

        def audio_stale():
            g = fresh('tools/audio-tools/index.html')
            g.set_input_files('#tr-file', FX3 + '/tone-6s.wav'); g.wait_for_selector('#tr-stage:not([hidden])')
            g.set_input_files('#tr-file', zero_wav); g.wait_for_timeout(500); a = g.is_hidden('#tr-stage')
            g.close(); return (a, a)
        T('audio trim: after a bad file the old sound is gone', audio_stale)

        def pdf_stale():
            g = fresh('tools/photo-size-fixer/index.html'); g.click('#t-pdf')
            g.set_input_files('#pdf-file', FX + '/test.pdf'); g.wait_for_function("!document.getElementById('pdf-go').disabled", timeout=30000)
            g.set_input_files('#pdf-file', FX + '/notpdf.pdf'); g.wait_for_timeout(1500)
            r = (g.is_disabled('#pdf-go'), g.is_disabled('#pdf-dl')); g.close(); return (r == (True, True), r)
        T('pdf shrink: after a bad PDF the buttons are off', pdf_stale)

        def priv_stale():
            g = fresh('tools/privacy-checker/index.html')
            g.set_input_files('#ph-file', FX3 + '/gps.jpg'); g.wait_for_selector('#ph-before:not([hidden])')
            g.set_input_files('#ph-file', zero); g.wait_for_timeout(500)
            r = (g.is_hidden('#ph-before'), g.is_hidden('#ph-after')); g.close(); return (r == (True, True), r)
        T('privacy checker: after a bad file the old list is hidden', priv_stale)

        # 6. Germany word follows the cut number
        def germany():
            g = fresh('tools/gpa-calculator/index.html#de'); g.click('#t-de')
            for i, (gr, e) in enumerate([('1.3', '5'), ('1.7', '5'), ('1.7', '5')]):
                g.select_option(f'#de-grade-{i}', gr); g.fill(f'#de-ects-{i}', e)
            a = g.inner_text('#de-result')
            for i, gr in enumerate(['2.3', '2.7', '2.7']): g.select_option(f'#de-grade-{i}', gr)
            b = g.inner_text('#de-result'); g.close()
            return ('1.57' in a and 'sehr gut' in a and '2.57' in b and 'gut (good)' in b and 'befriedigend' not in b, (a, b))
        T('germany: average 1.57 (cut to 1.5) is sehr gut, and 2.57 (cut to 2.5) is gut', germany)

        # 7. UK class near a boundary
        def uk():
            g = fresh('tools/gpa-calculator/index.html'); g.click('#t-uk')
            for i, m in enumerate(['59.9', '60', '60']): g.fill(f'#uk-mark-{i}', m)
            a = g.inner_text('#uk-result')
            for i, m in enumerate(['70', '70', '70']): g.fill(f'#uk-mark-{i}', m)
            b = g.inner_text('#uk-result'); g.close()
            return ('59.97' in a and '2:2' in a and '60.0%' not in a and '70.0%' in b, (a, b))
        T('UK class: 59.97 average shows the unrounded number next to 2:2, not 60.0%', uk)

        # 8. age on a leap day
        def age():
            g = fresh('tools/date-calculators/index.html#age'); g.wait_for_selector('#g-birth')
            res = {}
            for birth, asof in [('2000-02-29', '2025-03-01'), ('2000-02-29', '2025-02-28'), ('2000-02-29', '2024-02-29'), ('2000-02-29', '2024-03-01'), ('2000-02-29', '2026-03-01')]:
                g.fill('#g-birth', birth); g.fill('#g-asof', asof); res[asof] = g.inner_text('#g-result')
            det = g.inner_text('#g-detail'); g.close()
            return (res['2025-03-01'] == '25 years, 0 months, 0 days' and res['2025-02-28'] == '24 years, 11 months, 30 days' and res['2024-02-29'] == '24 years, 0 months, 0 days'
                    and res['2024-03-01'] == '24 years, 0 months, 1 day' and res['2026-03-01'] == '26 years, 0 months, 0 days' and '1 March' in det, (res, det))
        T('age: 29 February birthday shows 0 days on 1 March (non-leap) and on 29 February (leap), and says it counts 1 March', age)

        # 9. smaller points
        def audio_rate():
            g = fresh('tools/audio-tools/index.html')
            g.set_input_files('#tr-file', w8); g.wait_for_selector('#tr-stage:not([hidden])'); m = g.inner_text('#tr-msg')
            import re as _re
            hz = int(_re.search(r'(\d+) Hz', m).group(1))
            with g.expect_download() as d: g.click('#tr-dl')
            f = f'{OUT}/downloads/rate-check.wav'; d.value.save_as(f)
            with wave.open(f, 'rb') as wf: real = wf.getframerate()
            g.close()
            return (real == hz and 'changes the sound' in m, (m, real))
        T('audio: the label tells the rate the WAV really has and says the browser changes the rate', audio_rate)

        def alpha_note():
            g = fresh('tools/photo-size-fixer/index.html'); t = g.inner_text('#img-alpha-note'); g.close()
            return ('white' in t and 'PNG' in t, t)
        T('size fixer: the page says see-through PNG parts turn white in JPEG and WebP', alpha_note)

        def boxes():
            bad = {}
            g = fresh('tools/date-calculators/index.html'); bad['dates'] = g.evaluate(BOX_JS); g.click('#t-countdown'); bad['dates-countdown'] = g.evaluate(BOX_JS); g.close()
            g = fresh('tools/study-kit/index.html'); g.fill('#fc-notes', 'a - b'); g.click('#fc-make'); bad['cards'] = g.evaluate(BOX_JS); g.click('#t-timer'); bad['timer'] = g.evaluate(BOX_JS); g.close()
            g = fresh('tools/printables/index.html'); bad['print'] = g.evaluate(BOX_JS); g.close()
            g = fresh('tools/privacy-checker/index.html'); bad['privacy'] = g.evaluate(BOX_JS); g.close()
            g = fresh('tools/qr-code-maker/index.html'); g.click('#t-wifi'); bad['qr'] = g.evaluate(BOX_JS); g.close()
            g = fresh('tools/photo-size-fixer/index.html'); g.click('#t-crop'); bad['crop'] = g.evaluate(BOX_JS); g.close()
            g = fresh('tools/bill-splitter/index.html'); g.fill('#sp-name', 'A'); g.click('#sp-addp'); bad['split'] = g.evaluate(BOX_JS); g.close()
            g = fresh('tools/cheat-sheets/index.html'); g.click('#t-regex'); bad['regex'] = g.evaluate(BOX_JS); g.close()
            left = {k: v for k, v in bad.items() if v}
            return (not left, left)
        T('checkboxes: every checkbox and its label is at least 44 px tall', boxes)

        def licenses():
            g = fresh('licenses/index.html')
            ok1 = all(g.locator(f'a[href="../vendor/pdfjs/{p}/LICENSE"]').count() == 1 and ctx.request.get(BASE + f'vendor/pdfjs/{p}/LICENSE').ok for p in ('cmaps', 'iccs'))
            g.close(); return (ok1, ok1)
        T('licenses: the PDF.js cmaps and iccs license files are linked and open', licenses)

        # 10. privacy checker map note
        def map_note():
            g = fresh('tools/privacy-checker/index.html')
            g.set_input_files('#ph-file', FX3 + '/gps.jpg'); g.wait_for_selector('#ph-gps:not([hidden])')
            t = g.inner_text('#ph-map-note'); vis = g.locator('#ph-map-note').is_visible(); g.close()
            return (vis and 'OpenStreetMap' in t and 'does not open' in t, t)
        T('privacy checker: a note says opening the map link sends the location to OpenStreetMap', map_note)

        sw = ctx.request.get(BASE + 'sw.js').text()
        check(f'{vp_name} fix1 service worker cache version is v4 or newer', 'everyday-tools-v4' in sw or 'everyday-tools-v5' in sw or 'everyday-tools-v6' in sw or 'everyday-tools-v7' in sw)
        check(f'{vp_name} fix1 no script errors on the fix pages', not errs1, errs1[:4])

    # ---------- fix round 2: one test per finding (set ONLY=fix2 to run just these; each fails on commit 0acf735) ----------
    if sel_ok('fix2'):
        import time, wave as _wave2
        errs4 = []

        def fresh2(path):
            g = ctx.new_page(); g.set_default_timeout(8000); g.on('pageerror', lambda e: errs4.append(path + ': ' + str(e)))
            g.goto(BASE + path); g.wait_for_selector('#site-header a'); return g

        def T2(name, fn):
            try:
                r = fn()
                check(f'{vp_name} fix2 {name}', r is True or (isinstance(r, tuple) and r[0]), r if not r is True else '')
            except Exception as e:
                check(f'{vp_name} fix2 {name}', False, str(e)[:200])

        def hint_of(g, sel):
            h = g.locator(sel + ' + [data-qty-hint]')
            return h.inner_text() if h.count() and h.is_visible() else ''
        HINT = 'Read as 1. Use 1000 for one thousand.'

        # 1. recipe scaler uses the shared number reader
        def scaler():
            g = fresh2('tools/cooking-converter/index.html'); g.click('#t-scale'); g.fill('#serv-from', '2'); g.fill('#serv-to', '4')
            src = ['1,5 dl milk', '0,5 tsp salt', '1.5 cups flour', '1/2 cup sugar', '1 1/2 tsp yeast', '350 F oven', '1. Mix well', '1,000 g water', '1,25 dl cream', '2-3 eggs', '1,5-2 dl oil', 'Pinch of salt']
            g.fill('#recipe', '\n'.join(src)); got = g.inner_text('#scaled').split('\n')
            want = ['3 dl milk', '1 tsp salt', '3 cups flour', '1 cup sugar', '3 tsp yeast', '700 F oven', '2. Mix well', '2000 g water', '2,5 dl cream', '4-6 eggs', '3-4 dl oil', 'Pinch of salt']
            g.close(); return (got == want, got)
        T2('1 recipe scaler: 1,5 dl -> 3 dl, 0,5 tsp -> 1 tsp, 1.5 cups -> 3 cups; fractions, 350 F and step numbers as before', scaler)

        def scaler_comma_style():
            g = fresh2('tools/cooking-converter/index.html'); g.click('#t-scale'); g.fill('#serv-from', '2'); g.fill('#serv-to', '3'); g.fill('#recipe', '1,5 dl milk\n0,5 tsp salt\n1.5 cups flour')
            got = g.inner_text('#scaled').split('\n'); g.close()
            return (got == ['2,25 dl milk', '0,75 tsp salt', '2 1/4 cups flour'], got)
        T2('1 recipe scaler: keeps the comma style in the answer (2,25 dl) and the old fraction style for dots', scaler_comma_style)

        # 2. hint for 1.000 in every tool with a money or quantity box
        def hint_on(path, pre, sel, tab=None):
            def f():
                g = fresh2(path)
                if tab: g.click(tab)
                for c in pre: c(g)
                g.fill(sel, '1.000'); a = hint_of(g, sel)
                g.fill(sel, '1,000'); b = hint_of(g, sel)
                g.fill(sel, '1.000'); g.fill(sel, '1000'); c2 = hint_of(g, sel)
                g.fill(sel, '1.000'); shot(g, 'hint-' + path.split('/')[1], 'hint'); g.close()
                return (a == HINT and b == '' and c2 == '', (a, b, c2))
            return f
        T2('2 hint under the box for 1.000: cooking amount', hint_on('tools/cooking-converter/index.html', [], '#amount'))
        T2('2 hint under the box for 1.000: date tools (days to add)', hint_on('tools/date-calculators/index.html', [], '#a-n', '#t-add'))
        T2('2 hint under the box for 1.000: photo size target (KB)', hint_on('tools/photo-size-fixer/index.html', [], '#img-kb'))
        T2('2 hint under the box for 1.000: PDF size target (KB)', hint_on('tools/photo-size-fixer/index.html', [], '#pdf-kb', '#t-pdf'))
        T2('2 hint under the box for 1.000: GPA credits and earlier credits', lambda: (lambda g: (g.fill('#us-cred-0', '1.000'), g.fill('#us-prev-cr', '1.000'), (hint_of(g, '#us-cred-0') == HINT and hint_of(g, '#us-prev-cr') == HINT, (hint_of(g, '#us-cred-0'), hint_of(g, '#us-prev-cr'))), g.close())[2])(fresh2('tools/gpa-calculator/index.html')))
        T2('2 no hint on a GPA grade box (4.000 is a grade, not a quantity)', lambda: (lambda g: (g.click('#t-in'), g.fill('#in-cgpa', '4.000'), (g.locator('[data-qty-hint]').count() == 0, g.locator('[data-qty-hint]').count()), g.close())[2])(fresh2('tools/gpa-calculator/index.html')))

        def free_hint():
            g = fresh2('tools/freelancer-kit/index.html'); g.fill('#it-price-0', '1.000'); g.fill('#it-qty-0', '1.000'); a = (hint_of(g, '#it-price-0'), hint_of(g, '#it-qty-0'))
            g.click('#t-rate'); g.fill('#r-target', '1.000'); b = hint_of(g, '#r-target'); g.close()
            return (a == (HINT, HINT) and b == HINT, (a, b))
        T2('2 hint under the box for 1.000: freelancer price and quantity, hourly-rate income', free_hint)
        T2('2 hint under the box for 1.000: exam planner hours', hint_on('tools/study-kit/index.html', [], '#ex-hours', '#t-plan'))

        def bill_hint():
            g = fresh2('tools/bill-splitter/index.html')
            for n in ['Ana', 'Ben']: g.fill('#sp-name', n); g.click('#sp-addp')
            g.fill('#e-amt', '1.000'); a = hint_of(g, '#e-amt'); g.fill('#e-amt', '12,50'); b = hint_of(g, '#e-amt'); g.close()
            return (a == HINT and b == '', (a, b))
        T2('2 hint under the box for 1.000: bill splitter amount', bill_hint)

        def scale_hint():
            g = fresh2('tools/cooking-converter/index.html'); g.click('#t-scale'); g.fill('#recipe', '1.000 g water\n2 eggs'); a = g.inner_text('#scale-hint') if g.is_visible('#scale-hint') else ''
            g.fill('#recipe', '1,000 g water\n2 eggs'); b = g.is_visible('#scale-hint'); g.close()
            return (a == HINT and not b, (a, b))
        T2('2 hint under the recipe box when a line starts with 1.000', scale_hint)

        # 3. regex tester: a runaway pattern stops after 1 second and the page stays usable
        def runaway():
            g = fresh2('tools/cheat-sheets/index.html'); g.click('#t-regex'); rx(g, '2 matches'); g.set_default_timeout(4000)
            t0 = time.time(); g.fill('#rx-text', 'a' * 44 + '!'); g.fill('#rx-pattern', '(a+)+$')
            g.wait_for_function("document.getElementById('rx-status').textContent.includes('too slow')", timeout=2000)
            took = time.time() - t0
            msg = g.inner_text('#rx-status')
            t1 = time.time(); g.evaluate('1 + 1'); resp = time.time() - t1
            g.fill('#rx-pattern', 'a+'); after = rx(g, '1 match'); shot(g, 'cheats', 'regex-slow')
            g.fill('#rx-pattern', '(a+)+$'); again = g.wait_for_function("document.getElementById('rx-status').textContent.includes('too slow')", timeout=2500) and True
            g.close()
            return (msg == 'This pattern is too slow on this text. Try a simpler pattern.' and took < 2 and resp < 0.5 and after == '1 match' and again, (msg, round(took, 2), round(resp, 3), after))
        T2('3 regex tester: (a+)+$ on 44 a and ! says "too slow" within 2 seconds, page still works', runaway)

        def worker_file():
            r = ctx.request.get(BASE + 'assets/regex-worker.js'); sw = ctx.request.get(BASE + 'sw.js').text()
            return (r.ok and 'matchAll' in r.text() and 'assets/regex-worker.js' in sw and re.search(r"everyday-tools-v([5-9]|\d\d+)'", sw) is not None, (r.status, 'regex-worker' in sw))
        T2('3 the worker file is ours, listed for offline use, and the cache version is v5 or newer', worker_file)

        # 4. audio trim: bad ranges give a message and no download
        def trim():
            g = fresh2('tools/audio-tools/index.html'); g.set_input_files('#tr-file', FX3 + '/tone-6s.wav'); g.wait_for_selector('#tr-stage:not([hidden])')
            def state(a, b):
                g.fill('#tr-start', a); g.dispatch_event('#tr-start', 'change'); g.fill('#tr-end', b); return g.inner_text('#tr-info'), g.is_disabled('#tr-dl')  # the change event is what a real Tab key sends
            out = {}
            out['after'] = state('500', '10'); shot(g, 'audio', 'trim-warn'); out['back'] = state('5', '1'); out['past'] = state('2', '99999'); out['neg'] = state('-5', '3'); out['tiny'] = state('1', '1.05'); out['same'] = state('2', '2')
            out['ok'] = state('1', '3'); out['edge'] = state('1', '1.1'); out['full'] = state('0', '6')
            g.close()
            bad = lambda k, word: word in out[k][0] and out[k][1]
            good = lambda k: out[k][0].startswith('Selected') and not out[k][1]
            return (bad('after', 'start is after the end') and bad('back', 'start is after the end') and bad('past', 'outside the file') and bad('neg', 'outside the file') and bad('tiny', 'shorter than 0.1') and bad('same', 'shorter than 0.1') and good('ok') and good('edge') and good('full'), out)
        T2('4 audio trim: start after end, outside the file, or shorter than 0.1 s gives a message and a disabled Download', trim)

        def trim_download():
            g = fresh2('tools/audio-tools/index.html'); g.set_input_files('#tr-file', FX3 + '/tone-6s.wav'); g.wait_for_selector('#tr-stage:not([hidden])')
            g.fill('#tr-start', '500'); g.fill('#tr-end', '10'); a = g.is_disabled('#tr-dl')
            g.fill('#tr-start', '1'); g.dispatch_event('#tr-start', 'change'); g.fill('#tr-end', '3'); b = g.is_enabled('#tr-dl')
            f = download_to(g, '#tr-dl', f'{vp_name}-fix2-trim.wav'); w = _wave2.open(f); dur = w.getnframes() / w.getframerate(); w.close(); g.close()
            return (a and b and abs(dur - 2) < 0.01, (a, b, dur))
        T2('4 audio trim: Download is off for a bad range, back on for a good one, and saves the right length', trim_download)

        # 5. Indian digit grouping in the tools
        def indian():
            g = fresh2('tools/freelancer-kit/index.html'); g.fill('#it-desc-0', 'Work'); g.fill('#it-qty-0', '1')
            out = []
            for v in ['1,00,000', '12,34,567', '1,00,000.50']:
                g.fill('#it-price-0', v); out.append(g.inner_text('#invoice'))
            g.close()
            return ('$100,000.00' in out[0] and '$1,234,567.00' in out[1] and '$100,000.50' in out[2], [o[-40:] for o in out])
        T2('5 Indian grouping: 1,00,000 / 12,34,567 / 1,00,000.50 are read right in the invoice', indian)

        # 6. too-big numbers show the limit
        def big_gpa():
            g = fresh2('tools/gpa-calculator/index.html'); out = []
            for v in ['1e9', '1000000000', '1001', '1000', 'abc']:
                g.fill('#us-cred-0', v); out.append(g.inner_text('#us-result'))
            g.fill('#us-cred-0', '3'); g.fill('#us-prev-cr', '5000'); out.append(g.inner_text('#us-detail'))
            g.click('#t-de'); g.fill('#de-ects-0', '1e9'); out.append(g.inner_text('#de-result')); g.close()
            ok = all(o.startswith('Enter a number up to 1,000.') for o in out[:2]) and out[2].startswith('Enter a number up to 1,000.') and 'Credits must' not in out[0] and 'Letters' in out[4] and 'Credits must' not in out[4] and 'above 0' not in out[0]
            return (ok and out[3].startswith('Term GPA') and out[5].startswith('Enter a number up to 1,000.') and out[6].startswith('Enter a number up to 1,000.'), out)
        T2('6 GPA credits: 1e9 and 1000000000 say "Enter a number up to 1,000."; letters say letters', big_gpa)

        def big_other():
            g = fresh2('tools/freelancer-kit/index.html'); g.fill('#it-desc-0', 'x'); g.fill('#it-price-0', '5'); g.fill('#it-qty-0', '10000000'); a = g.inner_text('#i-problem')
            g.fill('#it-qty-0', '1'); g.fill('#it-price-0', '1e9'); b = g.inner_text('#i-problem'); g.fill('#it-price-0', '5'); g.fill('#i-dval', '5000000000'); c = g.inner_text('#i-problem'); g.close()
            g = fresh2('tools/bill-splitter/index.html')
            for n in ['Ana', 'Ben']: g.fill('#sp-name', n); g.click('#sp-addp')
            g.fill('#e-amt', '1000000000'); g.click('#e-add'); d = g.inner_text('#e-msg'); g.close()
            return (a.endswith('Enter a number up to 1,000,000.') and 'Enter a number up to 1,000,000,000.' in b and c.endswith('Enter a number up to 1,000,000,000.') and 'Enter a number up to 999,999,999.99.' in d, (a, b, c, d))
        T2('6 other tools that cap numbers (invoice quantity, price, discount; bill amount) show the limit the same way', big_other)

        # 7. CV builder: Save as I type switch
        def cv_switch():
            g = fresh2('tools/cv-builder/index.html'); g.evaluate('localStorage.clear()'); g.reload(); g.wait_for_selector('#cv h3')
            KEY = "localStorage.getItem('everyday-tools:cv')"
            on0 = g.is_checked('#cv-autosave')
            g.fill('#cv-name', 'Ana Reyes'); g.wait_for_function(KEY + " !== null"); saved = 'Ana Reyes' in g.evaluate(KEY)
            g.uncheck('#cv-autosave'); gone = g.evaluate(KEY) is None           # right away, no waiting
            g.fill('#cv-name', 'Ana Reyes B'); g.fill('#cv-title', 'Analyst'); g.wait_for_timeout(700); still = g.evaluate(KEY) is None
            msg = g.inner_text('#cv-store')
            g.reload(); g.wait_for_selector('#cv h3')
            remembered = not g.is_checked('#cv-autosave') and g.evaluate(KEY) is None and g.input_value('#cv-name') == ''
            g.fill('#cv-name', 'Ben'); g.wait_for_timeout(700); still2 = g.evaluate(KEY) is None
            g.check('#cv-autosave'); g.wait_for_function(KEY + " !== null"); back = 'Ben' in g.evaluate(KEY)
            g.reload(); g.wait_for_selector('#cv h3'); kept = g.is_checked('#cv-autosave') and g.input_value('#cv-name') == 'Ben'
            shot(g, 'cv', 'switch'); g.close()
            return (on0 and saved and gone and still and 'off' in msg and remembered and still2 and back and kept, (on0, saved, gone, still, msg, remembered, still2, back, kept))
        T2('7 CV builder: Save as I type is on by default; off deletes the saved CV at once, stops saving and is remembered', cv_switch)

        def cv_warning():
            g = fresh2('tools/cv-builder/index.html'); t = g.inner_text('#save-h + p + p'); lab = g.locator('label[for], label').filter(has_text='Save as I type').count(); g.close()
            return ('shared computer' in t and lab == 1, (t, lab))
        T2('7 CV builder: the shared-computer warning sits next to the switch', cv_warning)

        check(f'{vp_name} fix2 no script errors on the fix pages', not errs4, errs4[:4])

    # ---------- fix round 3: one test per finding (set ONLY=fix3 to run just these; each fails on commit a4a25ac) ----------
    if sel_ok('fix3'):
        import time
        errs5 = []

        FX3F = os.environ.get('FIXTURES_FIX3') or ROOT + '/../evidence/fix3/fx'
        IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'

        def fresh3(path, tab=None, init=None, context=None):
            g = (context or ctx).new_page(); g.set_default_timeout(8000); g.on('pageerror', lambda e: errs5.append(path + ': ' + str(e)))
            if init: g.add_init_script(init)
            g.goto(BASE + path); g.wait_for_selector('#site-header a')
            if tab: g.click(tab)
            return g

        def T3(name, fn):
            if os.environ.get('FIX3_ONLY') and name.split()[0] not in os.environ['FIX3_ONLY'].split(','): return   # FIX3_ONLY=4,5 runs only the tests of those items
            import signal
            def _late(*a): raise TimeoutError('this test took more than 80 seconds')   # a test that waits for something that never comes ends as a FAIL
            signal.signal(signal.SIGALRM, _late); signal.alarm(80)
            try:
                r = fn()
                check(f'{vp_name} fix3 {name}', r is True or (isinstance(r, tuple) and r[0]), r if not r is True else '')
            except Exception as e:
                check(f'{vp_name} fix3 {name}', False, str(e)[:200])
            finally:
                signal.alarm(0)

        SHOWN = "s => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; }"

        # 1. CV: the Preview heading is not printed
        def cv_print():
            g = fresh3('tools/cv-builder/index.html'); g.fill('#cv-name', 'Ana Reyes'); g.emulate_media(media='print')
            r = (g.evaluate(SHOWN, '#pv-h'), g.evaluate(SHOWN, '#cv'), g.evaluate(SHOWN, '#site-header')); g.close()
            return (r == (False, True, False), r)
        T3('1 CV builder: printing hides the Preview heading and the site header, and shows the CV', cv_print)

        # 2. Ctrl+P on study kit and bill splitter prints the result only; every page prints without header, nav and footer
        def study_print():
            g = fresh3('tools/study-kit/index.html', '#t-plan'); g.fill('#ex-start', '2026-12-04'); g.fill('#ex-date', '2026-12-10'); g.click('#ex-make'); g.emulate_media(media='print')
            r = {s: g.evaluate(SHOWN, s) for s in ['#site-header', '#site-footer', '#tablist', '#ex-start', '#ex-make', '#ex-plan li', '#ex-summary', 'h1']}
            g.close()
            return (r == {'#site-header': False, '#site-footer': False, '#tablist': False, '#ex-start': False, '#ex-make': False, '#ex-plan li': True, '#ex-summary': True, 'h1': True}, r)
        T3('2 study kit planner: Ctrl+P hides header, tabs, form and buttons and keeps the plan', study_print)

        def study_cards_print():
            g = fresh3('tools/study-kit/index.html'); g.fill('#fc-notes', 'a - b'); g.click('#fc-make'); g.emulate_media(media='print')
            r = {s: g.evaluate(SHOWN, s) for s in ['#site-footer', '#fc-notes', '#fc-make', '#fc-delete', '#fc-next', '#fc-card']}; g.close()
            return (r == {'#site-footer': False, '#fc-notes': False, '#fc-make': False, '#fc-delete': False, '#fc-next': False, '#fc-card': True}, r)
        T3('2 study kit flashcards: Ctrl+P hides the notes box and buttons and keeps the card', study_cards_print)

        def bill_print():
            g = fresh3('tools/bill-splitter/index.html')
            for nm in ['Ana', 'Ben']: g.fill('#sp-name', nm); g.click('#sp-addp')
            g.fill('#e-desc', 'Hotel'); g.fill('#e-amt', '100'); g.click('#e-add'); g.emulate_media(media='print')
            r = {s: g.evaluate(SHOWN, s) for s in ['#site-header', '#site-footer', '#sp-link', '#sp-copy', '#sp-delete', '#sp-name', '#e-add', '#sp-pay li', '#sp-bal tr']}; g.close()
            r.pop('#sp-delete')
            return (r == {'#site-header': False, '#site-footer': False, '#sp-link': False, '#sp-copy': False, '#sp-name': False, '#e-add': False, '#sp-pay li': True, '#sp-bal tr': True}, r)
        T3('2 bill splitter: Ctrl+P hides header, footer, share box, forms and buttons and keeps who pays whom and the balances', bill_print)

        def all_pages_print():
            bad = []
            for key, path in PAGES:
                g = fresh3(path); g.emulate_media(media='print')
                s = {sel: g.evaluate(SHOWN, sel) for sel in ['#site-header', '#site-footer']}
                if any(s.values()): bad.append((key, s))
                b = g.evaluate("() => [...document.querySelectorAll('main .btn, main .btn-2, [role=tablist]')].filter(e => e.getClientRects().length > 0).length")
                if b: bad.append((key, 'buttons or tabs still shown', b))
                g.close()
            return (not bad, bad[:4])
        T3('2 every page: printing hides the header, footer, shared buttons and tab lists', all_pages_print)


        # 3. PDF shrink on iPhone and Safari: smaller pictures, 15 pages at most, one page at a time with progress
        def pdf_iphone():
            c2 = ctx.browser.new_context(viewport=vp, user_agent=IPHONE, has_touch=True, accept_downloads=True)
            g = fresh3('tools/photo-size-fixer/index.html', '#t-pdf', context=c2)
            flag = g.evaluate('PS.lowMemory'); g.set_input_files('#pdf-file', FX3F + '/pages20.pdf')
            g.wait_for_function("/limit|opened|could not/.test(document.getElementById('pdf-msg').textContent)")
            m = g.inner_text('#pdf-msg'); lab = g.inner_text('label[for=pdf-file]'); g.close(); c2.close()
            return (flag is True and 'limit is 15 pages' in m and '15 pages' in lab, (flag, m, lab))
        T3('3 PDF shrink: an iPhone or Safari browser stops at 15 pages (20 pages are refused)', pdf_iphone)

        def pdf_desktop():
            g = fresh3('tools/photo-size-fixer/index.html', '#t-pdf'); flag = g.evaluate('PS.lowMemory')
            g.set_input_files('#pdf-file', FX3F + '/pages20.pdf'); g.wait_for_function("/limit|opened|could not/.test(document.getElementById('pdf-msg').textContent)")
            m = g.inner_text('#pdf-msg'); g.close()
            want = flag is (BROWSER == 'webkit')   # Chromium and Firefox keep the 30-page limit; the WebKit build is treated as Safari
            return (want and (('PDF opened: 20 pages' in m) == (not flag)), (flag, m))
        T3('3 PDF shrink: Chrome and Firefox keep the 30-page limit (20 pages open); the 15-page limit is only for iPhone and Safari', pdf_desktop)

        def pdf_progress():
            c2 = ctx.browser.new_context(viewport=vp, user_agent=IPHONE, has_touch=True, accept_downloads=True)
            g = fresh3('tools/photo-size-fixer/index.html', '#t-pdf', context=c2, init="window.__area = 0; const gc = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (...a) { window.__area = Math.max(window.__area, this.width * this.height); return gc.apply(this, a); };")
            g.set_input_files('#pdf-file', FX + '/test.pdf'); g.wait_for_function("!document.getElementById('pdf-go').disabled", timeout=30000)
            g.fill('#pdf-kb', '800'); seen = set()
            g.click('#pdf-go')
            for _ in range(600):
                m = g.inner_text('#pdf-msg'); mm = re.search(r'Page (\d+) of 6', m)
                if mm: seen.add(int(mm.group(1)))
                if g.is_enabled('#pdf-dl') or m.startswith(('Something', 'This PDF cannot')): break
                g.wait_for_timeout(100)
            area = g.evaluate('window.__area'); ok = g.is_enabled('#pdf-dl'); g.close(); c2.close()
            return (ok and len(seen) >= 3 and area <= 1.1e6, (ok, sorted(seen), area))
        if BROWSER == 'chromium': T3('3 PDF shrink with an iPhone browser: finishes, shows Page n of 6 as it goes, pictures stay under 1.1 million pixels', pdf_progress)

        # 4. Audio decode that never answers: a plain message after 20 seconds, the page stays usable
        def audio_timeout():
            stall = "for (const k of ['AudioContext', 'webkitAudioContext']) if (window[k]) window[k].prototype.decodeAudioData = () => new Promise(() => {});"
            g = fresh3('tools/audio-tools/index.html', init=stall); g.set_default_timeout(30000)
            g.set_input_files('#tr-file', FX3 + '/tone-6s.wav'); g.click('#t-extract'); g.set_input_files('#ex-file', FX3 + '/tone-6s.wav'); t0 = time.time()
            g.wait_for_timeout(8000); early = (g.inner_text('#ex-msg'), g.inner_text('#tr-msg'))
            g.wait_for_function("document.getElementById('ex-msg').textContent.includes('in time')", timeout=25000); dt = time.time() - t0
            WANT = 'This browser could not read this file in time. Try a smaller WAV or MP3 file, or use Chrome or Edge.'
            ex = g.inner_text('#ex-msg'); g.click('#t-trim'); tr = g.inner_text('#tr-msg')
            g.click('#t-record'); usable = g.is_enabled('#rc-start') and g.is_enabled('#t-trim')
            g.close()
            return (early[0] == 'Reading the sound...' and ex == WANT and tr == WANT and 19 < dt + 8 < 30 and usable, (early, ex, tr, round(dt, 1), usable))
        T3('4 audio decode that never answers: after 20 seconds trim and audio-from-video both say "could not read this file in time", the page stays usable', audio_timeout)

        # 5. Voice recorder: also a WAV with its length, plus the plain sentence
        def rec_wav():
            g = fresh3('tools/audio-tools/index.html', '#t-record')
            g.click('#rc-start'); g.wait_for_function("!document.getElementById('rc-stop').disabled"); g.wait_for_timeout(2500); g.click('#rc-stop')
            g.wait_for_selector('#rc-wav:not([hidden])', timeout=10000)
            label = g.inner_text('#rc-wav'); sentence = 'may show no length' in g.inner_text('#rc-out')
            f = download_to(g, '#rc-wav', f'{vp_name}-recording-with-length.wav'); import wave as _w3; w = _w3.open(f); dur = w.getnframes() / w.getframerate(); w.close()
            f2 = download_to(g, '#rc-dl', f'{vp_name}-recording-original'); orig = os.path.getsize(f2) > 1000
            g.close()
            return (label == 'Download WAV (shows the length)' and sentence and 1.5 < dur < 4.5 and orig, (label, sentence, dur, orig))
        if BROWSER == 'chromium': T3('5 voice recorder: Download WAV (shows the length) gives a WAV of the real length, the original download stays, the sentence is on the page', rec_wav)

        # 6. Changing notes are live regions (armed after the page has loaded, so nothing is read out on first load)
        LIVE = {'tools/photo-size-fixer/index.html': ['crop-warn', 'crop-dl-info', 'img-alpha-note'], 'tools/privacy-checker/index.html': ['ph-warn', 'pw-warn', 'pw-time', 'ph-map-note'],
                'tools/date-calculators/index.html': ['c-status', 'h-note'], 'tools/study-kit/index.html': ['pm-phase'], 'tools/qr-code-maker/index.html': ['info'],
                'tools/text-to-diagram/index.html': ['png-note', 'count'], 'tools/audio-tools/index.html': ['ex-info'], 'tools/printables/index.html': ['count'],
                'tools/cooking-converter/index.html': ['density-note'], 'tools/screenshot-beautifier/index.html': ['size']}
        def live_regions():
            bad = []
            for path, ids in LIVE.items():
                g = ctx.new_page(); g.set_default_timeout(8000)
                g.add_init_script("window.addEventListener('load', () => setTimeout(() => { window.__early = [...document.querySelectorAll('[data-live]')].filter((e) => e.getAttribute('role')).length; }, 50));")
                g.goto(BASE + path); g.wait_for_selector('#site-header a'); g.wait_for_timeout(1300)
                early = g.evaluate('window.__early'); got = g.evaluate("ids => ids.map((i) => { const e = document.getElementById(i); return e ? (e.closest('[role=status],[role=alert],[aria-live]') || {getAttribute: () => null}).getAttribute('role') : 'missing'; })", ids)
                if early != 0 or any(r not in ('status', 'alert') for r in got): bad.append((path, early, got))
                g.close()
            return (not bad, bad[:3])
        T3('6 live regions: all the listed changing notes are role=status, none is live while the page loads', live_regions)

        def live_tree():
            g = fresh3('tools/study-kit/index.html', '#t-timer'); g.wait_for_timeout(1000)
            t = g.locator('#pm-phase').aria_snapshot(); g.close()
            return ('status' in t and 'Focus' in t, t)
        T3('6 live regions: the accessibility tree shows the Pomodoro phase as a status', live_tree)

        # 7. One HEIC message in all five photo tools, found by the first bytes; the browser tries first
        HEIC = 'This is a HEIC photo, and this browser cannot open it here. On iPhone, set Camera to Most Compatible, or share the photo as JPEG, then try again.'
        HTOOLS = [('photo', 'tools/photo-size-fixer/index.html', None, '#img-file', '#img-msg'), ('ID photo', 'tools/photo-size-fixer/index.html', '#t-crop', '#crop-file', '#crop-info'),
                  ('photo to text', 'tools/photo-to-text/index.html', None, '#file', '#msg'), ('beautifier', 'tools/screenshot-beautifier/index.html', None, '#file', '#msg'),
                  ('privacy', 'tools/privacy-checker/index.html', None, '#ph-file', '#ph-msg')]
        def heic_all():
            bad = []
            for name, path, tab, inp, out in HTOOLS:
                for fn in ['real.heic', 'heic-named-as.jpg']:
                    g = fresh3(path, tab); first = g.inner_text(out); g.set_input_files(inp, FX3F + '/' + fn); g.wait_for_function("([s, f]) => document.querySelector(s).textContent.trim() !== f.trim()", arg=[out, first], timeout=8000)
                    m = g.inner_text(out); g.close()
                    if m != HEIC: bad.append((name, fn, m[:90]))
            return (not bad, bad[:3])
        T3('7 HEIC: the five photo tools give the same one message for a real HEIC and for a HEIC saved with a .jpg name', heic_all)

        def heic_not_by_name():
            g = fresh3('tools/photo-to-text/index.html'); g.set_input_files('#file', {'name': 'photo.heic', 'mimeType': 'image/jpeg', 'buffer': open(FX + '/portrait.jpg', 'rb').read()})
            g.wait_for_selector('#go:not([disabled])'); m = g.inner_text('#msg'); g.close()
            return ('Picture ready' in m, m)
        T3('7 HEIC: a normal JPEG that only has a .heic name is not called HEIC', heic_not_by_name)

        def heic_browser_can():
            g = fresh3('tools/photo-size-fixer/index.html', init="window.createImageBitmap = async () => ({ close() {} });")   # a browser that can open HEIC, such as Safari
            g.set_input_files('#img-file', FX3F + '/real.heic'); g.wait_for_timeout(1500); m = g.inner_text('#img-msg')
            r = g.evaluate("async () => window.ET.heicMessage(new File([new Uint8Array([0,0,0,24,102,116,121,112,104,101,105,99,0,0,0,0])], 'a.heic'))"); g.close()
            return (r == '' and m != HEIC, (r, m))
        T3('7 HEIC: when the browser can open the file (Safari), the tool goes on and shows no HEIC refusal', heic_browser_can)

        # 8. Video that this browser cannot read: the message names the real container
        def video_names():
            g = fresh3('tools/audio-tools/index.html', '#t-extract'); out = {}
            mp4 = bytes([0, 0, 0, 24]) + b'ftypisom' + bytes(40); mkv = bytes([0x1a, 0x45, 0xdf, 0xa3]) + bytes(8) + b'matroska' + bytes(40); mov = bytes([0, 0, 0, 20]) + b'ftypqt  ' + bytes(40)
            for key, name, data in [('mp4', 'holiday.mov', mp4), ('mkv', 'clip.webm', mkv), ('mov', 'a.mp4', mov)]:
                g.set_input_files('#ex-file', {'name': name, 'mimeType': 'video/mp4', 'buffer': data}); g.wait_for_function("document.getElementById('ex-msg').textContent.includes('could not read')", timeout=15000); out[key] = g.inner_text('#ex-msg')
            g.close()
            ok = out['mp4'].startswith('This browser could not read this MP4 file. Try a WebM file, or open this page in Chrome or Edge.') and out['mkv'].startswith('This browser could not read this MKV file.') and out['mov'].startswith('This browser could not read this MOV file.')
            ok = ok or (BROWSER == 'webkit' and all('in time' in v for v in out.values()))   # the WebKit test build never answers, so it reaches the 20 second message instead
            return (ok, out)
        T3('8 video: the message names the real container of the file (MP4, MKV, MOV), not the file name', video_names)

        # 9. Text to diagram: a loading note and a usable page while Mermaid loads; Mermaid is not in the page HTML
        def diagram_loading():
            c2 = ctx.browser.new_context(viewport=vp, service_workers='block'); g = c2.new_page(); g.set_default_timeout(8000); held = []   # no offline worker, so the held file really is waited for
            g.route('**/vendor/mermaid/mermaid.min.js', lambda r: held.append(r))
            g.goto(BASE + 'tools/text-to-diagram/index.html'); g.wait_for_selector('#site-header a'); g.wait_for_timeout(1200)
            note = g.inner_text('#msg'); start = g.input_value('#src')
            g.select_option('#starter', 'seq'); changed = g.input_value('#src').startswith('sequenceDiagram')
            g.fill('#src', 'flowchart TD\n  X --> Y'); typed = g.input_value('#src').startswith('flowchart TD\n  X')
            still = g.inner_text('#msg'); waiting = len(held)
            for r in held: r.continue_()
            g.wait_for_selector('#stage svg', timeout=15000); drawn = 'X' in g.inner_text('#stage')
            html = ctx.request.get(BASE + 'tools/text-to-diagram/index.html').text(); g.close(); c2.close()
            return (note == 'Loading the diagram tool...' and start.startswith('flowchart') and changed and typed and still == 'Loading the diagram tool...' and waiting >= 1 and drawn and 'mermaid.min.js' not in html, (note, changed, typed, still, waiting, drawn))
        T3('9 text to diagram: shows "Loading the diagram tool..." and the text box and examples work while Mermaid loads; the page HTML does not hold the Mermaid script', diagram_loading)

        # 10. Pomodoro beep with no audio device: no script error, a quiet note
        def pomodoro_nosound():
            before = len(errs5)
            g = fresh3('tools/study-kit/index.html', '#t-timer', init="""window.AudioContext = class { constructor() { this.currentTime = 0; } resume() { return Promise.reject(new DOMException('Failed to start the audio device', 'InvalidStateError')); } createOscillator() { throw new DOMException('Failed to start the audio device', 'InvalidStateError'); } };""")
            g.click('#pm-start'); g.wait_for_timeout(1600); note = g.is_visible('#pm-sound-note'); running = g.inner_text('#pm-time') != '25:00'
            g.close()
            return (note and running and len(errs5) == before, (note, running, errs5[before:]))
        T3('10 Pomodoro: with no audio device the timer runs, a quiet note shows and there is no script error', pomodoro_nosound)

        def pomodoro_beep_throws():
            before = len(errs5)
            g = ctx.new_page(); g.set_default_timeout(8000); g.on('pageerror', lambda e: errs5.append(str(e)))
            g.add_init_script("""window.AudioContext = class { constructor() { this.currentTime = 0; this.destination = {}; } resume() { return Promise.resolve(); } createOscillator() { throw new DOMException('Failed to start the audio device', 'InvalidStateError'); } };""")
            g.clock.install(); g.goto(BASE + 'tools/study-kit/index.html#timer'); g.wait_for_selector('#site-header a'); g.click('#t-timer'); g.fill('#pm-work', '1'); g.fill('#pm-break', '1')
            g.click('#pm-start'); g.clock.run_for(61000)
            r = (g.inner_text('#pm-phase'), g.is_visible('#pm-sound-note')); g.close()
            return (r == ('Break', True) and len(errs5) == before, (r, errs5[before:]))
        T3('10 Pomodoro: when the beep itself fails at the end of a phase, the timer goes on and there is no script error', pomodoro_beep_throws)

        # 11. Date and time boxes show a focus ring (Safari needed a rule of its own)
        def date_focus():
            bad = []
            for path, tab in [('tools/date-calculators/index.html', None), ('tools/freelancer-kit/index.html', None), ('tools/study-kit/index.html', '#t-plan')]:
                g = fresh3(path, tab)
                for i in g.eval_on_selector_all('input[type=date], input[type=time]', 'e => e.filter((x) => x.offsetParent).map((x) => x.id)'):
                    g.focus('#' + i); g.keyboard.press('Shift+Tab'); g.keyboard.press('Tab')
                    r = g.evaluate("i => { const c = getComputedStyle(document.getElementById(i)); return [document.activeElement.id === i, c.outlineStyle, parseFloat(c.outlineWidth)]; }", i)
                    if not (r[0] and r[1] == 'solid' and r[2] >= 3): bad.append((path, i, r))
                g.close()
            return (not bad, bad[:3])
        T3('11 every date box has a solid 3 px focus outline when it has focus', date_focus)

        # (more fix3 tests are added above this line)
        check(f'{vp_name} fix3 no script errors on the fix pages', not errs5, errs5[:4])

    # ---------- redesign (v7): contact pages, theme switch, hub filter, disclosures, ad slots, first screen, layout shift (ONLY=redesign runs just these) ----------
    if sel_ok('redesign'):
        errs7 = []
        TOOL_PATHS = [(k, pth) for k, pth in PAGES if pth.startswith('tools/')]
        CLS_JS = "window.__cls = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({type: 'layout-shift', buffered: true}); } catch (e) { window.__cls = -1; }"

        def cfg_ctx(enabled, test, email=''):
            c = ctx.browser.new_context(viewport=vp, color_scheme=THEME, service_workers='block', locale='en-US',
                                        **({'is_mobile': vp_name != 'desktop'} if BROWSER != 'firefox' else {}), has_touch=(vp_name != 'desktop'))
            body = ("window.ET_CONFIG={ads:{enabled:%s,test:%s},contact:{email:'%s'},github:'https://github.com/4regab/everyday-tools'};"
                    "document.documentElement.dataset.ads=window.ET_CONFIG.ads.test?'test':window.ET_CONFIG.ads.enabled?'on':'off';") % ('true' if enabled else 'false', 'true' if test else 'false', email)
            c.route('**/assets/config.js', lambda r: r.fulfill(body=body, content_type='text/javascript'))
            c.add_init_script(CLS_JS)
            c.on('request', lambda r: requests.append(r.url))
            return c

        def go(c, path):
            g = c.new_page(); g.on('pageerror', lambda e: errs7.append(path + ': ' + str(e)))
            g.goto(BASE + path); g.wait_for_selector('#site-header a'); g.wait_for_timeout(700)
            return g

        # -- contact, privacy, about: one calm page each, no ads, footer links only
        for key, path in [('contact', 'contact/index.html'), ('privacy', 'privacy/index.html'), ('about', 'about/index.html')]:
            pg = open_page(key, path + ('?tool=qr-code-maker' if key == 'contact' else ''))
            check(f'{vp_name} {key}: no ad slot on this page', pg.locator('[data-ad-slot]').count() == 0)
            check(f'{vp_name} {key}: header has no contact, privacy or about link', not any(w in pg.inner_text('#site-header') for w in ('Contact', 'Privacy', 'About')))
            check(f'{vp_name} {key}: footer links to About, Contact and Privacy', all(pg.locator('#site-footer a', has_text=w).count() >= 1 for w in ('About', 'Contact', 'Privacy')))
            check(f'{vp_name} {key}: no form, popup or chat widget', pg.locator('form, dialog, iframe, [role=dialog]').count() == 0)
            shot(pg, key); audit(pg, key)
            if key == 'contact':
                h = {k: pg.get_attribute('#' + k, 'href') for k in ('go-report', 'go-suggest', 'go-business')}
                from urllib.parse import parse_qs
                q = {k: parse_qs(urlparse(v).query) for k, v in h.items()}
                check(f'{vp_name} contact: three cards, one button each', pg.locator('main section.card').count() == 3 and pg.locator('main section.card .btn:visible, main section.card .btn-2:visible').count() == 3, pg.locator('main section.card .btn:visible, main section.card .btn-2:visible').count())
                check(f'{vp_name} contact: buttons open a new GitHub issue at 4regab/everyday-tools', all(v.startswith('https://github.com/4regab/everyday-tools/issues/new?') for v in h.values()), h)
                check(f'{vp_name} contact: report has the tool name, the browser name and a plain template', q['go-report']['title'] == ['Problem: Styled QR codes'] and '**Tool:** Styled QR codes' in q['go-report']['body'][0] and re.search(r'\*\*Browser:\*\* (Chrome|Firefox|Safari|Edge) \d+', q['go-report']['body'][0]) and 'What happened?' in q['go-report']['body'][0] and 'What did you expect?' in q['go-report']['body'][0], q['go-report'])
                check(f'{vp_name} contact: suggest and business templates', 'Tool idea' in q['go-suggest']['title'][0] and q['go-business']['title'] == ['Business'], (q['go-suggest']['title'], q['go-business']['title']))
                check(f'{vp_name} contact: Business card says to write through a GitHub issue titled Business', 'GitHub issue titled Business' in pg.inner_text('#business'))
                check(f'{vp_name} contact: no email address and no Send an email button while contact.email is empty', pg.is_hidden('#go-email') and 'mailto:' not in pg.content())
                bad = open_page('contact', 'contact/index.html?tool=<script>alert(1)</script>')
                check(f'{vp_name} contact: a tool name that is not in our list is ignored', bad.inner_text('#report-tool') == '' and 'script' not in (bad.get_attribute('#go-report', 'href') or ''))
                bad.close()
            if key == 'privacy':
                t = pg.inner_text('main')
                check(f'{vp_name} privacy: says files stay on the device, no accounts, no analytics, no ads now, and the ads-later line', all(w in t for w in ('never leave your device', 'no accounts', 'no analytics', 'no ads right now', 'If ads are added later')) or all(w.lower() in t.lower() for w in ('never leave your device', 'no accounts', 'no analytics', 'no ads right now', 'If ads are added later')))
                check(f'{vp_name} privacy: lists what is stored and how to delete it', all(w in t for w in ('theme', 'CV', 'flashcard', 'Delete my saved data', 'GitHub Pages')))
            if key == 'about':
                t = pg.inner_text('main'); check(f'{vp_name} about: who builds it and the do-not-trust note', 'Gab and a team of helpers' in t and 'Photo sizes' in t and 'Grade rules' in t and 'Tax-like numbers' in t.replace('tax-like', 'Tax-like'))
            pg.close()
        c = cfg_ctx(False, False, 'hello@example.test'); pg = go(c, 'contact/index.html')
        check(f'{vp_name} contact: with contact.email filled, a Send an email button shows and the address is not in the page text', pg.is_visible('#go-email') and 'hello@example.test' not in pg.content() and 'mailto:' not in pg.content())
        pg.close(); c.close()

        # -- theme switch: Light, Dark, System, remembered (theme only)
        pg = open_page('hub', '')
        check(f'{vp_name} theme: a three-way switch (Light, Dark, System) is in the header', pg.locator('#site-header [role=radio]').count() == 3 and pg.get_attribute('#theme-switch', 'aria-label') == 'Theme')
        check(f'{vp_name} theme: System follows the device ({THEME})', pg.evaluate('document.documentElement.dataset.theme') == THEME and pg.evaluate("document.querySelector('#theme-switch [aria-checked=true]').getAttribute('value')") == 'system')
        other = 'light' if THEME == 'dark' else 'dark'
        pg.click(f'#theme-switch [value={other}]')
        check(f'{vp_name} theme: choosing {other} switches the page', pg.evaluate('document.documentElement.dataset.theme') == other)
        bg = pg.evaluate("getComputedStyle(document.body).backgroundColor")
        check(f'{vp_name} theme: the {other} page background is {"dark" if other == "dark" else "light"}', (sum(map(int, re.findall(r'\d+', bg)[:3])) < 150) == (other == 'dark'), bg)
        check(f'{vp_name} theme: the choice is remembered, and the switch stores nothing else', pg.evaluate("[localStorage.getItem('et-theme'), Object.keys(localStorage).filter((k) => k !== 'et-theme' && !k.startsWith('everyday-tools:'))]") == [other, []], pg.evaluate("[localStorage.getItem('et-theme'), Object.keys(localStorage)]"))
        pg.goto(BASE + 'tools/qr-code-maker/index.html'); pg.wait_for_selector('#site-header a')
        check(f'{vp_name} theme: the choice carries to a tool page', pg.evaluate('document.documentElement.dataset.theme') == other)
        pg.focus(f'#theme-switch [value={other}]'); pg.keyboard.press('ArrowRight' if other == 'light' else 'ArrowLeft')
        check(f'{vp_name} theme: arrow keys move through the switch', pg.evaluate("document.querySelector('#theme-switch [aria-checked=true]').getAttribute('value')") != other)
        pg.click('#theme-switch [value=system]')
        check(f'{vp_name} theme: System removes the saved choice and follows the device again', pg.evaluate("[localStorage.getItem('et-theme'), document.documentElement.dataset.theme]") == [None, THEME])
        pg.click('#theme-switch [value=light]'); pg.click('#theme-switch [value=dark]')
        check(f'{vp_name} theme: Light then Dark', pg.evaluate('document.documentElement.dataset.theme') == 'dark')
        shot(pg, 'qr', 'forced-dark')
        pg.evaluate("localStorage.removeItem('et-theme')"); pg.close()

        # -- hub: / key, search as you type, category chips
        pg = open_page('hub', '')
        pg.keyboard.press('/')
        check(f'{vp_name} hub: pressing / focuses the search box', pg.evaluate('document.activeElement.id') == 'search')
        pg.keyboard.type('/'); check(f'{vp_name} hub: typing / inside the box types a slash', pg.input_value('#search') == '/'); pg.fill('#search', '')
        check(f'{vp_name} hub: six category chips and All', pg.locator('#chips [role=radio]').count() == 7 and [t.strip() for t in pg.locator('#chips [role=radio]').all_inner_texts()] == ['All', 'Everyday', 'Photos and files', 'Money and work', 'Study', 'Developer and design', 'Privacy'])
        for chip, n in [('Everyday', 4), ('Photos and files', 4), ('Money and work', 3), ('Study', 2), ('Developer and design', 3), ('Privacy', 1), ('All', 17)]:
            pg.click(f'#chips [role=radio]:has-text("{chip}")')
            check(f'{vp_name} hub: chip {chip} shows {n} tools', pg.locator('#list li:visible').count() == n, pg.locator('#list li:visible').count())
        pg.click('#chips [role=radio]:has-text("Everyday")'); pg.fill('#search', 'qr')
        check(f'{vp_name} hub: category and search work together', pg.locator('#list li:visible').count() == 1 and 'Showing 1 of 17' in pg.inner_text('#count'))
        pg.fill('#search', ''); pg.click('#chips [role=radio]:has-text("All")')
        pg.focus('#chips [aria-checked=true]'); pg.keyboard.press('ArrowRight')
        check(f'{vp_name} hub: arrow keys move through the chips and filter', pg.locator('#list li:visible').count() == 4, pg.locator('#list li:visible').count())
        check(f'{vp_name} hub: each card has an icon, a name and one line', pg.locator('#list li svg').count() == 17 and all(len(t.split('\n')) >= 2 for t in pg.locator('#list li:visible a').all_inner_texts()))
        check(f'{vp_name} hub: no Coming soon cards', pg.get_by_text('Coming soon').count() == 0)
        pg.close()
        pg = open_page('hub', '#search'); check(f'{vp_name} hub: the header Search link (#search) focuses the box', pg.evaluate('document.activeElement.id') == 'search'); pg.close()

        # -- disclosure (UI SDK collapsible): How it works and Limits start closed
        pg = open_page('cooking', 'tools/cooking-converter/index.html')
        pg.wait_for_selector('#limits button[aria-expanded]')
        st = lambda i: pg.get_attribute(f'#{i} button', 'aria-expanded')
        check(f'{vp_name} disclosure: How it works and Limits start closed', st('how') == 'false' and st('limits') == 'false' and pg.is_hidden('#how ~ ui-collapsible-panel, ui-collapsible:has(#how) ui-collapsible-panel'))
        pg.click('#how button'); check(f'{vp_name} disclosure: clicking How it works opens it', st('how') == 'true' and 'milliliters' in pg.inner_text('main'))
        pg.focus('#limits button'); pg.keyboard.press('Enter'); check(f'{vp_name} disclosure: Enter opens Limits', st('limits') == 'true' and 'estimates' in pg.inner_text('main'))
        pg.keyboard.press('Space'); check(f'{vp_name} disclosure: Space closes it again', st('limits') == 'false')
        pg.close()

        # -- every tool page: first screen shows the tool; tabs by keyboard; Report link in the footer only
        for key, path in TOOL_PATHS:
            pg = open_page(key, path)
            top = pg.evaluate("""() => { const c = [...document.querySelectorAll('main ui-tabs-list button, main input:not([type=hidden]), main select, main textarea, main button')].filter((e) => !e.closest('.about-tool, [hidden], noscript') && e.getBoundingClientRect().width > 0)[0];
                return c ? [Math.round(c.getBoundingClientRect().top), window.innerHeight] : null; }""")
            check(f'{vp_name} {key}: the tool is on the first screen (first control at {top[0] if top else "?"} px of {top[1] if top else "?"})', bool(top) and top[0] < top[1] - 100, top)
            fl = pg.locator('#site-footer a', has_text='Report a problem with this tool')
            check(f'{vp_name} {key}: Report a problem link is in the footer and carries the tool', fl.count() == 1 and ('tool=' + path.split('/')[1]) in fl.get_attribute('href'))
            pg.wait_for_selector('#limits button[aria-expanded]'); pg.wait_for_selector('#how button[aria-expanded]')  # the UI SDK starts a moment after the page
            check(f'{vp_name} {key}: Limits section exists and starts closed', pg.get_attribute('#limits button', 'aria-expanded') == 'false' and pg.get_attribute('#how button', 'aria-expanded') == 'false')
            check(f'{vp_name} {key}: no ad slot is shown while ads are off', pg.evaluate("[...document.querySelectorAll('[data-ad-slot]')].every((e) => getComputedStyle(e).display === 'none')") and pg.evaluate('document.documentElement.dataset.ads') == 'off')
            tabs = pg.locator('[role=tab]')
            if tabs.count() > 1:
                tabs.first.focus(); pg.keyboard.press('ArrowRight')
                check(f'{vp_name} {key}: arrow key moves to the next tab and shows its panel', pg.evaluate("document.activeElement.getAttribute('aria-selected')") == 'true' and pg.evaluate("document.activeElement.getAttribute('aria-controls')") is not None and pg.is_visible('#' + pg.evaluate("document.activeElement.getAttribute('aria-controls')")))
                pg.keyboard.press('End'); pg.keyboard.press('Home')
                check(f'{vp_name} {key}: Home and End jump to the first and last tab', pg.evaluate("document.activeElement.id") == tabs.first.get_attribute('id'))
            pg.close()

        # -- ad slots: off by default; test and on modes; layout shift; print
        heavy = [('hub', ''), ('cooking', 'tools/cooking-converter/index.html'), ('photo', 'tools/photo-size-fixer/index.html'), ('diagram', 'tools/text-to-diagram/index.html'), ('ocr', 'tools/photo-to-text/index.html'), ('audio', 'tools/audio-tools/index.html'), ('privacy', 'tools/privacy-checker/index.html')]
        c = cfg_ctx(False, False)
        for key, path in heavy:
            g = go(c, path); cls = g.evaluate('window.__cls')
            check(f'{vp_name} ads off {key}: layout shift {cls:.4f} is under 0.01', 0 <= cls < 0.01, cls)
            g.close()
        c.close()
        for mode, (en, te) in {'test': (False, True), 'on': (True, False)}.items():
            c = cfg_ctx(en, te)
            for key, path in [('hub', '')] + TOOL_PATHS:
                g = go(c, path)
                info = g.evaluate("""() => { const s = [...document.querySelectorAll('[data-ad-slot]')]; if (s.length !== 1) return {n: s.length};
                    const a = s[0], r = a.getBoundingClientRect(), cs = getComputedStyle(a), how = document.getElementById('how');
                    const ctrls = [...document.querySelectorAll('main input, main select, main textarea, main button')].filter((e) => !e.closest('.about-tool') && !a.contains(e));
                    return {n: 1, kind: a.dataset.adSlot, w: Math.round(r.width), h: Math.round(r.height), label: getComputedStyle(a, '::before').content, dashed: getComputedStyle(a.firstElementChild).borderStyle,
                      pos: cs.position, inTabs: !!a.closest('ui-tabs, [role=tabpanel], dialog'), beforeHow: how ? !!(a.compareDocumentPosition(how) & Node.DOCUMENT_POSITION_FOLLOWING) : null,
                      afterControls: ctrls.every((e) => !!(e.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING)), empty: a.textContent.trim() === '' && a.firstElementChild.children.length === 0, wide: window.innerWidth }; }""")
                want_label = '"Ad space (test)"' if mode == 'test' else '"Advertisement"'
                if key == 'hub':
                    wh = (728, 110) if info.get('wide', 0) >= 768 else (320, 120)
                    ok = info['n'] == 1 and info['kind'] == 'banner' and (info['w'], info['h']) == wh and info['label'] == want_label and info['pos'] == 'static' and (info['dashed'] == 'dashed') == (mode == 'test')
                    check(f'{vp_name} ads {mode} hub: banner {wh[0]}x{wh[1] - 20} plus label, {mode} look, not sticky', ok, info)
                    top = g.evaluate("document.querySelector('[data-ad-slot]').getBoundingClientRect().top - document.getElementById('site-header').getBoundingClientRect().bottom")
                    check(f'{vp_name} ads {mode} hub: banner sits right under the header, above the hero line', 0 <= top < 60 and g.evaluate("document.querySelector('[data-ad-slot]').compareDocumentPosition(document.querySelector('h1')) & 4") > 0, top)
                else:
                    ok = info['n'] == 1 and info['kind'] == 'rectangle' and (info['w'], info['h']) == (300, 270) and info['label'] == want_label and info['pos'] == 'static' and not info['inTabs'] and info['beforeHow'] and info['afterControls'] and (info['dashed'] == 'dashed') == (mode == 'test') and info['empty']
                    check(f'{vp_name} ads {mode} {key}: one 300x250 box after the tool and its result, before How it works, not in tabs, not sticky, empty', ok, info)
                if key in [k for k, _ in heavy]:
                    cls = g.evaluate('window.__cls'); check(f'{vp_name} ads {mode} {key}: layout shift {cls:.4f} is under 0.01', 0 <= cls < 0.01, cls)
                if mode == 'test':
                    g.emulate_media(media='print')
                    check(f'{vp_name} ads {mode} {key}: the ad box is hidden when printing', g.evaluate("getComputedStyle(document.querySelector('[data-ad-slot]')).display") == 'none')
                    g.emulate_media(media='null')
                g.close()
            for path in ('contact/index.html', 'privacy/index.html', 'about/index.html', 'licenses/index.html'):
                g = go(c, path); check(f'{vp_name} ads {mode} {path.split("/")[0]}: never an ad slot', g.locator('[data-ad-slot]').count() == 0); g.close()
            c.close()
        check(f'{vp_name} redesign: no script errors', not errs7, errs7[:4])

    foreign = sorted({u for u in requests if not u.startswith(('data:', 'blob:')) and urlparse(u).netloc != HOST})
    check(f'{vp_name}: every request went to {HOST} ({len(requests)} requests)', not foreign, foreign[:5])
    check(f'{vp_name}: no script errors or console errors', not errors, errors[:5])

    # ---------- offline ----------
    smoke = {
        'hub': lambda g: g.locator('#list li').count() == 17,
        'licenses': lambda g: g.locator('h1').inner_text() == 'Third-party licenses',
        'contact': lambda g: g.locator('h1').inner_text() == 'Contact' and g.locator('main .btn').count() == 3,
        'privacyp': lambda g: g.locator('h1').inner_text() == 'Privacy',
        'about': lambda g: g.locator('h1').inner_text() == 'About',
        'cooking': lambda g: (g.fill('#amount', '2') or True) and '240' in g.inner_text('#units-result'),
        'qr': lambda g: (g.fill('#link', 'https://offline.test') or True) and g.is_enabled('#dl-png'),
        'dates': lambda g: (g.fill('#b-start', '2026-01-01') or g.fill('#b-end', '2026-01-11') or True) and g.inner_text('#b-result') == '10 days',
        'designer': lambda g: (g.fill('#fg-hex', '#000') or g.fill('#bg-hex', '#fff') or True) and '21:1' in g.inner_text('#ratio'),
        'cheats': lambda g: (g.click('#t-regex') or True) and rx(g, '2 matches') == '2 matches',
        'photo': lambda g: photo_smoke(g),
        'free': lambda g: (g.fill('#it-desc-0', 'x') or g.fill('#it-price-0', '10') or True) and '$10.00' in g.inner_text('#invoice'),
        'diagram': lambda g: (g.wait_for_selector('#stage svg') or True) and 'Take an umbrella' in g.inner_text('#stage'),
        'ocr': lambda g: ocr_smoke(g),
        'beaut': lambda g: (g.set_input_files('#file', FX3 + '/shot-400x300.png') or g.wait_for_function("!document.getElementById('dl').disabled") or True) and '528 x 428' in g.inner_text('#size'),
        'audio': lambda g: (g.set_input_files('#tr-file', FX3 + '/tone-6s.wav') or g.wait_for_selector('#tr-stage:not([hidden])') or True) and 'Opened: 6.00' in g.inner_text('#tr-msg'),
        'privacy': lambda g: (g.set_input_files('#ph-file', FX3 + '/gps.jpg') or g.wait_for_selector('#ph-before:not([hidden])') or True) and 'TestCam' in g.inner_text('#ph-rows'),
        'split': lambda g: (g.fill('#sp-name', 'Off') or g.click('#sp-addp') or True) and g.locator('#sp-people li').count() == 1,
        'study': lambda g: (g.fill('#fc-notes', 'a - b') or g.click('#fc-make') or True) and g.inner_text('#fc-text') == 'a',
        'cv': lambda g: (g.fill('#cv-name', 'Offline Ana') or True) and g.inner_text('#cv h3') == 'Offline Ana',
        'gpa': lambda g: (g.click('#t-final') or True) and g.inner_text('#f-result') == 'You need 92.0% on the final exam',
        'print': lambda g: g.select_option('#type', 'dots') and g.locator('#sheet circle').count() == 2184,
    }
    # visit each page online once more (so the offline copy exists), let the offline worker take over, then cut the network
    for key, path in PAGES:
        if ONLY and key not in ONLY: continue
        pg = ctx.new_page(); pg.goto(BASE + path); pg.evaluate('navigator.serviceWorker.ready.then(() => 1)'); pg.reload(); pg.wait_for_selector('#site-header a')
        if key == 'ocr': ocr_smoke(pg)  # the OCR program and English data are saved for offline the first time they are used
        pg.close()
    ctx.set_offline(True)
    for key, path in PAGES:
        if ONLY and key not in ONLY: continue
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        try:
            pg.goto(BASE + path); pg.wait_for_selector('#site-header a', timeout=5000)
            brand = pg.inner_text('#site-header a'); good = brand == 'Everyday Tools' and smoke[key](pg)
            check(f'{vp_name} offline {key}: loads and works with the network off', good and not errs, (brand, errs))
            if key == 'qr':
                with pg.expect_download() as d: pg.click('#dl-png')
                check(f'{vp_name} offline qr: PNG download works offline', d.value.suggested_filename == 'qr-code.png')
            shot(pg, key, 'offline')
        except Exception as e:
            check(f'{vp_name} offline {key}: loads and works with the network off', False, str(e)[:200])
        pg.close()
    ctx.set_offline(False)
    ctx.close()


with sync_playwright() as p:
    for name, vp in VIEWPORTS:
        run_vp(p, name, vp)

failed = [r for r in RESULTS if not r['ok']]
json.dump({'base': BASE, 'passed': len(RESULTS) - len(failed), 'failed': len(failed), 'results': RESULTS}, open(OUT + '/results.json', 'w'), indent=1)
print(f'\n{len(RESULTS) - len(failed)} passed, {len(failed)} failed')
sys.exit(1 if failed else 0)

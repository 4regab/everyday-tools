// Site checks. Run from anywhere: node tools/check.mjs   (add --write to rebuild sitemap.xml and robots.txt first)
// No npm needed. Exits 1 if any check fails.
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const data = JSON.parse(read('tools.json'));
const base = data.site.baseUrl;
const ready = data.tools.filter((t) => t.status === 'ready');

if (process.argv.includes('--write')) {
  const urls = [base, base + 'about/', base + 'contact/', base + 'privacy/', base + 'licenses/', ...ready.map((t) => base + 'tools/' + t.slug + '/')];
  writeFileSync(join(root, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + urls.map((u) => '  <url><loc>' + u + '</loc></url>').join('\n') + '\n</urlset>\n');
  writeFileSync(join(root, 'robots.txt'), 'User-agent: *\nAllow: /\n\nSitemap: ' + base + 'sitemap.xml\n');
}

let fails = 0;
const ok = (cond, msg) => { if (!cond) fails++; console.log((cond ? 'PASS ' : 'FAIL ') + msg); };

// 1. Every tool in tools.json
const sitemap = existsSync(join(root, 'sitemap.xml')) ? read('sitemap.xml') : '';
ok(data.tools.length === 17, 'tools.json lists ' + data.tools.length + ' tools (expect 17)');
ok(new Set(data.tools.map((t) => t.slug)).size === data.tools.length, 'slugs are unique');
for (const t of data.tools) {
  if (t.status !== 'ready') {
    ok(!existsSync(join(root, 'tools', t.slug)), '#' + t.n + ' ' + t.slug + ': coming soon, no folder yet');
    continue;
  }
  const f = 'tools/' + t.slug + '/index.html';
  const has = existsSync(join(root, f));
  ok(has, '#' + t.n + ' ' + t.slug + ': folder and index.html exist');
  if (!has) continue;
  const html = read(f);
  ok(/<title>[^<]{5,}<\/title>/.test(html), '#' + t.n + ' ' + t.slug + ': has a title');
  ok(/<meta name="description" content="[^"]{30,}"/.test(html), '#' + t.n + ' ' + t.slug + ': has a meta description');
  ok(/<h2[^>]*>[^]*?How it works[^]*?<\/h2>/.test(html), '#' + t.n + ' ' + t.slug + ': has a How it works section');
  ok(sitemap.includes('<loc>' + base + 'tools/' + t.slug + '/</loc>'), '#' + t.n + ' ' + t.slug + ': is in sitemap.xml');
}
ok(['', 'licenses/', 'about/', 'contact/', 'privacy/'].every((u) => sitemap.includes('<loc>' + base + u + '</loc>')), 'sitemap.xml lists the home, about, contact, privacy and licenses pages');
ok(existsSync(join(root, '.nojekyll')), '.nojekyll exists');
ok(!!data.site.name, 'site name is set once, in tools.json');

// 2. Vendor folders keep their license
for (const d of readdirSync(join(root, 'vendor'))) ok(existsSync(join(root, 'vendor', d, 'LICENSE')), 'vendor/' + d + ' has a LICENSE file');

// 3. Files to scan (ours only; vendor/, .bin and .git are skipped)
const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    if (['vendor', '.bin', '.git', 'node_modules'].includes(n)) continue;
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p); else if (/\.(html|js|css|mjs)$/.test(n)) files.push(p);
  }
})(root);

const NS = 'http://www.w3.org/2000/svg'; // an XML name, not a request
const bad = [];
for (const p of files) {
  const rel = relative(root, p), s = readFileSync(p, 'utf8');
  if (rel.startsWith('tools/check.') || rel === 'tools/e2e.py') continue;
  if (rel.endsWith('.html')) {
    for (const m of s.matchAll(/\b(?:src|href|action|poster|srcset|data)\s*=\s*["']\s*(?!https:\/\/github\.com\/4regab\/everyday-tools)(?:https?:)?\/\//gi)) bad.push(rel + ': ' + m[0]); // links to our own GitHub project are clicks, never loaded
    for (const m of s.matchAll(/url\(\s*["']?\s*(?:https?:)?\/\//gi)) bad.push(rel + ': ' + m[0]);
  }
  if (rel.endsWith('.css')) for (const m of s.matchAll(/(?:url\(|@import)\s*["']?\s*(?:https?:)?\/\//gi)) bad.push(rel + ': ' + m[0]);
  if (rel.endsWith('.js')) {
    for (const m of s.matchAll(/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s'"`)]*/gi)) {
      if (m[0].startsWith(NS) || m[0].startsWith('//www.w3.org/2000/svg') || /^\/\/\s/.test(m[0])) continue;
      // text inside comments or prose such as "e.g. example.com" is not a request; flag only absolute URLs
      if (m[0].startsWith('https://github.com/4regab/everyday-tools')) continue; // the link the Contact page opens when a person clicks it; the page itself never requests it
      if (/^https?:\/\//i.test(m[0])) bad.push(rel + ': ' + m[0]);
    }
  }
}
ok(bad.length === 0, 'no page, script or style loads anything from another host (' + files.length + ' files scanned)' + (bad.length ? '\n  ' + bad.join('\n  ') : ''));

// 4. All user text goes on the page with textContent
const unsafe = [];
for (const p of files) {
  const rel = relative(root, p);
  if (!rel.endsWith('.js') || rel === 'sw.js') continue;
  if (/\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/.test(readFileSync(p, 'utf8'))) unsafe.push(rel);
}
ok(unsafe.length === 0, 'no innerHTML / outerHTML / insertAdjacentHTML / document.write in our scripts' + (unsafe.length ? ': ' + unsafe.join(', ') : ''));

// 5. Privacy promise and relative links
ok(read('assets/site.js').includes('Your files and text never leave your device.'), 'footer has the exact privacy promise');
const abs = [];
for (const p of files) if (p.endsWith('.html')) for (const m of readFileSync(p, 'utf8').matchAll(/\b(?:src|href)\s*=\s*"(\/[^"]*)"/g)) abs.push(relative(root, p) + ': ' + m[1]);
ok(abs.length === 0, 'no root-absolute links (relative links only)' + (abs.length ? ': ' + abs.join(', ') : ''));

// 6. Fix round 1
import { spawnSync } from 'node:child_process';
const nt = spawnSync(process.execPath, [join(root, 'tools', 'num.test.mjs')], { encoding: 'utf8' });
ok(nt.status === 0, 'number reader unit tests pass (tools/num.test.mjs): ' + ((nt.stdout || '').trim().split('\n').pop()));
const readers = [], oldParsers = [];
for (const t of ready) {
  const js = join(root, 'tools', t.slug, 'tool.js');
  if (!existsSync(js)) continue;
  const src = readFileSync(js, 'utf8'), html = read('tools/' + t.slug + '/index.html');
  if (/ET\.num\b|ET\.numError/.test(src) && !/assets\/num\.js/.test(html)) readers.push(t.slug);
  if (/replace\(\s*','\s*,\s*'\.'\s*\)/.test(src)) oldParsers.push(t.slug);
}
for (const f of ['photo-size-fixer/crop.js', 'photo-size-fixer/pdf.js']) if (/replace\(\s*','\s*,\s*'\.'\s*\)/.test(read('tools/' + f))) oldParsers.push(f);
ok(readers.length === 0, 'every page that reads numbers loads assets/num.js' + (readers.length ? ': ' + readers.join(', ') : ''));
ok(oldParsers.length === 0, 'no tool turns a comma into a dot by itself (all use the shared reader)' + (oldParsers.length ? ': ' + oldParsers.join(', ') : ''));
const lic = read('licenses/index.html');
ok(['cmaps', 'iccs'].every((d) => lic.includes('../vendor/pdfjs/' + d + '/LICENSE') && existsSync(join(root, 'vendor/pdfjs', d, 'LICENSE'))), 'licenses page links the PDF.js cmaps and iccs license files');
ok(/const CACHE = 'everyday-tools-v(?:[4-9]|\d{2,})'/.test(read('sw.js')), 'service worker cache version is v4 or newer');
const chk = []; // checkboxes must sit inside a label (the label is the 44 px tap target)
for (const t of ready) {
  const h = read('tools/' + t.slug + '/index.html');
  for (const m of h.matchAll(/<input[^>]*type="checkbox"[^>]*>/g)) { const before = h.slice(0, m.index); if (before.lastIndexOf('<label') < before.lastIndexOf('</label>') || before.lastIndexOf('<label') < 0) chk.push(t.slug); }
}
ok(chk.length === 0, 'every checkbox in the page files sits inside a label' + (chk.length ? ': ' + chk.join(', ') : ''));

// 7. Fix round 2
ok(/const CACHE = 'everyday-tools-v(?:[5-9]|\d{2,})'/.test(read('sw.js')), 'service worker cache version is v5 or newer');
ok(read('sw.js').includes("'assets/regex-worker.js'") && existsSync(join(root, 'assets/regex-worker.js')), 'the regex worker file exists and is in the offline list');
ok(/new Worker\('\.\.\/\.\.\/assets\/regex-worker\.js'\)/.test(read('tools/cheat-sheets/tool.js')) && !/\bmatchAll\(/.test(read('tools/cheat-sheets/tool.js')), 'the regex tester matches in the worker, not on the page');
const qty = [];
for (const t of ready) { const h = read('tools/' + t.slug + '/index.html'); if (/data-qty/.test(h) && !/assets\/num\.js/.test(h)) qty.push(t.slug); }
ok(qty.length === 0, 'every page with a data-qty box loads assets/num.js (it shows the 1.000 hint)' + (qty.length ? ': ' + qty.join(', ') : ''));
ok(/id="cv-autosave"[^>]*checked/.test(read('tools/cv-builder/index.html')), 'CV builder has the Save as I type switch, on by default');

// 8. Fix round 3
ok(/const CACHE = 'everyday-tools-v(?:[6-9]|\d{2,})'/.test(read('sw.js')), 'service worker cache version is v6 or newer');
ok(/@media print\{[^}]*#site-header/.test(read('assets/styles.css')), 'the shared stylesheet hides the site header, footer, buttons and tabs when printing');
ok(/#pv-h\s*\{\s*display:\s*none/.test(read('tools/cv-builder/index.html')), 'CV builder hides the Preview heading when printing');
ok(['study-kit', 'bill-splitter'].every((s) => /@media print/.test(read('tools/' + s + '/index.html'))), 'study kit and bill splitter have their own print rules');
ok(/MAX_PAGES = PS\.lowMemory \? 15 : 30/.test(read('tools/photo-size-fixer/pdf.js')) && /c\.width = c\.height = 0/.test(read('tools/photo-size-fixer/pdf.js')), 'PDF shrink: 15-page limit on iPhone and Safari, one page at a time, canvas freed after each page');
ok(/DECODE_MS = 20000/.test(read('tools/audio-tools/tool.js')) && /could not read this file in time/.test(read('tools/audio-tools/tool.js')), 'audio decode stops waiting after 20 seconds with a plain message');
ok(/id="rc-wav"/.test(read('tools/audio-tools/index.html')) && /Download WAV \(shows the length\)/.test(read('tools/audio-tools/index.html')), 'voice recorder offers Download WAV (shows the length)');
const liveIds = { 'photo-size-fixer': ['crop-warn', 'crop-dl-info', 'img-alpha-note'], 'privacy-checker': ['ph-warn', 'pw-warn', 'pw-time', 'ph-map-note'], 'date-calculators': ['c-status', 'h-note'], 'study-kit': ['pm-phase'], 'qr-code-maker': ['info'], 'text-to-diagram': ['png-note', 'count'], 'audio-tools': ['ex-info'], 'printables': ['count'], 'cooking-converter': ['density-note'], 'screenshot-beautifier': ['size'] };
const notLive = [];
for (const [slug, ids] of Object.entries(liveIds)) { const h = read('tools/' + slug + '/index.html'); for (const i of ids) if (!new RegExp('id="' + i + '"[^>]*data-live="(status|alert)"').test(h)) notLive.push(slug + '#' + i); }
ok(notLive.length === 0 && /data-live/.test(read('assets/site.js')), 'the changing notes are marked data-live and site.js turns them into live regions after load' + (notLive.length ? ': ' + notLive.join(', ') : ''));
const heicUsers = ['photo-size-fixer/tool.js', 'photo-to-text/tool.js', 'screenshot-beautifier/tool.js', 'privacy-checker/tool.js'].filter((f) => !/ET\.heicMessage/.test(read('tools/' + f)));
ok(heicUsers.length === 0 && /ET\.HEIC_MESSAGE = 'This is a HEIC photo, and this browser cannot open it here\./.test(read('assets/site.js')), 'all five photo tools use the one shared HEIC message function (the ID photo tab goes through photo-size-fixer)' + (heicUsers.length ? ': ' + heicUsers.join(', ') : ''));
const oldHeic = files.filter((p) => /tools\/.*\.js$/.test(p) && /heic\|heif/i.test(readFileSync(p, 'utf8')) && !p.includes('e2e')).map((p) => relative(root, p));
ok(oldHeic.length === 0, 'no tool finds HEIC by file name or type any more' + (oldHeic.length ? ': ' + oldHeic.join(', ') : ''));
ok(/could not read this ' \+ kind \+ ' file/.test(read('tools/audio-tools/tool.js')), 'video message names the real container');
ok(!/mermaid\.min\.js/.test(read('tools/text-to-diagram/index.html')) && /Loading the diagram tool\.\.\./.test(read('tools/text-to-diagram/index.html')) && /vendor\/mermaid\/mermaid\.min\.js/.test(read('tools/text-to-diagram/tool.js')), 'Mermaid is loaded by tool.js on first use, not by the page, and the page says it is loading');
ok(/pm-sound-note/.test(read('tools/study-kit/index.html')) && /r\.catch\(noSound\)/.test(read('tools/study-kit/tool.js')), 'Pomodoro: no audio device gives a quiet note and no unhandled error');
ok(/input\[type=date\]:focus/.test(read('assets/input.css')) && /input\[type=date\]:focus/.test(read('assets/styles.css')), 'date and time boxes have a focus outline rule');

// 9. Redesign (v7): design system, UI SDK, ad slots (off), contact pages
const CATS = ['Everyday', 'Photos and files', 'Money and work', 'Study', 'Developer and design', 'Privacy'];
ok(data.tools.every((t) => CATS.includes(t.category) && t.short && t.short.length <= 70), 'every tool has a category from the list and a short line of at most 70 characters');
ok(/const CACHE = 'everyday-tools-v(?:[7-9]|\d{2,})'/.test(read('sw.js')), 'service worker cache version is v7 or newer');
const cfg = read('assets/config.js');
ok(/ads:\s*{\s*enabled:\s*false,[^}]*test:\s*false/.test(cfg), 'ads are OFF by default and test mode is off (assets/config.js)');
ok(/contact:\s*{\s*email:\s*''/.test(cfg), 'contact.email is empty in assets/config.js');
ok(/\[data-ad-slot\]\{display:none\}/.test(read('assets/styles.css')) && /@media print\{[^}]*\[data-ad-slot\]/.test(read('assets/styles.css')), 'ad slots are display:none by default and never print');
const slotBad = [];
for (const t of ready) {
  const h = read('tools/' + t.slug + '/index.html');
  const n = (h.match(/data-ad-slot=/g) || []).length, at = h.indexOf('data-ad-slot="rectangle"'), how = h.indexOf('id="how"');
  const tabsEnd = h.lastIndexOf('</ui-tabs>');
  if (n !== 1 || at < 0 || !(at < how) || !(at > tabsEnd) || !/<h2 id="limits">/.test(h) || !/data-tool="/.test(h) || !/assets\/theme\.js/.test(h) || !/assets\/ui\.js/.test(h)) slotBad.push(t.slug);
}
ok(slotBad.length === 0, 'each tool page has one 300x250 ad slot after the tool and before How it works (never inside tabs), a Limits section, the theme script and the UI SDK script' + (slotBad.length ? ': ' + slotBad.join(', ') : ''));
const noAds = ['about', 'contact', 'privacy', 'licenses'].filter((d) => existsSync(join(root, d, 'index.html')) && /data-ad-slot/.test(read(d + '/index.html')));
ok(noAds.length === 0 && ['about', 'contact', 'privacy'].every((d) => existsSync(join(root, d, 'index.html'))), 'about, contact and privacy pages exist and have no ad slot (nor licenses)' + (noAds.length ? ': ' + noAds.join(', ') : ''));
ok((read('index.html').match(/data-ad-slot="banner"/g) || []).length === 1, 'the hub has one banner ad slot');
ok(!/contact|privacy|about/i.test(read('assets/site.js').split('// Page shell')[1].split('const footer')[0]), 'the header has no contact, privacy or about link (footer only)');
ok(existsSync(join(root, 'ADS.md')), 'ADS.md exists');
const sdk = readdirSync(join(root, 'vendor/ui-sdk/web')).filter((n) => n.endsWith('.js'));
ok(sdk.length === 3 && !/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|https?:\/\//.test(['tabs', 'collapsible', 'segmented-control'].map((n) => read('vendor/ui-sdk/web/' + n + '.js')).join('')), 'UI SDK: three entry files, none makes a request or names a web address');
ok(/ui-sdk/.test(read('licenses/index.html')) && /vendor\/ui-sdk\/LICENSE/.test(read('licenses/index.html')), 'the licenses page lists the UI SDK');
const swList = read('sw.js'); const missing = [];
for (const m of swList.matchAll(/'((?:vendor\/ui-sdk|assets)\/[^']+)'/g)) if (!existsSync(join(root, m[1]))) missing.push(m[1]);
ok(missing.length === 0, 'every UI SDK and assets file in the offline list exists' + (missing.length ? ': ' + missing.join(', ') : ''));
console.log(fails ? '\n' + fails + ' check(s) FAILED' : '\nAll checks passed');
process.exit(fails ? 1 : 0);

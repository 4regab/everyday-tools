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
  const urls = [base, base + 'licenses/', ...ready.map((t) => base + 'tools/' + t.slug + '/')];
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
  ok(/<h2[^>]*>How it works<\/h2>/.test(html), '#' + t.n + ' ' + t.slug + ': has a How it works section');
  ok(sitemap.includes('<loc>' + base + 'tools/' + t.slug + '/</loc>'), '#' + t.n + ' ' + t.slug + ': is in sitemap.xml');
}
ok(sitemap.includes('<loc>' + base + '</loc>') && sitemap.includes('<loc>' + base + 'licenses/</loc>'), 'sitemap.xml lists the home and licenses pages');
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
    for (const m of s.matchAll(/\b(?:src|href|action|poster|srcset|data)\s*=\s*["']\s*(?:https?:)?\/\//gi)) bad.push(rel + ': ' + m[0]);
    for (const m of s.matchAll(/url\(\s*["']?\s*(?:https?:)?\/\//gi)) bad.push(rel + ': ' + m[0]);
  }
  if (rel.endsWith('.css')) for (const m of s.matchAll(/(?:url\(|@import)\s*["']?\s*(?:https?:)?\/\//gi)) bad.push(rel + ': ' + m[0]);
  if (rel.endsWith('.js')) {
    for (const m of s.matchAll(/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s'"`)]*/gi)) {
      if (m[0].startsWith(NS) || m[0].startsWith('//www.w3.org/2000/svg') || /^\/\/\s/.test(m[0])) continue;
      // text inside comments or prose such as "e.g. example.com" is not a request; flag only absolute URLs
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

console.log(fails ? '\n' + fails + ' check(s) FAILED' : '\nAll checks passed');
process.exit(fails ? 1 : 0);

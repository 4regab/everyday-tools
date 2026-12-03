/* Offline copy. Network first, so updates show up; falls back to the saved copy when offline.
   Only same-host GET requests are saved. Bump CACHE to drop old copies. */
const CACHE = 'everyday-tools-v5';

// Step 2 and 3 pages are saved on install, so they work offline even before first use.
// Step 3 heavy libraries (Mermaid, OCR program and English data, password rater) are NOT listed here, so a first visit stays light;
// they are saved the first time the page asks for them. Step 1 pages are saved when first opened. Missing files are skipped, not fatal.
const PRECACHE = [
  'assets/num.js', 'assets/regex-worker.js',
  'tools/photo-size-fixer/', 'tools/photo-size-fixer/index.html', 'tools/photo-size-fixer/tool.js', 'tools/photo-size-fixer/crop.js', 'tools/photo-size-fixer/pdf.js',
  'tools/printables/', 'tools/printables/index.html', 'tools/printables/tool.js',
  'tools/bill-splitter/', 'tools/bill-splitter/index.html', 'tools/bill-splitter/tool.js',
  'tools/study-kit/', 'tools/study-kit/index.html', 'tools/study-kit/tool.js',
  'tools/cv-builder/', 'tools/cv-builder/index.html', 'tools/cv-builder/tool.js',
  'tools/freelancer-kit/', 'tools/freelancer-kit/index.html', 'tools/freelancer-kit/tool.js',
  'tools/gpa-calculator/', 'tools/gpa-calculator/index.html', 'tools/gpa-calculator/tool.js',
  'tools/text-to-diagram/', 'tools/text-to-diagram/index.html', 'tools/text-to-diagram/tool.js',
  'tools/photo-to-text/', 'tools/photo-to-text/index.html', 'tools/photo-to-text/tool.js',
  'tools/screenshot-beautifier/', 'tools/screenshot-beautifier/index.html', 'tools/screenshot-beautifier/tool.js',
  'tools/audio-tools/', 'tools/audio-tools/index.html', 'tools/audio-tools/tool.js',
  'tools/privacy-checker/', 'tools/privacy-checker/index.html', 'tools/privacy-checker/tool.js',
  'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs', 'vendor/pdf-lib/pdf-lib.min.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(PRECACHE.map((u) => c.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
);

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || Response.error()))
  );
});

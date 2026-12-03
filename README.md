# Everyday Tools

Small free tools that run in the browser. No sign-up. Plain HTML, CSS and JavaScript.

- `tools.json`: the list of all 17 tools and the site name (change the name here only).
- `tools/<slug>/index.html`: one folder per tool.
- `assets/`: shared script and styles. `assets/styles.css` is built by `tools/build-css.sh` (Tailwind standalone program, no npm).
- `vendor/<name>/`: copied libraries, each with its LICENSE file (QR code, Tailwind, PDF.js, pdf-lib).
- `sw.js`: offline copy. Step 2 pages and the PDF libraries are listed in `PRECACHE`; add new tool files there.
- `node tools/check.mjs [--write]`: checks every tool is listed, has a title, description and sitemap entry, and that nothing loads from another host. `--write` rebuilds `sitemap.xml`.
- `python3 tools/e2e.py <base-url> <out-dir>`: browser test of every page (phone and desktop sizes, offline).
- Local preview: `python3 -m http.server 8080 --bind 127.0.0.1 --directory .`

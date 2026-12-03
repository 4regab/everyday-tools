# Everyday Tools

A free website with 17 small tools that run in the browser. No sign-up, no server, no tracking. Plain HTML, CSS and JavaScript. Files and text stay on the visitor's device. Live at https://4regab.github.io/everyday-tools/ (GitHub Pages, published from the branch `crew/four/everyday-tools`).

## What is in the folders

- `tools.json`: the list of all 17 tools and the site name (change the name here only). The hub page reads it.
- `tools/<slug>/index.html` and `tool.js`: one folder per tool.
- `assets/`: shared script and styles. `assets/styles.css` is built by `tools/build-css.sh` (Tailwind standalone program in `.bin/`, not in git; see the script for the download).
- `vendor/<name>/`: copied libraries, each with its LICENSE file: qrcodegen, tailwindcss, pdfjs, pdf-lib, mermaid (11.17.2), tesseract (Tesseract.js 6.0.1, core 6.1.2, English data), zxcvbn (4.4.2). The Third-party licenses page lists them.
- `sw.js`: offline copy (service worker). Add new page files to `PRECACHE`. Heavy libraries are saved the first time a tool uses them.
- `sitemap.xml`, `robots.txt`: rebuilt by `node tools/check.mjs --write`.

## Run the checks

1. Static check (no browser): `node tools/check.mjs`. Checks that all 17 tools are listed and ready, each page has a title, description and "How it works", each is in the sitemap, each vendor folder has a LICENSE, nothing loads from another host, no `innerHTML`, and the footer promise is exact. Add `--write` to rebuild the sitemap first.
2. Browser check: `python3 tools/e2e.py <base-url> <out-dir>`. Needs python3 with `playwright`, `Pillow`, and a Chromium (set `CHROME=/path/to/chrome`). Optional `cv2` reads QR codes back. It opens every page at 390x844 (phone) and 1280x800 (desktop), uses each tool with real inputs, and fails on any request to a host other than the one tested. It also repeats the pages with the network off. Screenshots and `results.json` go to `<out-dir>`. Set `ONLY=diagram,ocr,beaut,audio,privacy` to run only some sections.
   - Test files: `FIXTURES` (older tools) and `FIXTURES3` (Step 3: OCR picture, test WAV, test MP4 and WebM with sound, JPEG with GPS). They are kept outside this repo, in the build notes folder.
3. Number reader tests: `node tools/num.test.mjs` (the shared reader is `assets/num.js`; `check.mjs` runs it too). `ONLY=fix1` runs only the fix-round-1 browser tests, `ONLY=fix2` only the fix-round-2 ones; `VP=desktop` runs one screen size.
4. Local preview: `python3 -m http.server 8080 --bind 127.0.0.1 --directory .`, then run the browser check against `http://127.0.0.1:8080/`.

## Move the site to main

The site is published from the branch `crew/four/everyday-tools`. There is no `main` branch yet. Run these three steps yourself in a clone of the repo:

```
git fetch origin
git push origin origin/crew/four/everyday-tools:refs/heads/main
```

Then on GitHub: Settings, Pages, Build and deployment, Branch: `main`, folder `/ (root)`, Save. The address stays the same. After the page works from `main`, you can delete the old branch:

```
git push origin --delete crew/four/everyday-tools
```

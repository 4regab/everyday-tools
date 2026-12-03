# Everyday Tools

A free website with 17 small tools that run in the browser. No sign-up, no server, no tracking. Plain HTML, CSS and JavaScript. Files and text stay on the visitor's device. Live at https://4regab.github.io/everyday-tools/ (GitHub Pages, published from the branch `crew/four/everyday-tools`).

## What is in the folders

- `tools.json`: the list of all 17 tools (with a category and a one-line summary for the hub) and the site name (change the name here only). The hub page reads it.
- `assets/config.js`: the one place for site settings: ads (off by default), test mode for ad boxes, and the contact email (empty). See `ADS.md`.
- `contact/`, `privacy/`, `about/`: plain pages, linked from the footer only. `contact/` opens a prefilled GitHub issue.
- `tools/<slug>/index.html` and `tool.js`: one folder per tool.
- `assets/`: shared scripts and styles. The design system (colors, type scale, spacing, radius, shadow, light and dark themes) is the variables at the top of `assets/input.css`; `tailwind.config.js` reads them. `assets/styles.css` is built by `tools/build-css.sh` (Tailwind standalone program in `.bin/`, not in git; see the script for the download). `theme.js` sets Light, Dark or System before the page is drawn; `ui.js` starts the UI SDK; `icons.js` draws the small icons.
- `vendor/ui-sdk/`: Vercel's UI SDK (web components, plain files, no build step) for tabs, the open-and-close sections, the theme switch and the hub category filter. See its README.
- `vendor/<name>/`: copied libraries, each with its LICENSE file: qrcodegen, tailwindcss, pdfjs, pdf-lib, ui-sdk (0.1.0-beta.23), mermaid (11.17.2), tesseract (Tesseract.js 6.0.1, core 6.1.2, English data), zxcvbn (4.4.2). The Third-party licenses page lists them.
- `sw.js`: offline copy (service worker). Add new page files to `PRECACHE`. Heavy libraries are saved the first time a tool uses them.
- `sitemap.xml`, `robots.txt`: rebuilt by `node tools/check.mjs --write`.

## Run the checks

1. Static check (no browser): `node tools/check.mjs`. Checks that all 17 tools are listed and ready, each page has a title, description and "How it works", each is in the sitemap, each vendor folder has a LICENSE, nothing loads from another host, no `innerHTML`, and the footer promise is exact. Add `--write` to rebuild the sitemap first.
2. Browser check: `python3 tools/e2e.py <base-url> <out-dir>`. Needs python3 with `playwright`, `Pillow`, and a Chromium (set `CHROME=/path/to/chrome`). Optional `cv2` reads QR codes back. It opens every page at 390x844 (phone) and 1280x800 (desktop), uses each tool with real inputs, and fails on any request to a host other than the one tested. It also repeats the pages with the network off. Screenshots and `results.json` go to `<out-dir>`. Set `ONLY=diagram,ocr,beaut,audio,privacy` to run only some sections (`step1` is the hub, licenses and the first five tools, `redesign` is the contact pages, theme switch, hub filter, ad boxes and layout-shift checks). `VP=small|phone|desktop` picks 360x740, 390x844 or 1280x800, and `THEME=light|dark` sets the browser colour setting (the site's System choice follows it).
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

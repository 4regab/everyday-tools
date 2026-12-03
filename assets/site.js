/* Shared page shell and small helpers.
   The site name lives in ONE place: tools.json -> site.name.
   All text from users or data goes onto the page with textContent (never as raw HTML). */
(function () {
  'use strict';
  const root = document.body.dataset.root || '';
  const ET = (window.ET = { root });

  // Make an element. attrs: class, text, or any attribute. kids: nodes or strings (strings become text nodes).
  ET.el = function (tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'text') e.textContent = v;
      else if (k === 'class') e.className = v;
      else e.setAttribute(k, v);
    }
    for (const c of kids) e.append(c);
    return e;
  };

  // Polite screen-reader announcements.
  const live = ET.el('div', { class: 'sr-only', 'aria-live': 'polite', role: 'status' });
  document.body.append(live);
  ET.say = (msg) => {
    live.textContent = '';
    setTimeout(() => (live.textContent = msg), 50);
  };

  // Copy text. Falls back to a hidden textarea if the clipboard API is blocked.
  ET.copy = async function (text, btn) {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch (e) {
      const t = ET.el('textarea', { 'aria-hidden': 'true', tabindex: '-1' });
      t.value = text;
      t.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.append(t);
      t.select();
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      t.remove();
    }
    if (btn) {
      if (!btn.dataset.label) btn.dataset.label = btn.textContent;
      btn.textContent = ok ? 'Copied' : 'Copy failed';
      clearTimeout(btn._t);
      btn._t = setTimeout(() => (btn.textContent = btn.dataset.label), 1500);
    }
    ET.say(ok ? 'Copied' : 'Copy failed');
    return ok;
  };

  // Download a Blob as a file.
  ET.download = function (blob, name) {
    const a = ET.el('a', { download: name });
    a.href = URL.createObjectURL(blob);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  // Big pastes into a textarea. The browser's own insert is very slow for long text (about 10 s for 2,000 lines),
  // so text of 2,000 characters or more is put in directly. Normal typing and short pastes are left alone.
  ET.fastPaste = function (ta) {
    ta.addEventListener('beforeinput', (e) => {
      if (!/^insert(Text|FromPaste|FromDrop)$/.test(e.inputType)) return;
      const text = e.data != null ? e.data : e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
      if (text.length < 2000) return;
      e.preventDefault();
      const a = ta.selectionStart, b = ta.selectionEnd, room = ta.maxLength >= 0 ? ta.maxLength - (ta.value.length - (b - a)) : Infinity;
      const ins = text.replace(/\r\n?/g, '\n').slice(0, Math.max(0, room));
      ta.value = ta.value.slice(0, a) + ins + ta.value.slice(b);
      ta.setSelectionRange(a + ins.length, a + ins.length);
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  // HEIC and HEIF photos: found by the first bytes of the file (an 'ftyp' box with a HEIC brand), never by the file name or type.
  // The browser gets to try the file first (Safari can open HEIC). Resolves to null when the file is not HEIC,
  // '' when it is HEIC and this browser can open it, or the one message below when it cannot. All five photo tools use this.
  ET.HEIC_MESSAGE = 'This is a HEIC photo, and this browser cannot open it here. On iPhone, set Camera to Most Compatible, or share the photo as JPEG, then try again.';
  ET.heicMessage = async function (file) {
    let head;
    try { head = new Uint8Array(await file.slice(0, 12).arrayBuffer()); } catch (e) { return null; }
    const at = (a) => String.fromCharCode(...head.slice(a, a + 4));
    if (head.length < 12 || at(4) !== 'ftyp' || !['heic', 'heix', 'hevc', 'mif1', 'msf1'].includes(at(8))) return null;
    try { if (window.createImageBitmap) { (await createImageBitmap(file)).close(); return ''; } } catch (e) { /* try an image next */ }
    const url = URL.createObjectURL(file), img = new Image();
    img.src = url;
    try { await img.decode(); return ''; } catch (e) { return ET.HEIC_MESSAGE; } finally { URL.revokeObjectURL(url); }
  };

  // Tabs. listEl holds buttons with role=tab and aria-controls=<panel id>. Left/Right/Home/End keys move.
  // opts.onChange(id) runs after a tab is shown.
  ET.tabs = function (listEl, opts) {
    const tabs = [...listEl.querySelectorAll('[role=tab]')];
    const panelOf = (t) => document.getElementById(t.getAttribute('aria-controls'));
    function show(t, focus) {
      for (const x of tabs) {
        const on = x === t;
        x.setAttribute('aria-selected', on ? 'true' : 'false');
        x.tabIndex = on ? 0 : -1;
        panelOf(x).hidden = !on;
      }
      if (focus) t.focus();
      if (opts && opts.onChange) opts.onChange(t.getAttribute('aria-controls'));
    }
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => show(t, false));
      t.addEventListener('keydown', (e) => {
        const k = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
        if (k === undefined) return;
        e.preventDefault();
        show(tabs[(k + tabs.length) % tabs.length], true);
      });
    });
    return { show: (id) => { const t = tabs.find((x) => x.getAttribute('aria-controls') === id); if (t) show(t, false); return !!t; } };
  };

  // Page shell: header and footer, built from tools.json.
  ET.ready = fetch(root + 'tools.json')
    .then((r) => r.json())
    .then((data) => {
      ET.data = data;
      const name = data.site.name;
      const pageTitle = document.title;
      document.title = pageTitle + ' | ' + name;

      const header = document.getElementById('site-header');
      if (header) {
        header.className = 'border-b border-stone-300 bg-white';
        header.append(
          ET.el('div', { class: 'mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3' },
            ET.el('a', { href: root + 'index.html', class: 'min-h-11 py-2 text-xl font-bold text-teal-800', text: name }),
            ET.el('a', { href: root + 'index.html#tools', class: 'min-h-11 py-2 text-base font-semibold text-stone-800 underline', text: 'All tools' })));
      }

      const footer = document.getElementById('site-footer');
      if (footer) {
        footer.className = 'mt-12 border-t border-stone-300 bg-white';
        footer.append(
          ET.el('div', { class: 'mx-auto max-w-5xl space-y-2 px-4 py-6 text-sm text-stone-700' },
            ET.el('p', { class: 'text-base font-semibold text-stone-900', text: 'Your files and text never leave your device.' }),
            ET.el('p', { text: 'Every tool runs in your browser. This site is hosted on GitHub Pages, which sees normal page requests.' }),
            ET.el('p', {},
              ET.el('a', { href: root + 'licenses/index.html', class: 'inline-block min-h-11 py-2 underline', text: 'Third-party licenses' }))));
      }
      document.dispatchEvent(new Event('et-ready'));
      return data;
    })
    .catch(() => {
      const m = document.getElementById('main');
      if (m) m.prepend(ET.el('p', { class: 'card text-red-800', role: 'alert', text: 'Could not load tools.json. Open this site from a web address, not from a file.' }));
    });

  // Changing notes carry data-live="status" (or "alert"). They become live regions a moment after the page has loaded,
  // so text the page writes while it is loading is not read out; later changes are.
  Promise.all([ET.ready, new Promise((r) => (document.readyState === 'complete' ? r() : window.addEventListener('load', r)))]).then(() =>
    setTimeout(() => { for (const e of document.querySelectorAll('[data-live]')) e.setAttribute('role', e.dataset.live); }, 500));

  // Offline copy: a tiny service worker keeps pages you have opened.
  if ('serviceWorker' in navigator) navigator.serviceWorker.register(root + 'sw.js').catch(() => {});
})();

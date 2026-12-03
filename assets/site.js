/* Shared page shell and small helpers.
   The site name lives in ONE place: tools.json -> site.name.
   All text from users or data goes onto the page with textContent (never as raw HTML). */
(function () {
  'use strict';
  const root = document.body.dataset.root || '';
  const ET = (window.ET = Object.assign(window.ET || {}, { root }));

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

  // Tabs (UI SDK <ui-tabs>). listEl is the <ui-tabs-list>. Each tab button has id t-<name> and its panel has id p-<name>.
  // opts.onChange(panelId) runs after a tab is shown, by the user or by show(). show(panelId) returns false when there is no such tab.
  ET.tabs = function (listEl, opts) {
    const rootEl = listEl.closest('ui-tabs');
    const panels = [...rootEl.querySelectorAll('ui-tabs-panel')];
    const names = panels.map((p) => p.id.slice(2));
    rootEl.addEventListener('valuechange', (e) => { if (opts && opts.onChange) opts.onChange('p-' + e.detail.value); });
    return {
      show: (id) => {
        const name = id.slice(2);
        if (!names.includes(name)) return false;
        const up = customElements.get('ui-tabs') && rootEl instanceof customElements.get('ui-tabs');
        if (up) rootEl.value = name;
        else {
          // the UI SDK has not started yet: set the starting tab, and show the right panel meanwhile
          rootEl.setAttribute('default-value', name);
          for (const p of panels) p.hidden = p.id !== id;
        }
        if (opts && opts.onChange) opts.onChange(id);
        return true;
      },
    };
  };

  // Page shell: header and footer. Built at once, so nothing moves when tools.json arrives; the site name is filled in from tools.json.
  const brandName = ET.el('span');
  const header = document.getElementById('site-header');
  if (header) {
    header.className = 'site-header';
    const sw = ET.el('ui-segmented-control', { id: 'theme-switch', class: 'theme-switch', 'aria-label': 'Theme', 'default-value': window.ETTheme ? window.ETTheme.get() : 'system' });
    for (const [v, label, icon] of [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['system', 'System', 'system']]) {
      sw.append(ET.el('ui-segmented-control-item', { value: v, 'aria-label': label, title: label }, ET.icon(icon)));
    }
    const logo = ET.el('span', { class: 'inline-flex h-7 w-7 items-center justify-center rounded-md bg-accent text-accent-fg' });
    logo.append(ET.icon('logo'));
    header.append(
      ET.el('div', { class: 'site-header-in' },
        ET.el('a', { href: root + 'index.html', class: 'brand' }, logo, brandName),
        ET.el('nav', { class: 'nav', 'aria-label': 'Main' },
          ET.el('a', { href: root + 'index.html#search', class: 'navlink' }, ET.icon('search'), ET.el('span', { class: 'sr-only sm:not-sr-only', text: 'Search' })),
          ET.el('a', { href: root + 'index.html#tools', class: 'navlink hidden sm:inline-flex', text: 'All tools' }),
          sw)));
  }

  const footer = document.getElementById('site-footer');
  if (footer) {
    footer.className = 'site-footer';
    footer.dataset.wait = ''; // hidden until the page has finished filling itself, so it does not jump down from under the reader
    const slug = document.body.dataset.tool;
    const link = (href, text) => ET.el('a', { href: root + href, class: 'inline-flex min-h-11 min-w-11 items-center underline', text });
    footer.append(
      ET.el('div', { class: 'mx-auto max-w-5xl space-y-3 px-4 py-8 text-sm text-stone-700' },
        ET.el('p', { class: 'text-base font-semibold text-stone-900', text: 'Your files and text never leave your device.' }),
        ET.el('p', { text: 'Every tool runs in your browser. This site is hosted on GitHub Pages, which sees normal page requests.' }),
        ET.el('nav', { class: 'flex flex-wrap gap-x-5', 'aria-label': 'Footer' },
          link('about/index.html', 'About'), link('contact/index.html', 'Contact'), link('privacy/index.html', 'Privacy'), link('licenses/index.html', 'Third-party licenses'),
          slug ? link('contact/index.html?tool=' + encodeURIComponent(slug) + '#report', 'Report a problem with this tool') : '')));
  }

  // Ads are off by default. Only when switched on in assets/config.js (and not in test mode) is the ad file loaded. See ADS.md.
  const adCfg = (window.ET_CONFIG && window.ET_CONFIG.ads) || {};
  if (adCfg.enabled && !adCfg.test && document.querySelector('[data-ad-slot]')) document.head.append(ET.el('script', { src: root + 'assets/ads.js', defer: '' }));

  ET.ready = fetch(root + 'tools.json')
    .then((r) => r.json())
    .then((data) => {
      ET.data = data;
      const name = data.site.name;
      document.title = document.title + ' | ' + name;
      brandName.textContent = name;
      document.dispatchEvent(new Event('et-ready'));
      return data;
    })
    .catch(() => {
      const m = document.getElementById('main');
      if (m) m.prepend(ET.el('p', { class: 'card text-red-800', role: 'alert', text: 'Could not load tools.json. Open this site from a web address, not from a file.' }));
    });

  const showFooter = () => requestAnimationFrame(() => requestAnimationFrame(() => { if (footer) delete footer.dataset.wait; }));
  ET.ready.then(showFooter, showFooter);

  // Changing notes carry data-live="status" (or "alert"). They become live regions a moment after the page has loaded,
  // so text the page writes while it is loading is not read out; later changes are.
  Promise.all([ET.ready, new Promise((r) => (document.readyState === 'complete' ? r() : window.addEventListener('load', r)))]).then(() =>
    setTimeout(() => { for (const e of document.querySelectorAll('[data-live]')) e.setAttribute('role', e.dataset.live); }, 500));

  // Offline copy: a tiny service worker keeps pages you have opened.
  if ('serviceWorker' in navigator) navigator.serviceWorker.register(root + 'sw.js').catch(() => {});
})();

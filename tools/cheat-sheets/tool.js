/* Cheat sheets: build the tabs and rows from sheets.js; live regex tester on the regex sheet. */
(function () {
  'use strict';
  const { el, copy } = window.ET;
  const $ = (id) => document.getElementById(id);
  const sheets = window.SHEETS;
  const ids = Object.keys(sheets);
  const R_DEFAULT = '\\d{4}-\\d{2}-\\d{2}';

  // Tabs and panels
  for (const [i, k] of ids.entries()) {
    $('tablist').append(el('button', { class: 'tab', role: 'tab', id: 't-' + k, 'aria-controls': 'p-' + k, 'aria-selected': i === 0 ? 'true' : 'false', tabindex: i === 0 ? '0' : '-1', text: sheets[k].name }));
    const s = sheets[k];
    const panel = el('section', { class: 'card rounded-tl-none', id: 'p-' + k, role: 'tabpanel', 'aria-labelledby': 't-' + k });
    if (i > 0) panel.hidden = true;
    panel.append(el('p', { class: 'hint', text: s.note }));
    if (s.tester) panel.append(tester());
    const sid = 'q-' + k;
    panel.append(el('div', { class: 'mt-4' }, el('label', { class: 'label', for: sid, text: 'Search this sheet' }), el('input', { class: 'field', id: sid, type: 'search', autocomplete: 'off' })));
    const none = el('p', { class: 'mt-4 text-base', text: 'Nothing matches that search.' });
    none.hidden = true;
    const groups = [];
    for (const [title, rows] of s.groups) {
      const items = rows.map(([code, text]) => {
        const btn = el('button', { type: 'button', class: 'copy-btn shrink-0 self-start sm:self-auto', text: 'Copy', 'aria-label': 'Copy ' + code });
        btn.addEventListener('click', () => copy(code, btn));
        const li = el('li', { class: 'flex flex-col gap-2 border-b border-stone-200 py-3 sm:flex-row sm:items-center sm:justify-between' },
          el('div', { class: 'min-w-0' }, el('code', { class: 'code block', text: code }), el('span', { class: 'text-base text-stone-700', text })),
          btn);
        li.dataset.q = (code + ' ' + text).toLowerCase();
        return li;
      });
      const h = el('h2', { class: 'mt-6 text-lg font-bold', text: title });
      const ul = el('ul', {}, ...items);
      groups.push({ h, ul, items });
      panel.append(h, ul);
    }
    panel.append(none);
    panel.querySelector('#' + sid).addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase().split(/\s+/).filter(Boolean);
      let shown = 0;
      for (const g of groups) {
        let any = 0;
        for (const li of g.items) { const hit = q.every((w) => li.dataset.q.includes(w)); li.hidden = !hit; if (hit) any++; }
        g.h.hidden = g.ul.hidden = any === 0;
        shown += any;
      }
      none.hidden = shown > 0;
    });
    $('panels').append(panel);
  }
  const tabs = window.ET.tabs($('tablist'), { onChange: (id) => history.replaceState(null, '', '#' + id.slice(2)) });
  if (location.hash) tabs.show('p-' + location.hash.slice(1));

  // Regex tester (the browser's own RegExp). The match runs in a worker (assets/regex-worker.js) that is stopped after 1 second.
  let worker = null, job = 0, stopTimer = 0;
  const stopWorker = () => { clearTimeout(stopTimer); if (worker) { worker.terminate(); worker = null; } };
  function tester() {
    const flagBox = (f, label) => el('label', { class: 'flex min-h-11 items-center gap-2 text-base' }, el('input', { type: 'checkbox', class: 'h-6 w-6', id: 'rx-flag-' + f }), label);
    const wrap = el('div', { class: 'mt-4 rounded-lg border border-stone-300 bg-stone-50 p-4' },
      el('h2', { class: 'text-lg font-bold', text: 'Live tester' }),
      el('div', { class: 'mt-2' }, el('label', { class: 'label', for: 'rx-pattern', text: 'Pattern (without slashes)' }), el('input', { class: 'field font-mono', id: 'rx-pattern', type: 'text', autocomplete: 'off', spellcheck: 'false', value: R_DEFAULT })),
      el('div', { class: 'mt-2 flex flex-wrap gap-x-5' }, flagBox('i', 'Ignore case (i)'), flagBox('m', 'Line by line (m)'), flagBox('s', 'Dot matches new line (s)')),
      el('div', { class: 'mt-2' }, el('label', { class: 'label', for: 'rx-text', text: 'Test text' }), el('textarea', { class: 'field font-mono', id: 'rx-text', rows: '4' })),
      el('p', { class: 'result mt-3', id: 'rx-status', role: 'status' }),
      el('div', { class: 'mt-3 whitespace-pre-wrap break-words rounded-lg border border-stone-300 bg-white p-3 font-mono text-base', id: 'rx-view', 'aria-label': 'Text with matches marked' }),
      el('ol', { class: 'mt-3 list-decimal space-y-1 pl-6 text-base', id: 'rx-list' }));
    // Wait until it is in the page, then wire it.
    setTimeout(() => {
      $('rx-text').value = 'Order 2026-12-25 shipped on 2026-12-27.\nContact: sales@example.com';
      for (const id of ['rx-pattern', 'rx-text', 'rx-flag-i', 'rx-flag-m', 'rx-flag-s']) $(id).addEventListener('input', run);
      run();
    });
    return wrap;
  }
  function run() {
    const status = $('rx-status'), view = $('rx-view'), list = $('rx-list');
    stopWorker();
    const id = ++job;
    view.textContent = ''; list.textContent = '';
    const pat = $('rx-pattern').value, text = $('rx-text').value;
    if (!pat) { status.textContent = 'Type a pattern.'; view.textContent = text; return; }
    if (text.length > 20000) { status.textContent = 'Please test with less than 20,000 characters.'; return; }
    const flags = 'g' + ['i', 'm', 's'].filter((f) => $('rx-flag-' + f).checked).join('');
    try { new RegExp(pat, flags); } catch (e) { status.textContent = 'Not a valid pattern: ' + e.message; view.textContent = text; return; }
    // The pattern is valid. Match in the worker; a newer run or a 1 second limit stops the old one.
    worker = new Worker('../../assets/regex-worker.js');
    view.textContent = text;
    stopTimer = setTimeout(() => {
      stopWorker();
      status.textContent = 'This pattern is too slow on this text. Try a simpler pattern.';
    }, 1000);
    worker.onmessage = (ev) => {
      if (ev.data.id !== id) return;
      stopWorker();
      if (ev.data.error) { status.textContent = 'Not a valid pattern: ' + ev.data.error; return; }
      show(ev.data.found.map((m) => Object.assign([m.id0, ...m.groups], { index: m.index })), text);
    };
    worker.postMessage({ id, pat, flags, text });
  }
  function show(found, text) {
    const status = $('rx-status'), view = $('rx-view'), list = $('rx-list');
    view.textContent = ''; list.textContent = '';
    status.textContent = found.length === 0 ? 'No matches.' : found.length + (found.length >= 200 ? '+ matches (showing the first 200)' : found.length === 1 ? ' match' : ' matches');
    let pos = 0;
    for (const m of found) {
      if (m[0] === '') continue; // empty matches cannot be shown as highlights
      view.append(text.slice(pos, m.index), el('mark', { class: 'bg-amber-200 text-stone-900', text: m[0] }));
      pos = m.index + m[0].length;
    }
    view.append(text.slice(pos));
    found.forEach((m) => {
      const groups = m.slice(1).map((g, i) => ' group ' + (i + 1) + ': ' + (g === undefined ? '(none)' : '"' + g + '"')).join(',');
      list.append(el('li', { text: '"' + m[0] + '" at position ' + m.index + (groups ? ',' + groups : '') }));
    });
  }
})();

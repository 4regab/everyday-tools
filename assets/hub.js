/* Hub page: tool cards from tools.json, a search box (press / to focus) and category chips (UI SDK segmented control). */
(function () {
  'use strict';
  const { el } = window.ET;
  const list = document.getElementById('list');
  const search = document.getElementById('search');
  const count = document.getElementById('count');
  const chips = document.getElementById('chips');
  const CATEGORIES = ['Everyday', 'Photos and files', 'Money and work', 'Study', 'Developer and design', 'Privacy'];

  window.ET.ready.then((data) => {
    if (!data) return;
    document.getElementById('tagline').textContent = data.site.tagline;
    const tools = data.tools;

    for (const c of ['All'].concat(CATEGORIES)) chips.append(el('ui-segmented-control-item', { value: c === 'All' ? 'all' : c, class: 'chip' }, c));

    const items = tools.map((t) => {
      const card = el('a', { href: 'tools/' + t.slug + '/index.html', class: 'tool-card' },
        el('span', { class: 'tool-icon' }, window.ET.icon(t.slug)),
        el('span', { class: 'min-w-0' },
          el('span', { class: 'block text-base font-semibold text-stone-900', text: t.title }),
          el('span', { class: 'mt-0.5 block text-sm text-stone-700', text: t.short || t.blurb })));
      const li = el('li', {}, card);
      li.dataset.search = (t.title + ' ' + t.blurb + ' ' + (t.keywords || '') + ' ' + t.category).toLowerCase();
      li.dataset.category = t.category;
      return li;
    });
    list.append(...items);

    let category = 'all';
    function filter() {
      const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      let shown = 0;
      for (const li of items) {
        const hit = (category === 'all' || li.dataset.category === category) && words.every((w) => li.dataset.search.includes(w));
        li.hidden = !hit;
        if (hit) shown++;
      }
      count.textContent = shown === 0 ? 'No tool matches that search.' : 'Showing ' + shown + ' of ' + items.length + ' tools.';
    }
    search.addEventListener('input', filter);
    chips.addEventListener('valuechange', (e) => { category = e.detail.value; filter(); });
    filter();
  });

  // Press / to jump to the search box (not while typing in a field). #search in the address does the same.
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    e.preventDefault();
    search.focus();
  });
  function fromHash() { if (location.hash === '#search') search.focus({ preventScroll: false }); }
  window.addEventListener('hashchange', fromHash);
  document.addEventListener('DOMContentLoaded', fromHash); // after theme.js has shown the page: a hidden box cannot take focus
})();

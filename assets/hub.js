/* Hub page: list every tool from tools.json and filter with the search box. */
(function () {
  'use strict';
  const { el } = window.ET;
  const list = document.getElementById('list');
  const search = document.getElementById('search');
  const count = document.getElementById('count');

  window.ET.ready.then((data) => {
    if (!data) return;
    document.getElementById('tagline').textContent = data.site.tagline;
    const tools = data.tools;
    const items = tools.map((t) => {
      const ready = t.status === 'ready';
      const head = el('div', { class: 'flex items-start justify-between gap-2' },
        el('h3', { class: 'text-lg font-bold', text: t.title }),
        ready ? '' : el('span', { class: 'shrink-0 rounded bg-stone-200 px-2 py-1 text-xs font-semibold text-stone-800', text: 'Coming soon' }));
      const body = [head, el('p', { class: 'mt-1 text-stone-700', text: t.blurb })];
      let card;
      if (ready) {
        card = el('a', { href: 'tools/' + t.slug + '/index.html', class: 'block h-full rounded-xl border border-stone-400 bg-white p-4 shadow-sm hover:border-teal-700 hover:bg-teal-50' }, ...body);
      } else {
        card = el('div', { class: 'h-full rounded-xl border border-dashed border-stone-400 bg-stone-100 p-4' }, ...body);
      }
      const li = el('li', {}, card);
      li.dataset.search = (t.title + ' ' + t.blurb + ' ' + (t.keywords || '')).toLowerCase();
      return li;
    });
    list.append(...items);

    function filter() {
      const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      let shown = 0;
      for (const li of items) {
        const hit = words.every((w) => li.dataset.search.includes(w));
        li.hidden = !hit;
        if (hit) shown++;
      }
      count.textContent = shown === 0 ? 'No tool matches that search.' : 'Showing ' + shown + ' of ' + items.length + ' tools.';
    }
    search.addEventListener('input', filter);
    filter();
  });
})();

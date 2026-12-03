/* CV builder. All text goes on the page with textContent. The CV is saved in this browser (localStorage) as you type;
   "Delete my saved data" removes it. A file save and open uses a small JSON file. */
(function () {
  'use strict';
  const { el, download } = window.ET;
  const $ = (id) => document.getElementById(id);
  const KEY = 'everyday-tools:cv';
  const OFF_KEY = 'everyday-tools:cv-autosave-off'; // only set while the switch is off
  const TEMPLATES = ['classic', 'modern', 'compact'];
  const CONTACT = { name: 'cv-name', title: 'cv-title', email: 'cv-email', phone: 'cv-phone', loc: 'cv-loc', link: 'cv-link' };

  // Repeating blocks. Each field: key, label, area (textarea) or text.
  const LISTS = {
    exp: { host: 'exp-list', one: 'job', fields: [['role', 'Job title'], ['org', 'Company'], ['dates', 'Dates (for example 2022 - Present)'], ['place', 'Place (optional)'], ['bullets', 'What you did, one achievement per line', 1]] },
    edu: { host: 'edu-list', one: 'education', fields: [['degree', 'Degree or course'], ['school', 'School'], ['dates', 'Dates'], ['details', 'Details (optional)', 1]] },
    proj: { host: 'proj-list', one: 'project', fields: [['name', 'Project name'], ['link', 'Link (optional)'], ['desc', 'What it is and what you did', 1]] },
  };
  const counters = { exp: 0, edu: 0, proj: 0 };

  function addEntry(kind, vals) {
    const L = LISTS[kind], i = counters[kind]++;
    const wrap = el('div', { class: 'grid gap-3 rounded-lg border border-stone-300 p-3 sm:grid-cols-2', 'data-entry': i });
    for (const [key, label, area] of L.fields) {
      const id = kind + '-' + key + '-' + i;
      const inp = area ? el('textarea', { id, class: 'field', rows: '4', maxlength: '2000' }) : el('input', { id, class: 'field', type: 'text', maxlength: '120', autocomplete: 'off' });
      inp.value = (vals && vals[key]) || '';
      wrap.append(el('div', { class: area ? 'sm:col-span-2' : '' }, el('label', { class: 'label', for: id, text: label }), inp));
    }
    const rm = el('button', { type: 'button', class: 'btn-2 sm:col-span-2', text: 'Remove this ' + L.one });
    rm.addEventListener('click', () => { wrap.remove(); changed(); window.ET.say('Removed'); });
    wrap.append(rm);
    $(L.host).append(wrap);
  }
  const readList = (kind) => [...$(LISTS[kind].host).children].map((w) => Object.fromEntries(LISTS[kind].fields.map(([k]) => [k, $(kind + '-' + k + '-' + w.dataset.entry).value])));
  function setList(kind, items) {
    $(LISTS[kind].host).textContent = '';
    for (const it of items) addEntry(kind, it);
  }
  for (const k of Object.keys(LISTS)) $(k + '-add').addEventListener('click', () => { addEntry(k); changed(); });

  // ---- state in and out ----
  function read() {
    return {
      template: $('cv-template').value,
      contact: Object.fromEntries(Object.entries(CONTACT).map(([k, id]) => [k, $(id).value])),
      summary: $('cv-summary').value, skills: $('cv-skills').value,
      exp: readList('exp'), edu: readList('edu'), proj: readList('proj'),
    };
  }
  // Clean anything that comes from storage or a file: only known keys, only strings, capped lengths.
  const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  function clean(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    const out = { template: TEMPLATES.includes(d.template) ? d.template : 'classic', contact: {}, summary: str(d.summary, 1500), skills: str(d.skills, 1000) };
    for (const k of Object.keys(CONTACT)) out.contact[k] = str(d.contact && d.contact[k], 150);
    for (const [kind, L] of Object.entries(LISTS)) {
      const arr = Array.isArray(d[kind]) ? d[kind].slice(0, 20) : [];
      out[kind] = arr.filter((x) => x && typeof x === 'object').map((x) => Object.fromEntries(L.fields.map(([k, , area]) => [k, str(x[k], area ? 2000 : 120)])));
    }
    return out;
  }
  function write(d) {
    $('cv-template').value = d.template;
    for (const [k, id] of Object.entries(CONTACT)) $(id).value = d.contact[k];
    $('cv-summary').value = d.summary; $('cv-skills').value = d.skills;
    for (const k of Object.keys(LISTS)) setList(k, d[k]);
    render();
  }

  // ---- the CV ----
  const STYLE = {
    classic: { root: 'font-serif leading-relaxed', head: 'text-center', name: 'text-3xl font-bold', sub: 'text-base italic', contact: 'mt-1 text-center', h2: 'mt-5 border-b border-stone-900 pb-1 text-base font-bold uppercase tracking-widest', gap: 'mt-3' },
    modern: { root: 'font-sans leading-relaxed', head: 'text-left', name: 'text-4xl font-bold text-teal-800', sub: 'text-lg text-stone-800', contact: 'mt-1', h2: 'mt-6 border-b-2 border-teal-700 pb-1 text-base font-bold uppercase tracking-wide text-teal-800', gap: 'mt-3' },
    compact: { root: 'font-sans text-[13px] leading-snug', head: 'text-left', name: 'text-2xl font-bold', sub: 'text-sm', contact: 'mt-0.5', h2: 'mt-3 border-b border-stone-700 pb-0.5 text-sm font-bold uppercase', gap: 'mt-2' },
  };
  const has = (o) => Object.values(o).some((v) => String(v).trim() !== '');
  const lines = (s) => String(s).split('\n').map((x) => x.trim()).filter(Boolean);

  function render() {
    const d = read(), st = STYLE[d.template] || STYLE.classic, c = d.contact, box = $('cv');
    box.textContent = '';
    box.className = 'paper mt-2 rounded-xl border border-stone-400 bg-white p-4 text-sm text-stone-900 shadow-sm sm:p-8 ' + st.root;
    const head = el('header', { class: st.head });
    head.append(el('h3', { class: st.name, text: c.name.trim() || 'Your name' }));
    if (c.title.trim()) head.append(el('p', { class: st.sub, text: c.title.trim() }));
    const cl = [c.email, c.phone, c.loc, c.link].map((x) => x.trim()).filter(Boolean);
    if (cl.length) head.append(el('p', { class: st.contact + ' break-words', text: cl.join(' | ') }));
    box.append(head);
    const section = (title) => { const s = el('section', {}, el('h4', { class: st.h2, text: title })); box.append(s); return s; };
    const row = (left, right) => el('div', { class: 'flex flex-wrap justify-between gap-x-4' }, el('span', { class: 'font-bold', text: left }), right ? el('span', { text: right }) : '');
    if (d.summary.trim()) section('Summary').append(el('p', { class: st.gap + ' whitespace-pre-line', text: d.summary.trim() }));
    const jobs = d.exp.filter(has);
    if (jobs.length) {
      const s = section('Experience');
      for (const j of jobs) {
        const e = el('div', { class: st.gap }, row([j.role.trim(), j.org.trim()].filter(Boolean).join(', '), j.dates.trim()));
        if (j.place.trim()) e.append(el('p', { class: 'italic', text: j.place.trim() }));
        const b = lines(j.bullets);
        if (b.length) e.append(el('ul', { class: 'mt-1 list-disc space-y-0.5 pl-5' }, ...b.map((t) => el('li', { text: t }))));
        s.append(e);
      }
    }
    const eds = d.edu.filter(has);
    if (eds.length) {
      const s = section('Education');
      for (const x of eds) {
        const e = el('div', { class: st.gap }, row([x.degree.trim(), x.school.trim()].filter(Boolean).join(', '), x.dates.trim()));
        if (x.details.trim()) e.append(el('p', { class: 'whitespace-pre-line', text: x.details.trim() }));
        s.append(e);
      }
    }
    const sk = d.skills.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
    if (sk.length) section('Skills').append(el('p', { class: st.gap, text: sk.join(', ') }));
    const ps = d.proj.filter(has);
    if (ps.length) {
      const s = section('Projects');
      for (const p of ps) {
        const e = el('div', { class: st.gap }, row(p.name.trim(), p.link.trim()));
        if (p.desc.trim()) e.append(el('p', { class: 'whitespace-pre-line', text: p.desc.trim() }));
        s.append(e);
      }
    }
  }

  // ---- autosave in this browser ----
  const say = (t) => { $('cv-store').textContent = t; };
  let timer = 0;
  let autosave = true;
  try { autosave = localStorage.getItem(OFF_KEY) === null; } catch (e) { /* blocked storage: nothing to remember */ }
  $('cv-autosave').checked = autosave;
  const OFF_TEXT = 'Autosave is off. Nothing is saved in this browser, so your CV is gone when you close this page. Use Save as a file to keep it.';
  function save() {
    if (!autosave) return;
    try { localStorage.setItem(KEY, JSON.stringify(read())); say('Autosave is on. Saved in this browser. Nothing is uploaded.'); }
    catch (e) { say('Autosave is not available in this browser (private mode or blocked storage). Use Save as a file instead.'); }
  }
  function changed() { render(); clearTimeout(timer); timer = autosave ? setTimeout(save, 300) : 0; }
  // The switch: off deletes the saved copy at once and stops saving; the choice itself is remembered.
  $('cv-autosave').addEventListener('change', (e) => {
    autosave = e.target.checked;
    clearTimeout(timer); timer = 0;
    try {
      if (autosave) { localStorage.removeItem(OFF_KEY); save(); }
      else { localStorage.setItem(OFF_KEY, '1'); localStorage.removeItem(KEY); say(OFF_TEXT); }
    } catch (err) { say('Could not reach the saved data in this browser.'); }
  });
  document.querySelectorAll('main').forEach((m) => { m.addEventListener('input', (e) => { if (e.target.id !== 'cv-import') changed(); }); m.addEventListener('change', (e) => { if (e.target.id !== 'cv-import') changed(); }); });
  // flush on leave so a quick close does not lose the last words
  window.addEventListener('pagehide', () => { if (timer) { clearTimeout(timer); timer = 0; save(); } });

  $('cv-delete').addEventListener('click', () => {
    clearTimeout(timer); timer = 0;
    try { localStorage.removeItem(KEY); say(autosave ? 'Deleted. Nothing is saved in this browser now. Typing again turns autosave back on.' : 'Deleted. Nothing is saved in this browser now. Autosave is off.'); } catch (e) { say('Could not reach the saved data in this browser.'); }
  });

  // ---- file save and open ----
  $('cv-export').addEventListener('click', () => {
    const d = read(), who = (d.contact.name || 'cv').replace(/[^\w-]+/g, '-').slice(0, 40) || 'cv';
    download(new Blob([JSON.stringify({ app: 'everyday-tools-cv', version: 1, ...d }, null, 2)], { type: 'application/json' }), who + '-cv.json');
  });
  $('cv-import').addEventListener('change', async (e) => {
    const f = e.target.files[0], m = $('cv-file-msg');
    if (!f) return;
    m.hidden = true;
    try {
      if (f.size > 1024 * 1024) throw new Error('This file is too big for a CV file (over 1 MB).');
      const d = clean(JSON.parse(await f.text()));
      if (!d) throw new Error('No CV found in this file.');
      write(d); changed();
      window.ET.say('CV opened');
    } catch (err) {
      m.textContent = err instanceof SyntaxError ? 'This is not a CV file (it is not valid JSON).' : err.message;
      m.hidden = false;
    }
    e.target.value = '';
  });

  $('cv-print').addEventListener('click', () => window.print());

  // ---- start ----
  let start = null;
  try { if (autosave) start = clean(JSON.parse(localStorage.getItem(KEY))); else localStorage.removeItem(KEY); } catch (e) { start = null; }
  if (!autosave) { say(OFF_TEXT); addEntry('exp'); addEntry('edu'); render(); }
  else if (start) { write(start); say('Loaded your saved CV from this browser. Autosave is on. Press Delete my saved data to remove it.'); }
  else { addEntry('exp'); addEntry('edu'); render(); }
})();

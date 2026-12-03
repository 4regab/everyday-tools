/* Trip and roommate bill splitter. Money is whole cents. The whole state lives in the URL hash:
   #s=<base64url of JSON>. A hash that is too long, not valid, or does not add up is refused with a message, never crashes. */
(function () {
  'use strict';
  const { el } = window.ET;
  const $ = (id) => document.getElementById(id);
  const MAX_HASH = 12000, MAX_PEOPLE = 20, MAX_EXP = 100;
  let S = { c: '$', p: [], e: [] };
  let lastHash = '';

  // ---------- money ----------
  const money = (cents) => (cents < 0 ? '-' : '') + S.c + (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function parseCents(s) {
    const v = window.ET.num(s), c = Math.round(v * 100);
    return v >= 0 && v < 1e9 && Math.abs(v * 100 - c) < 1e-6 ? c : NaN; // at most 2 decimals
  }
  // Split `cents` between the people in `idx` (sorted). The extra cents go to the first people.
  function equal(cents, idx) {
    const base = Math.floor(cents / idx.length), rem = cents % idx.length, out = {};
    idx.forEach((i, k) => { out[i] = base + (k < rem ? 1 : 0); });
    return out;
  }
  function shares(x, n) {
    const out = new Array(n).fill(0);
    if (x.m) x.m.forEach((v, i) => { if (i < n) out[i] = v; });
    else for (const [i, v] of Object.entries(equal(x.a, [...x.q].sort((a, b) => a - b)))) out[i] = v;
    return out;
  }

  // ---------- balances and the fewest payments ----------
  function balances() {
    const n = S.p.length, paid = new Array(n).fill(0), owed = new Array(n).fill(0);
    for (const x of S.e) { paid[x.w] += x.a; shares(x, n).forEach((v, i) => { owed[i] += v; }); }
    return { paid, owed, net: paid.map((v, i) => v - owed[i]) };
  }
  // Settle one group whose balances add to zero: biggest creditor is paid by biggest debtor.
  function settleGroup(ids, net) {
    const cr = ids.filter((i) => net[i] > 0).map((i) => ({ i, v: net[i] })).sort((a, b) => b.v - a.v);
    const db = ids.filter((i) => net[i] < 0).map((i) => ({ i, v: -net[i] })).sort((a, b) => b.v - a.v);
    const out = [];
    let a = 0, b = 0;
    while (a < cr.length && b < db.length) {
      const t = Math.min(cr[a].v, db[b].v);
      out.push({ from: db[b].i, to: cr[a].i, v: t });
      cr[a].v -= t; db[b].v -= t;
      if (!cr[a].v) a++;
      if (!db[b].v) b++;
    }
    return out;
  }
  // Fewest payments = (people with a balance) - (most groups that each add to zero). Exact up to 12 people, then a good guess.
  function settle(net) {
    const ids = net.map((_, i) => i).filter((i) => net[i] !== 0);
    if (!ids.length) return [];
    if (ids.length > 12) return settleGroup(ids, net);
    const m = ids.length, full = (1 << m) - 1, dp = new Int8Array(full + 1);
    const sums = new Float64Array(full + 1);
    for (let mask = 1; mask <= full; mask++) {
      const low = 31 - Math.clz32(mask & -mask);
      sums[mask] = sums[mask & (mask - 1)] + net[ids[low]];
      let best = 0;
      for (let i = 0; i < m; i++) if (mask & (1 << i)) best = Math.max(best, dp[mask ^ (1 << i)]);
      dp[mask] = best + (sums[mask] === 0 ? 1 : 0);
    }
    // walk back to get an order; every time the running total hits zero a group ends
    const order = [];
    let mask = full;
    while (mask) {
      for (let i = 0; i < m; i++) {
        if (mask & (1 << i) && dp[mask ^ (1 << i)] === dp[mask] - (sums[mask] === 0 ? 1 : 0)) { order.push(i); mask ^= 1 << i; break; }
      }
    }
    order.reverse();
    const out = [];
    let group = [], run = 0;
    for (const i of order) {
      group.push(ids[i]); run += net[ids[i]];
      if (run === 0) { out.push(...settleGroup(group, net)); group = []; }
    }
    return out;
  }

  // ---------- the link ----------
  function b64enc(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64dec(s) {
    if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('bad characters');
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  }
  const int = (v) => Number.isInteger(v);
  // Accept only a state that is complete and adds up. Returns null if anything is off.
  function clean(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    if (typeof d.c !== 'string' || !Array.isArray(d.p) || !Array.isArray(d.e)) return null;
    if (d.p.length > MAX_PEOPLE || d.e.length > MAX_EXP || d.c.length > 5) return null;
    const p = d.p.map((x) => (typeof x === 'string' ? x.trim() : ''));
    if (p.some((x) => !x || x.length > 30) || new Set(p.map((x) => x.toLowerCase())).size !== p.length) return null;
    const e = [];
    for (const x of d.e) {
      if (!x || typeof x !== 'object' || typeof x.d !== 'string' || x.d.length > 60) return null;
      if (!int(x.a) || x.a < 1 || x.a > 1e11 || !int(x.w) || x.w < 0 || x.w >= p.length) return null;
      const o = { d: x.d, a: x.a, w: x.w };
      if (Array.isArray(x.m)) {
        if (x.m.length > p.length || !x.m.every((v) => int(v) && v >= 0) || x.m.reduce((a, b) => a + b, 0) !== x.a) return null;
        o.m = x.m;
      } else if (Array.isArray(x.q)) {
        if (!x.q.length || !x.q.every((v) => int(v) && v >= 0 && v < p.length) || new Set(x.q).size !== x.q.length) return null;
        o.q = x.q;
      } else return null;
      e.push(o);
    }
    return { c: d.c, p, e };
  }
  function writeHash() {
    const msg = $('sp-msg');
    const empty = !S.p.length && !S.e.length;
    const h = empty ? '' : '#s=' + b64enc(JSON.stringify(S));
    lastHash = h;
    history.replaceState(null, '', location.pathname + location.search + h);
    $('sp-link').value = location.href;
    if (h.length > 2000) msg.textContent = 'This link is ' + h.length + ' characters long. Some chat apps may cut long links. Links over ' + MAX_HASH + ' characters are not accepted.';
    return h.length <= MAX_HASH;
  }
  function readHash() {
    const h = location.hash;
    if (!h || h === '#') return { ok: true, state: null };
    if (h.length > MAX_HASH) return { ok: false, why: 'This link is too long to open (over ' + MAX_HASH + ' characters).' };
    if (!h.startsWith('#s=')) return { ok: false, why: 'This link does not hold a split.' };
    try {
      const st = clean(JSON.parse(b64dec(h.slice(3))));
      return st ? { ok: true, state: st } : { ok: false, why: 'This link could not be read: the data is incomplete or does not add up.' };
    } catch (e) { return { ok: false, why: 'This link could not be read. It may be cut off or changed.' }; }
  }

  // ---------- page ----------
  const bad = (id, text) => { const e = $(id); e.textContent = text || ''; e.hidden = !text; };
  const nm = (i) => S.p[i];

  function render() {
    const n = S.p.length;
    $('sp-cur').value = S.c;
    // people
    const ul = $('sp-people'); ul.textContent = '';
    S.p.forEach((name, i) => {
      const rm = el('button', { type: 'button', class: 'btn-2 ml-1 min-w-11 px-3', 'aria-label': 'Remove ' + name, text: 'x' });
      rm.addEventListener('click', () => removePerson(i));
      ul.append(el('li', { class: 'flex items-center rounded-lg border border-stone-400 bg-surface pl-3' }, el('span', { class: 'font-semibold', text: name }), rm));
    });
    // payer, equal ticks, custom boxes (keep what the user already ticked or typed)
    const keepPayer = $('e-payer').value;
    const ticked = new Set([...document.querySelectorAll('#e-eq-list input:checked')].map((c) => +c.dataset.i));
    const hadBoxes = document.querySelectorAll('#e-eq-list input').length;
    const typed = [...document.querySelectorAll('#e-cu-list input')].map((c) => c.value);
    $('e-payer').textContent = '';
    $('e-eq-list').textContent = '';
    $('e-cu-list').textContent = '';
    S.p.forEach((name, i) => {
      $('e-payer').append(el('option', { value: String(i), text: name }));
      const cid = 'e-q-' + i;
      const cb = el('input', { type: 'checkbox', id: cid, class: 'h-6 w-6 shrink-0', 'data-i': String(i) });
      cb.checked = hadBoxes ? ticked.has(i) || i >= hadBoxes : true;
      $('e-eq-list').append(el('label', { class: 'flex min-h-11 items-center gap-2' }, cb, name));
      const id = 'e-c-' + i, inp = el('input', { id, class: 'field', type: 'text', inputmode: 'decimal', autocomplete: 'off', 'data-qty': '' });
      inp.value = typed[i] || '';
      $('e-cu-list').append(el('div', {}, el('label', { class: 'label', for: id, text: name }), inp));
    });
    if (keepPayer && +keepPayer < n) $('e-payer').value = keepPayer;
    // expenses
    const ex = $('sp-exps'); ex.textContent = '';
    S.e.forEach((x, k) => {
      const who = x.m ? 'custom shares' : (x.q.length === n ? 'shared by everyone' : 'shared by ' + [...x.q].sort((a, b) => a - b).map(nm).join(', '));
      const rm = el('button', { type: 'button', class: 'btn-2 shrink-0', 'aria-label': 'Remove expense ' + x.d, text: 'Remove' });
      rm.addEventListener('click', () => { S.e.splice(k, 1); commit(); });
      ex.append(el('li', { class: 'flex items-center justify-between gap-3 rounded-lg border border-stone-300 bg-surface p-3' },
        el('span', { class: 'min-w-0 break-words' }, el('strong', { text: x.d }), ' ' + money(x.a) + ', paid by ' + nm(x.w) + ', ' + who),
        rm));
    });
    if (!S.e.length) ex.append(el('li', { class: 'text-stone-700', text: 'No expenses yet.' }));
    // results
    const B = balances(), pay = $('sp-pay'), tb = $('sp-bal');
    pay.textContent = ''; tb.textContent = '';
    const tr = settle(B.net);
    if (!n) pay.append(el('li', { class: 'text-stone-700', text: 'Add people and expenses to see who pays whom.' }));
    else if (!tr.length) pay.append(el('li', { class: 'result', text: S.e.length ? 'Everyone is settled. Nobody owes anything.' : 'Add expenses to see who pays whom.' }));
    for (const t of tr) pay.append(el('li', { class: 'result', 'data-pay': '1', text: nm(t.from) + ' pays ' + nm(t.to) + ' ' + money(t.v) }));
    S.p.forEach((name, i) => tb.append(el('tr', { class: 'border-b border-stone-200' },
      el('th', { scope: 'row', class: 'py-2 pr-3 font-semibold', text: name }), el('td', { class: 'py-2 pr-3 text-right', text: money(B.paid[i]) }),
      el('td', { class: 'py-2 pr-3 text-right', text: money(B.owed[i]) }), el('td', { class: 'py-2 text-right font-semibold', text: money(B.net[i]) }))));
    leftNote();
  }
  function leftNote() {
    const total = parseCents($('e-amt').value);
    const sum = [...document.querySelectorAll('#e-cu-list input')].reduce((a, c) => a + (parseCents(c.value) || 0), 0);
    $('e-left').textContent = isNaN(total) ? 'Type the amount first. Shares must add up to it.' : (sum === total ? 'The shares add up to ' + money(total) + '.' : sum < total ? 'Left to share: ' + money(total - sum) : 'Over by ' + money(sum - total));
  }

  function commit() {
    const ok = writeHash();
    if (!ok) $('sp-msg').textContent = 'This split is too big to keep in a link (over ' + MAX_HASH + ' characters). Remove some expenses.';
    render();
  }
  function removePerson(i) {
    const used = S.e.some((x) => x.w === i || (x.q && x.q.includes(i)) || (x.m && x.m[i] > 0));
    if (used) return bad('sp-pmsg', S.p[i] + ' is in some expenses. Remove those expenses first.');
    bad('sp-pmsg', '');
    S.p.splice(i, 1);
    for (const x of S.e) {
      if (x.w > i) x.w--;
      if (x.q) x.q = x.q.filter((v) => v !== i).map((v) => (v > i ? v - 1 : v));
      if (x.m) x.m.splice(i, 1);
    }
    commit();
  }

  $('sp-addp').addEventListener('click', () => {
    const name = $('sp-name').value.trim();
    if (!name) return bad('sp-pmsg', 'Type a name first.');
    if (S.p.length >= MAX_PEOPLE) return bad('sp-pmsg', 'Up to ' + MAX_PEOPLE + ' people.');
    if (S.p.some((x) => x.toLowerCase() === name.toLowerCase())) return bad('sp-pmsg', name + ' is already in the list. Use a different name.');
    bad('sp-pmsg', ''); S.p.push(name.slice(0, 30)); $('sp-name').value = ''; commit(); $('sp-name').focus();
  });
  $('sp-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('sp-addp').click(); } });
  $('sp-cur').addEventListener('input', () => { S.c = $('sp-cur').value.slice(0, 5); writeHash(); render(); $('sp-cur').focus(); });
  $('e-mode').addEventListener('change', () => { $('e-eq').hidden = $('e-mode').value !== 'eq'; $('e-cu').hidden = $('e-mode').value !== 'cu'; leftNote(); });
  $('e-amt').addEventListener('input', leftNote);
  $('e-cu-list').addEventListener('input', leftNote);

  $('e-add').addEventListener('click', () => {
    if (S.p.length < 2) return bad('e-msg', 'Add at least 2 people first.');
    if (S.e.length >= MAX_EXP) return bad('e-msg', 'Up to ' + MAX_EXP + ' expenses.');
    const a = parseCents($('e-amt').value);
    if (!(a > 0)) return bad('e-msg', window.ET.bigError($('e-amt').value, 999999999.99) || 'Type the amount as a number with at most 2 decimals, like 45.50.');
    const x = { d: $('e-desc').value.trim().slice(0, 60) || 'Expense', a, w: +$('e-payer').value };
    if ($('e-mode').value === 'eq') {
      x.q = [...document.querySelectorAll('#e-eq-list input:checked')].map((c) => +c.dataset.i);
      if (!x.q.length) return bad('e-msg', 'Tick at least one person who shares this.');
    } else {
      const raw = [...document.querySelectorAll('#e-cu-list input')].map((c) => (c.value.trim() === '' ? 0 : parseCents(c.value)));
      if (raw.some(isNaN)) return bad('e-msg', 'Each share must be a number with at most 2 decimals. Leave it empty for 0.');
      const sum = raw.reduce((p, q) => p + q, 0);
      if (sum !== a) return bad('e-msg', 'The shares add up to ' + money(sum) + ', but the expense is ' + money(a) + '.');
      x.m = raw;
    }
    bad('e-msg', '');
    S.e.push(x); $('e-desc').value = ''; $('e-amt').value = '';
    document.querySelectorAll('#e-cu-list input').forEach((c) => { c.value = ''; });
    commit();
    window.ET.say('Expense added');
  });

  $('sp-copy').addEventListener('click', () => { writeHash(); window.ET.copy(location.href, $('sp-copy')); });
  let armed = 0;
  $('sp-new').addEventListener('click', () => {
    if (!armed) { $('sp-new').textContent = 'Click again to clear all'; armed = setTimeout(() => { armed = 0; $('sp-new').textContent = 'Start new'; }, 4000); return; }
    clearTimeout(armed); armed = 0; $('sp-new').textContent = 'Start new';
    S = { c: S.c, p: [], e: [] }; bad('sp-pmsg', ''); bad('e-msg', '');
    $('sp-msg').textContent = 'Started a new split.';
    commit();
  });

  $('sp-bad-new').addEventListener('click', () => { $('sp-bad').hidden = true; $('sp-msg').textContent = 'Started a new split.'; $('sp-name').focus(); });
  function load() {
    const r = readHash();
    $('sp-bad').hidden = r.ok;
    if (!r.ok) {
      $('sp-bad-text').textContent = /^This link could not be read/.test(r.why) ? r.why : 'This link could not be read. ' + r.why;
      S = { c: '$', p: [], e: [] };
      $('sp-msg').textContent = r.why + ' Starting a new split.';
      history.replaceState(null, '', location.pathname + location.search);
      lastHash = '';
    } else if (r.state) { S = r.state; lastHash = location.hash; $('sp-msg').textContent = 'Opened the split from the link: ' + S.p.length + ' people, ' + S.e.length + ' expenses.'; }
    $('sp-link').value = location.href;
    render();
  }
  window.addEventListener('hashchange', () => { if (location.hash !== lastHash) load(); });
  load();
})();

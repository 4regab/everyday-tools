/* Freelancer kit: invoice builder and hourly rate calculator.
   Money is counted in whole cents. Everything typed goes on the page with textContent.
   Saving to this browser (localStorage) happens only when the user presses Save. */
(function () {
  'use strict';
  const { el } = window.ET;
  const $ = (id) => document.getElementById(id);
  const KEY = 'everyday-tools:invoice';
  const num = window.ET.num, numErr = window.ET.numError;
  const why = (text, max) => window.ET.bigError(text, max) || numErr(text); // too big, or the reader's reason, or ''
  const money = (cents, cur) => (cents < 0 ? '-' : '') + cur + (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const niceDate = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' }) : ''; };

  const tabs = window.ET.tabs($('tablist'), { onChange: (id) => { $('invoice-wrap').hidden = id !== 'p-invoice'; } });

  // ---- items ----
  let n = 0;
  function addItem(v) {
    const i = n++;
    const f = (key, label, val, cls, mode) => {
      const id = 'it-' + key + '-' + i;
      const inp = el('input', { id, class: 'field', type: 'text', autocomplete: 'off', maxlength: key === 'desc' ? '120' : '12' });
      if (mode) inp.setAttribute('inputmode', mode);
      if (key !== 'desc') inp.setAttribute('data-qty', '');
      inp.value = val;
      return el('div', { class: cls }, el('label', { class: 'label', for: id, text: label }), inp);
    };
    const rm = el('button', { type: 'button', class: 'btn-2 w-11 px-0', 'aria-label': 'Remove item ' + (i + 1), text: 'x' });
    const row = el('div', { class: 'grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-lg border border-stone-300 p-2 sm:grid-cols-[3fr_1fr_1fr_auto]', 'data-row': i },
      f('desc', 'Description', (v && v.d) || '', 'col-span-3 sm:col-span-1'),
      f('qty', 'Quantity', (v && v.q) || '1', '', 'decimal'),
      f('price', 'Price each', (v && v.p) || '', '', 'decimal'), rm);
    rm.addEventListener('click', () => { row.remove(); render(); window.ET.say('Item removed'); });
    $('items').append(row);
  }
  $('item-add').addEventListener('click', () => { addItem(); render(); });
  const itemVals = () => [...$('items').children].map((r) => ({ d: $('it-desc-' + r.dataset.row).value, q: $('it-qty-' + r.dataset.row).value, p: $('it-price-' + r.dataset.row).value }));

  // ---- the money (cents) ----
  function totals() {
    const lines = [];
    for (const [k, it] of itemVals().entries()) {
      if (it.d.trim() === '' && it.p.trim() === '') continue;
      const q = num(it.q), p = num(it.p);
      if (!(q >= 0 && q <= 1e6)) return { err: why(it.q, 1e6) ? 'Quantity in item ' + (k + 1) + ': ' + why(it.q, 1e6) : 'Quantity in item ' + (k + 1) + ' must be a number from 0 to 1,000,000.' };
      if (!(p >= 0 && p <= 1e9)) return { err: why(it.p, 1e9) ? 'Price in item ' + (k + 1) + ': ' + why(it.p, 1e9) : 'Price in item ' + (k + 1) + ' must be a number from 0 to 1,000,000,000.' };
      const unit = Math.round(p * 100);
      lines.push({ d: it.d.trim(), q, unit, amount: Math.round(q * unit) });
    }
    const sub = lines.reduce((a, l) => a + l.amount, 0);
    const taxPct = num($('i-tax').value), dv = num($('i-dval').value);
    if (!(taxPct >= 0 && taxPct <= 100)) return { err: numErr($('i-tax').value) || 'Tax must be between 0 and 100 percent.' };
    if (!(dv >= 0 && dv <= 1e9)) return { err: why($('i-dval').value, 1e9) || 'Discount must be a number of 0 or more.' };
    let disc = $('i-dtype').value === 'pct' ? Math.round((sub * Math.min(dv, 100)) / 100) : Math.min(sub, Math.round(dv * 100));
    if ($('i-dtype').value === 'pct' && dv > 100) return { err: 'A percent discount cannot be more than 100.' };
    const taxable = sub - disc, tax = Math.round((taxable * taxPct) / 100);
    return { lines, sub, disc, tax, taxPct, total: taxable + tax };
  }

  // ---- the invoice page ----
  const para = (text, cls) => el('p', { class: 'whitespace-pre-line ' + (cls || ''), text });
  function render() {
    const T = totals(), cur = $('i-cur').value, box = $('invoice'), prob = $('i-problem');
    box.textContent = '';
    prob.hidden = !T.err;
    if (T.err) { prob.textContent = T.err; box.append(el('p', { text: 'Fix the highlighted problem to see the invoice.' })); return; }
    const row = (a, b, bold) => el('div', { class: 'flex justify-between gap-6 py-1' + (bold ? ' border-t-2 border-stone-900 pt-2 text-base font-bold' : '') }, el('span', { text: a }), el('span', { text: b, 'data-total': bold ? 'total' : '' }));
    const num_ = $('i-num').value.trim();
    box.append(
      el('div', { class: 'flex flex-wrap items-start justify-between gap-4' },
        el('h3', { class: 'text-2xl font-bold tracking-wide', text: 'INVOICE' }),
        el('div', { class: 'text-right' },
          num_ ? el('p', { class: 'font-semibold', text: '# ' + num_ }) : '',
          $('i-date').value ? el('p', { text: 'Date: ' + niceDate($('i-date').value) }) : '',
          $('i-due').value ? el('p', { text: 'Due: ' + niceDate($('i-due').value) }) : '')),
      el('div', { class: 'mt-6 grid gap-6 sm:grid-cols-2' },
        el('div', {}, el('p', { class: 'text-xs font-semibold uppercase text-stone-700', text: 'From' }),
          para($('i-from-name').value, 'font-semibold'), para($('i-from-addr').value), para($('i-from-contact').value)),
        el('div', {}, el('p', { class: 'text-xs font-semibold uppercase text-stone-700', text: 'Bill to' }),
          para($('i-to-name').value, 'font-semibold'), para($('i-to-addr').value))));
    const tbody = el('tbody', {});
    for (const l of T.lines) {
      tbody.append(el('tr', { class: 'border-b border-stone-300 align-top' },
        el('td', { class: 'py-2 pr-2 break-words', text: l.d }),
        el('td', { class: 'py-2 pr-2 text-right', text: String(l.q) }),
        el('td', { class: 'py-2 pr-2 text-right', text: money(l.unit, cur) }),
        el('td', { class: 'py-2 text-right', text: money(l.amount, cur) })));
    }
    if (!T.lines.length) tbody.append(el('tr', {}, el('td', { class: 'py-3 text-stone-700', colspan: '4', text: 'Add an item to see it here.' })));
    box.append(
      el('table', { class: 'mt-6 w-full text-left' },
        el('thead', {}, el('tr', { class: 'border-b-2 border-stone-900' },
          el('th', { scope: 'col', class: 'py-2 pr-2', text: 'Description' }), el('th', { scope: 'col', class: 'py-2 pr-2 text-right', text: 'Qty' }),
          el('th', { scope: 'col', class: 'py-2 pr-2 text-right', text: 'Price' }), el('th', { scope: 'col', class: 'py-2 text-right', text: 'Amount' }))), tbody));
    const tot = el('div', { class: 'ml-auto mt-4 w-full max-w-xs' }, row('Subtotal', money(T.sub, cur)));
    if (T.disc) tot.append(row('Discount', money(-T.disc, cur)));
    if (T.taxPct) tot.append(row('Tax (' + T.taxPct + '%)', money(T.tax, cur)));
    tot.append(row('Total', money(T.total, cur), true));
    box.append(tot);
    if ($('i-notes').value.trim()) box.append(el('div', { class: 'mt-6' }, el('p', { class: 'text-xs font-semibold uppercase text-stone-700', text: 'Notes' }), para($('i-notes').value)));
  }

  const FIELDS = ['i-from-name', 'i-from-contact', 'i-from-addr', 'i-to-name', 'i-to-addr', 'i-num', 'i-cur', 'i-date', 'i-due', 'i-tax', 'i-dtype', 'i-dval', 'i-notes'];
  $('p-invoice').addEventListener('input', render);
  $('p-invoice').addEventListener('change', render);
  $('i-print').addEventListener('click', () => window.print());

  // ---- optional save in this browser ----
  const say = (t) => { $('i-store').textContent = t; };
  $('i-save').addEventListener('click', () => {
    try {
      const data = { f: Object.fromEntries(FIELDS.map((id) => [id, $(id).value])), items: itemVals() };
      localStorage.setItem(KEY, JSON.stringify(data));
      say('Saved in this browser. Press Delete my saved data to remove it.');
    } catch (e) { say('Saving is not available in this browser (private mode or blocked storage).'); }
  });
  $('i-delete').addEventListener('click', () => {
    try { localStorage.removeItem(KEY); say('Deleted. Nothing is saved in this browser now.'); } catch (e) { say('Could not reach the saved data in this browser.'); }
  });
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      for (const id of FIELDS) if (d.f && typeof d.f[id] === 'string') $(id).value = d.f[id];
      if (Array.isArray(d.items) && d.items.length) for (const it of d.items.slice(0, 50)) addItem({ d: String(it.d || ''), q: String(it.q || ''), p: String(it.p || '') });
      else return false;
      say('Loaded your saved invoice from this browser. Press Delete my saved data to remove it.');
      return true;
    } catch (e) { return false; }
  }

  // today as the default invoice date
  const t = new Date();
  $('i-date').value = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  if (!load()) addItem();
  render();

  // ---- hourly rate ----
  function rate() {
    const cur = $('r-cur').value, goal = num($('r-target').value), costs = num($('r-costs').value), tax = num($('r-tax').value), hrs = num($('r-hours').value), off = num($('r-off').value);
    const res = $('r-result'), det = $('r-detail');
    const typed = ['r-target', 'r-costs', 'r-tax', 'r-hours', 'r-off'].map((id) => (id === 'r-target' || id === 'r-costs' ? why($(id).value, 1e9) : numErr($(id).value))).find(Boolean);
    const bad = (m) => { res.textContent = typed || m; res.classList.add('text-red-800'); det.textContent = ''; };
    res.classList.remove('text-red-800');
    if (!(goal >= 0 && goal <= 1e9) || !(costs >= 0 && costs <= 1e9)) return bad('Income and costs must be numbers of 0 or more.');
    if (!(tax >= 0 && tax < 100)) return bad('Tax must be from 0 up to less than 100 percent.');
    if (!(hrs > 0 && hrs <= 80)) return bad('Billable hours per week must be above 0 and at most 80.');
    if (!(off >= 0 && off < 52)) return bad('Weeks off must be from 0 to 51.');
    // revenue needed = costs + take-home / (1 - tax). Work in cents.
    const revenue = Math.round(costs * 100) + Math.round((goal * 100) / (1 - tax / 100));
    const hours = hrs * (52 - off);
    const perHour = Math.round(revenue / hours);
    res.textContent = 'Charge at least ' + money(perHour, cur) + ' per hour';
    det.textContent = 'You need to earn ' + money(revenue, cur) + ' a year before tax and costs come out (' + money(Math.round(goal * 100), cur) + ' take-home, ' + money(Math.round(costs * 100), cur) + ' costs, tax ' + tax + '% on the profit). You can bill about ' + hours.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' hours a year (' + hrs + ' hours x ' + (52 - off) + ' weeks). That is about ' + money(Math.round(revenue / 12), cur) + ' a month in invoices.';
  }
  $('p-rate').addEventListener('input', rate);
  rate();
})();

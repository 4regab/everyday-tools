/* Date and countdown calculators. Dates are UTC midnights so daylight saving never shifts a day count. */
(function () {
  'use strict';
  const { copy } = window.ET;
  const $ = (id) => document.getElementById(id);
  const DAY = 864e5;
  const pad = (n) => String(n).padStart(2, '0');
  const plural = (n, w) => n + ' ' + w + (Math.abs(n) === 1 ? '' : 's');

  const parse = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
  };
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const long = (t) => new Date(t).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const now = new Date();
  const todayIso = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  const daysInMonth = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  function addMonths(t, n) {
    const d = new Date(t), m = d.getUTCMonth() + n, y = d.getUTCFullYear();
    const first = new Date(Date.UTC(y, m, 1));
    return Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d.getUTCDate(), daysInMonth(first.getUTCFullYear(), first.getUTCMonth())));
  }
  // Whole years, months, days from a to b (a <= b).
  function ymd(a, b) {
    const A = new Date(a), B = new Date(b);
    let months = (B.getUTCFullYear() - A.getUTCFullYear()) * 12 + B.getUTCMonth() - A.getUTCMonth();
    if (B.getUTCDate() < A.getUTCDate()) months--;
    const days = Math.round((b - addMonths(a, months)) / DAY);
    return [Math.floor(months / 12), months % 12, days];
  }
  const ymdText = ([y, m, d]) => plural(y, 'year') + ', ' + plural(m, 'month') + ', ' + plural(d, 'day');

  // Tabs. The page hash picks the tab: #between, #add, #business, #age, #countdown (countdown adds &n=..&d=..&z=..).
  const tabs = window.ET.tabs($('tablist'), {
    onChange: (id) => { if (id === 'p-countdown') writeHash(); else history.replaceState(null, '', '#' + id.slice(2)); },
  });

  // ---- Days between ----
  function between() {
    const a = parse($('b-start').value), b = parse($('b-end').value), res = $('b-result'), det = $('b-detail');
    det.textContent = '';
    if (a === null || b === null) { res.textContent = 'Pick both dates.'; return; }
    const lo = Math.min(a, b), hi = Math.max(a, b);
    const days = Math.round((hi - lo) / DAY) + ($('b-incl').checked ? 1 : 0);
    res.textContent = plural(days, 'day');
    det.textContent = plural(Math.floor(days / 7), 'week') + ' and ' + plural(days % 7, 'day') + '. From ' + long(lo) + ' to ' + long(hi) + ': ' + ymdText(ymd(lo, hi)) + (b < a ? '. The end date is before the start date.' : '.');
  }

  // ---- Add or subtract ----
  function add() {
    const a = parse($('a-start').value), n = Math.trunc(window.ET.num($('a-n').value)), res = $('a-result');
    if (a === null || !isFinite(n)) { res.textContent = window.ET.numError($('a-n').value) || 'Pick a date and a number.'; return; }
    const k = n * $('a-dir').value, u = $('a-unit').value;
    const t = u === 'd' ? a + k * DAY : u === 'w' ? a + k * 7 * DAY : addMonths(a, u === 'm' ? k : k * 12);
    res.textContent = isNaN(t) || Math.abs(t) > 8.6e15 ? 'That date is out of range.' : long(t);
  }

  // ---- Business days ----
  const MAX_HOLIDAY_LINES = 500;
  function holidays() {
    const set = new Set();
    let bad = 0, used = 0, more = false;
    for (const line of $('h-list').value.split('\n')) {
      const s = line.trim();
      if (!s) continue;
      if (++used > MAX_HOLIDAY_LINES) { more = true; break; }
      const t = parse(s);
      if (t === null || iso(t) !== s) bad++; else set.add(t);
    }
    $('h-note').textContent = (bad ? 'Ignored ' + plural(bad, 'line') + ' that are not dates like 2026-12-25. ' : '') + (more ? 'Only the first ' + MAX_HOLIDAY_LINES + ' lines are used.' : '');
    return set;
  }
  const isBiz = (t, off) => { const w = new Date(t).getUTCDay(); return w !== 0 && w !== 6 && !off.has(t); };
  function business() {
    const off = holidays();
    const a = parse($('h-start').value), b = parse($('h-end').value), res = $('h-result');
    if (a === null || b === null) res.textContent = 'Pick both dates.';
    else {
      let n = 0;
      for (let t = Math.min(a, b); t <= Math.max(a, b); t += DAY) if (isBiz(t, off)) n++;
      res.textContent = plural(n, 'business day');
    }
    const s = parse($('hh-start').value), k = Math.trunc(window.ET.num($('hh-n').value)), r2 = $('hh-result');
    if (s === null || !isFinite(k)) { r2.textContent = window.ET.numError($('hh-n').value) || 'Pick a date and a number.'; return; }
    if (Math.abs(k) > 100000) { r2.textContent = 'Use a number below 100,000.'; return; }
    let t = s, left = Math.abs(k);
    const step = k < 0 ? -DAY : DAY;
    while (left > 0) { t += step; if (isBiz(t, off)) left--; }
    r2.textContent = long(t);
  }

  // ---- Age ----
  function age() {
    const a = parse($('g-birth').value), b = parse($('g-asof').value), res = $('g-result'), det = $('g-detail');
    det.textContent = '';
    if (a === null || b === null) { res.textContent = 'Pick both dates.'; return; }
    if (a > b) { res.textContent = 'The birth date is after the other date.'; return; }
    const B = new Date(a);
    // A 29 February birthday is counted on 1 March in years with no 29 February.
    const leapDay = B.getUTCMonth() === 1 && B.getUTCDate() === 29;
    const bday = (yr) => (leapDay && daysInMonth(yr, 1) === 28) ? Date.UTC(yr, 2, 1) : Date.UTC(yr, B.getUTCMonth(), B.getUTCDate());
    let [y, m, d] = ymd(a, b);
    if (leapDay) { // count whole years to the birthday date used in each year, then months and days from that date
      y = new Date(b).getUTCFullYear() - B.getUTCFullYear();
      if (bday(B.getUTCFullYear() + y) > b) y--;
      [, m, d] = ymd(bday(B.getUTCFullYear() + y), b);
    }
    res.textContent = ymdText([y, m, d]);
    let next = bday(new Date(b).getUTCFullYear());
    if (next < b) next = bday(new Date(b).getUTCFullYear() + 1);
    const left = Math.round((next - b) / DAY);
    det.textContent = plural(Math.round((b - a) / DAY), 'day') + ' old. ' + (left === 0 ? 'Their birthday is on this date.' : 'Next birthday: ' + long(next) + ' (in ' + plural(left, 'day') + ').') + (leapDay ? ' Born on 29 February: in years with no 29 February, the birthday is counted on 1 March.' : '');
  }

  // ---- Countdown ----
  const toLocalInput = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  let target = null;
  function readTarget() {
    const v = $('c-when').value;
    target = v ? new Date(v).getTime() : null; // datetime-local with no offset = this device's clock
    if (isNaN(target)) target = null;
  }
  function writeHash() {
    if (!$('p-countdown').hidden || location.hash.startsWith('#countdown')) {
      let h = '#countdown';
      if (target !== null) {
        const z = $('c-z').checked;
        h += '&n=' + encodeURIComponent($('c-name').value) + '&d=' + (z ? new Date(target).toISOString().slice(0, 16) : $('c-when').value) + '&z=' + (z ? 1 : 0);
      }
      history.replaceState(null, '', h);
    }
    $('c-link').value = location.href;
  }
  let linkNote = ''; // a plain message about a share link that could not be read fully
  function loadHash() {
    const parts = location.hash.slice(1).split('&');
    let unreadable = false;
    const p = Object.fromEntries(parts.slice(1).map((x) => {
      const i = x.indexOf('=');
      try { return [x.slice(0, i), decodeURIComponent(x.slice(i + 1))]; } catch (e) { unreadable = true; return [x.slice(0, i), '']; }
    }));
    if (tabs.show('p-' + parts[0]) && parts[0] === 'countdown' && p.d) {
      const z = p.z === '1';
      const ms = z ? Date.parse(p.d + ':00Z') : new Date(p.d).getTime();
      if (!isNaN(ms)) {
        $('c-name').value = (p.n || '').slice(0, 80);
        $('c-z').checked = z;
        $('c-when').value = toLocalInput(ms);
        if (unreadable) linkNote = 'Part of this link could not be read, so some of it was left out.';
        return true;
      }
    }
    if (parts[0] === 'countdown' && parts.length > 1) linkNote = 'This link could not be read, so the default countdown is shown.';
    return false;
  }
  function tick() {
    const title = $('c-title'), st = $('c-status');
    title.textContent = $('c-name').value;
    const note = linkNote ? ' ' + linkNote : '';
    if (target === null) { st.textContent = 'Pick a date and time.' + note; for (const k of 'dhms') $('c-' + k).textContent = '0'; return; }
    const diff = target - Date.now(), abs = Math.abs(diff);
    const parts = { d: Math.floor(abs / DAY), h: Math.floor(abs / 36e5) % 24, m: Math.floor(abs / 6e4) % 60, s: Math.floor(abs / 1e3) % 60 };
    for (const k of 'dhms') $('c-' + k).textContent = String(parts[k]);
    st.textContent = (diff >= 0 ? 'Time left until ' : 'This was ') + new Date(target).toLocaleString([], { dateStyle: 'full', timeStyle: 'short' }) + (diff >= 0 ? '.' : '. The numbers show how long ago.') + note;
  }
  function countdownChanged() { linkNote = ''; readTarget(); writeHash(); tick(); }
  ['c-name', 'c-when', 'c-z'].forEach((id) => $(id).addEventListener('input', countdownChanged));
  $('c-copy').addEventListener('click', (e) => copy($('c-link').value, e.currentTarget));
  setInterval(tick, 1000);

  // ---- Setup ----
  const defaults = { 'b-start': todayIso, 'b-end': todayIso, 'a-start': todayIso, 'h-start': todayIso, 'h-end': todayIso, 'hh-start': todayIso, 'g-asof': todayIso };
  for (const [id, v] of Object.entries(defaults)) $(id).value = v;
  const ny = new Date(now.getFullYear() + 1, 0, 1);
  $('c-name').value = 'New Year';
  $('c-when').value = toLocalInput(ny.getTime());

  for (const id of ['b-start', 'b-end', 'b-incl']) $(id).addEventListener('input', between);
  for (const id of ['a-start', 'a-dir', 'a-n', 'a-unit']) $(id).addEventListener('input', add);
  window.ET.fastPaste($('h-list'));
  for (const id of ['h-list', 'h-start', 'h-end', 'hh-start', 'hh-n']) $(id).addEventListener('input', business);
  for (const id of ['g-birth', 'g-asof']) $(id).addEventListener('input', age);
  between(); add(); business(); age();

  loadHash();
  readTarget();
  writeHash();
  tick();
})();

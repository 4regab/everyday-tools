/* Study kit: flashcards, exam planner, Pomodoro timer.
   Flashcard notes and "known" marks are kept in this browser's localStorage until the user deletes them.
   All text goes on the page with textContent. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const KEY = 'everyday-tools:flashcards';
  const num = window.ET.num;
  window.ET.tabs($('tablist'), {});

  // =============== Flashcards ===============
  const MAX_CARDS = 500;
  let cards = [], order = [], pos = 0, flipped = false;
  let known = new Set();

  // Cut a line at the first tab, else the first " - " (also en or em dash), else the first comma.
  function split(line) {
    let i = line.indexOf('\t');
    if (i >= 0) return [line.slice(0, i), line.slice(i + 1)];
    const m = /\s[-\u2013\u2014]\s/.exec(line);
    if (m) return [line.slice(0, m.index), line.slice(m.index + m[0].length)];
    i = line.indexOf(',');
    if (i >= 0) return [line.slice(0, i), line.slice(i + 1)];
    return null;
  }
  function parse(text) {
    const out = [], skipped = [];
    for (const raw of text.split('\n')) {
      const line = raw.replace(/\r/g, '').trim();
      if (!line) continue;
      const p = split(line);
      const t = p && p[0].trim(), d = p && p[1].trim();
      if (t && d) out.push({ t: t.slice(0, 300), d: d.slice(0, 1000) }); else skipped.push(line);
    }
    return { out, skipped };
  }
  const keyOf = (c) => c.t.toLowerCase();
  const visible = () => order.filter((i) => !($('fc-hide').checked && known.has(keyOf(cards[i]))));

  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify({ notes: $('fc-notes').value, known: [...known].slice(0, MAX_CARDS) })); } catch (e) { $('fc-msg').textContent = 'Saving is not available in this browser (private mode or blocked storage). Your cards still work in this tab.'; }
  }
  function show() {
    const vis = visible(), card = $('fc-card');
    $('fc-study').hidden = !cards.length;
    if (!cards.length) return;
    const nk = cards.filter((c) => known.has(keyOf(c))).length;
    $('fc-progress').textContent = 'Known: ' + nk + ' of ' + cards.length + ' cards';
    if (!vis.length) {
      $('fc-count').textContent = 'You know all the cards.';
      $('fc-side').textContent = 'Done'; $('fc-text').textContent = 'Every card is marked as known. Untick "Hide the cards I know" or start progress again.';
      card.setAttribute('aria-label', 'All cards are known'); $('fc-known').disabled = true;
      return;
    }
    $('fc-known').disabled = false;
    pos = ((pos % vis.length) + vis.length) % vis.length;
    const c = cards[vis[pos]];
    $('fc-count').textContent = 'Card ' + (pos + 1) + ' of ' + vis.length;
    $('fc-side').textContent = flipped ? 'Definition' : 'Term';
    $('fc-text').textContent = flipped ? c.d : c.t;
    card.setAttribute('aria-label', 'Card ' + (pos + 1) + ' of ' + vis.length + '. Showing the ' + (flipped ? 'definition' : 'term') + '. Press to flip.');
    const k = known.has(keyOf(c));
    $('fc-known').textContent = k ? 'Mark as not known' : 'I know this one';
    $('fc-known').setAttribute('aria-pressed', k ? 'true' : 'false');
  }
  function make(announce) {
    const { out, skipped } = parse($('fc-notes').value.slice(0, 60000));
    cards = out.slice(0, MAX_CARDS);
    order = cards.map((_, i) => i); pos = 0; flipped = false;
    if (announce) {
      let m = cards.length + ' card' + (cards.length === 1 ? '' : 's') + ' made.';
      if (out.length > MAX_CARDS) m += ' Only the first ' + MAX_CARDS + ' lines are used.';
      if (skipped.length) m += ' Skipped ' + skipped.length + ' line' + (skipped.length === 1 ? '' : 's') + ' without a tab, " - " or comma: "' + skipped[0].slice(0, 40) + '"' + (skipped.length > 1 ? ' and more' : '') + '.';
      if (!cards.length) m = 'No cards yet. Write one card on each line, like: term - definition.';
      $('fc-msg').textContent = m;
    }
    persist(); show();
  }
  window.ET.fastPaste($('fc-notes'));
  $('fc-make').addEventListener('click', () => make(true));
  $('fc-notes').addEventListener('input', () => { persist(); });
  $('fc-card').addEventListener('click', () => { flipped = !flipped; show(); });
  $('fc-next').addEventListener('click', () => { pos++; flipped = false; show(); });
  $('fc-prev').addEventListener('click', () => { pos--; flipped = false; show(); });
  $('fc-shuffle').addEventListener('click', () => {
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    pos = 0; flipped = false; show(); window.ET.say('Cards shuffled');
  });
  $('fc-known').addEventListener('click', () => {
    const vis = visible(); if (!vis.length) return;
    const k = keyOf(cards[vis[pos]]);
    if (known.has(k)) known.delete(k); else known.add(k);
    flipped = false;
    if (!$('fc-hide').checked) pos++; // move on after marking; when hidden, the next card slides into this spot
    persist(); show();
  });
  $('fc-hide').addEventListener('change', () => { pos = 0; flipped = false; show(); });
  $('fc-reset').addEventListener('click', () => { known = new Set(); pos = 0; flipped = false; persist(); show(); window.ET.say('Progress cleared'); });
  $('fc-delete').addEventListener('click', () => {
    try { localStorage.removeItem(KEY); } catch (e) { /* nothing to remove */ }
    $('fc-notes').value = ''; cards = []; order = []; known = new Set(); pos = 0;
    $('fc-msg').textContent = 'Deleted. Your notes and progress are gone from this browser.';
    show();
  });
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && typeof saved.notes === 'string') {
      $('fc-notes').value = saved.notes.slice(0, 60000);
      if (Array.isArray(saved.known)) known = new Set(saved.known.filter((x) => typeof x === 'string').slice(0, MAX_CARDS));
      make(false);
      if (cards.length) $('fc-msg').textContent = 'Loaded your saved cards and progress from this browser.';
    }
  } catch (e) { /* no saved data */ }

  // =============== Exam planner ===============
  const DAY = 864e5;
  const iso = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; };
  const dlabel = (t) => new Date(t).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
  const hrs = (u) => String(u / 2);
  const now = new Date();
  $('ex-start').value = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');

  $('ex-make').addEventListener('click', () => {
    const prob = $('ex-problem'), sum = $('ex-summary'), ol = $('ex-plan');
    ol.textContent = ''; sum.hidden = true;
    const fail = (m) => { prob.textContent = m; prob.hidden = false; };
    prob.hidden = true;
    const s = iso($('ex-start').value), e = iso($('ex-date').value), h = num($('ex-hours').value);
    if (isNaN(s) || isNaN(e)) return fail('Pick the first study day and the exam date.');
    if (!(e > s)) return fail('The exam date must be after the first study day.');
    const days = Math.round((e - s) / DAY);
    if (days > 120) return fail('That is more than 120 days ahead. Pick a first study day closer to the exam.');
    if (!(h >= 0.5 && h <= 16)) return fail('Hours per day must be from 0.5 to 16.');
    const topics = $('ex-topics').value.split('\n').map((x) => x.trim().slice(0, 100)).filter(Boolean).slice(0, 50);
    if (!topics.length) return fail('Add at least one topic.');
    const perDay = Math.round(h * 2);                       // half-hour blocks per day
    const studyDays = days >= 2 && topics.length > 1 ? days - 1 : days; // the day before the exam is for revision
    const total = studyDays * perDay, n = topics.length, base = Math.floor(total / n), rem = total % n;
    const share = topics.map((_, i) => base + (i < rem ? 1 : 0));
    const left = [];
    let ti = 0;
    for (let d = 0; d < days; d++) {
      const li = document.createElement('li');
      li.className = 'rounded-lg border border-stone-300 bg-surface p-3';
      const day = document.createElement('strong'); day.textContent = dlabel(s + d * DAY);
      li.append(day, document.createTextNode(': '));
      const parts = [];
      if (d >= studyDays) parts.push('Revision: go over all topics (' + hrs(perDay) + ' h)');
      else {
        let cap = perDay;
        while (cap > 0 && ti < n) {
          if (share[ti] === 0) { ti++; continue; }
          const take = Math.min(cap, share[ti]);
          parts.push(topics[ti] + ' (' + hrs(take) + ' h)');
          share[ti] -= take; cap -= take;
          if (share[ti] === 0) ti++;
        }
      }
      li.append(document.createTextNode(parts.join(', ')));
      ol.append(li);
    }
    for (let i = 0; i < n; i++) if (base === 0 && i >= rem) left.push(topics[i]);
    sum.hidden = false;
    sum.textContent = days + ' day' + (days === 1 ? '' : 's') + ' to plan, ' + hrs(total) + ' study hours' + (studyDays < days ? ' plus a revision day' : '') + '. Each topic gets about ' + hrs(Math.floor(total / n)) + ' h' + (rem && base ? ' (some get 0.5 h more)' : '') + '.' + (Math.abs(h * 2 - perDay) > 1e-9 ? ' Hours per day are rounded to the nearest half hour.' : '');
    if (left.length) { prob.hidden = false; prob.textContent = 'Not enough time for every topic. No time left for: ' + left.join('; ') + '. Add study days or hours.'; }
  });

  // =============== Pomodoro ===============
  let baseTitle = document.title; // site.js adds the site name after it loads
  window.ET.ready.then(() => { if (!running) { baseTitle = document.title; } });
  let phase = 'work', round = 1, running = false, endAt = 0, leftMs = 0, timerId = 0, ac = null;
  const minutes = () => {
    const w = num($('pm-work').value), b = num($('pm-break').value), p = $('pm-problem');
    const ok = Number.isInteger(w) && w >= 1 && w <= 180 && Number.isInteger(b) && b >= 1 && b <= 60;
    p.hidden = ok; if (!ok) p.textContent = 'Focus time must be a whole number from 1 to 180 minutes, and break time from 1 to 60.';
    return ok ? { work: w, brk: b } : null;
  };
  const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  function paint() {
    const ms = running ? Math.max(0, endAt - Date.now()) : leftMs;
    $('pm-time').textContent = fmt(ms);
    $('pm-phase').textContent = phase === 'work' ? 'Focus' : 'Break';
    $('pm-round').textContent = 'Round ' + round;
    $('pm-start').textContent = running ? 'Pause' : (leftMs && leftMs < full() ? 'Resume' : 'Start');
    document.title = running ? fmt(ms) + ' ' + (phase === 'work' ? 'Focus' : 'Break') + ' | ' + baseTitle : baseTitle;
  }
  const full = () => { const m = minutes(); return m ? (phase === 'work' ? m.work : m.brk) * 60000 : 0; };
  function beep() {
    if (!$('pm-beep').checked || !ac) return;
    try {
      const t = ac.currentTime;
      for (let k = 0; k < 2; k++) {
        const o = ac.createOscillator(), g = ac.createGain(), at = t + k * 0.3;
        o.frequency.value = 880; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.25, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
        o.start(at); o.stop(at + 0.25);
      }
    } catch (e) { noSound(); }
  }
  // A device with no audio output (some browsers and test machines) gets a quiet note. The timer keeps working.
  function noSound() { ac = null; $('pm-sound-note').hidden = false; }
  function next(auto) {
    if (auto) beep();
    if (phase === 'work') phase = 'break'; else { phase = 'work'; round++; }
    leftMs = full();
    if (running) endAt = Date.now() + leftMs;
    paint();
  }
  function tick() {
    if (running && Date.now() >= endAt) next(true);
    paint();
  }
  $('pm-start').addEventListener('click', () => {
    if (running) { leftMs = Math.max(0, endAt - Date.now()); running = false; clearInterval(timerId); paint(); return; }
    if (!minutes()) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const r = ac.resume && ac.resume();
      if (r && r.catch) r.catch(noSound);
    } catch (e) { noSound(); }
    if (!leftMs) leftMs = full();
    running = true; endAt = Date.now() + leftMs;
    clearInterval(timerId); timerId = setInterval(tick, 250);
    paint();
  });
  $('pm-skip').addEventListener('click', () => { if (minutes()) next(false); });
  $('pm-reset').addEventListener('click', () => { running = false; clearInterval(timerId); phase = 'work'; round = 1; leftMs = full(); paint(); });
  for (const id of ['pm-work', 'pm-break']) $(id).addEventListener('input', () => { if (!running && minutes()) { leftMs = full(); paint(); } });
  leftMs = full(); paint();
})();

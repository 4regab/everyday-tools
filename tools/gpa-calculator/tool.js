/* Grade and GPA calculator. Plain arithmetic, no data leaves the page.
   Rules and their sources are written on the page under each tab. */
(function () {
  'use strict';
  const { el } = window.ET;
  const $ = (id) => document.getElementById(id);
  const num = window.ET.num;
  const MAX_CREDITS = 1000; // one row or one earlier total; the same limit is in every credits box
  // Why a credits box (credits, ECTS, units, weight) cannot be used: a number that is too big, then the reader's reason, then the plain rule.
  const creditProblem = (text, v, rule, row) => {
    const bad = window.ET.bigError(text, MAX_CREDITS) || window.ET.numError(text);
    return bad ? bad + (row == null ? '' : ' Row ' + (+row + 1) + '.') : rule;
  };
  const fix = (x, d) => (Math.round(x * Math.pow(10, d) + 1e-9) / Math.pow(10, d)).toFixed(d);
  const say = (id, text, bad) => { const e = $(id); e.textContent = text; e.classList.toggle('text-red-800', !!bad); };

  window.ET.tabs($('tablist'), {});

  // A list of rows the user can add to and remove from. cols: { key, label, type: 'text'|'num'|'select', opts, v, cls }.
  function list(prefix, cols, start, onChange) {
    const host = $(prefix + '-rows');
    let n = 0;
    function add(vals, quiet) {
      const i = n++;
      const row = el('div', { class: 'grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-lg border border-stone-300 p-2 sm:grid-cols-[2fr_1fr_1fr_auto]', 'data-row': i });
      cols.forEach((c, k) => {
        const id = prefix + '-' + c.key + '-' + i;
        let input;
        if (c.type === 'select') {
          input = el('select', { id, class: 'field' });
          for (const o of c.opts) input.append(el('option', { value: o[0], text: o[1] }));
        } else {
          input = el('input', { id, class: 'field', type: 'text', autocomplete: 'off', maxlength: c.type === 'text' ? '60' : '10' });
          if (c.type === 'num') input.setAttribute('inputmode', 'decimal');
          if (c.qty) input.setAttribute('data-qty', '');
        }
        input.value = (vals && vals[c.key] != null) ? vals[c.key] : c.v;
        row.append(el('div', { class: k === 0 ? 'col-span-3 sm:col-span-1' : '' }, el('label', { class: 'label', for: id, text: c.label }), input));
      });
      const rm = el('button', { type: 'button', class: 'btn-2 w-11 px-0', 'aria-label': 'Remove row ' + (i + 1), text: 'x' });
      rm.addEventListener('click', () => { row.remove(); onChange(); window.ET.say('Row removed'); });
      row.append(rm);
      host.append(row);
      if (!quiet) onChange();
    }
    $(prefix + '-add').addEventListener('click', () => add());
    host.addEventListener('input', onChange);
    host.addEventListener('change', onChange);
    for (const v of start) add(v, true);
    return () => [...host.children].map((r) => {
      const out = { i: r.dataset.row };
      for (const c of cols) out[c.key] = $(prefix + '-' + c.key + '-' + r.dataset.row).value;
      return out;
    });
  }

  // ---- US 4.0 ----
  const US = [['A+', 4], ['A', 4], ['A-', 3.7], ['B+', 3.3], ['B', 3], ['B-', 2.7], ['C+', 2.3], ['C', 2], ['C-', 1.7], ['D+', 1.3], ['D', 1], ['D-', 0.7], ['F', 0]];
  const usPts = Object.fromEntries(US);
  const usRows = list('us', [
    { key: 'name', label: 'Course (optional)', type: 'text', v: '' },
    { key: 'grade', label: 'Grade', type: 'select', opts: US.map((g) => [g[0], g[0] + ' (' + g[1].toFixed(1) + ')']), v: 'A' },
    { key: 'cred', label: 'Credits', type: 'num', qty: true, v: '3' },
  ], [{ grade: 'A' }, { grade: 'B+', cred: '4' }], usCalc);
  function usCalc() {
    let pts = 0, cr = 0;
    for (const r of usRows()) {
      const c = num(r.cred);
      if (r.cred.trim() === '') continue;
      if (!(c > 0 && c <= MAX_CREDITS)) return say('us-result', creditProblem(r.cred, c, 'Credits must be a number above 0 (row ' + (+r.i + 1) + ').', r.i), true), say('us-detail', '');
      pts += usPts[r.grade] * c; cr += c;
    }
    if (!cr) return say('us-result', 'Add a course with credits.'), say('us-detail', '');
    const gpa = pts / cr;
    say('us-result', 'Term GPA: ' + fix(gpa, 2) + ' (' + fix(cr, 2).replace(/\.?0+$/, '') + ' credits)');
    const pg = num($('us-prev-gpa').value), pc = num($('us-prev-cr').value);
    if ($('us-prev-gpa').value.trim() === '' && $('us-prev-cr').value.trim() === '') return say('us-detail', 'Quality points: ' + fix(pts, 2) + ' divided by ' + fix(cr, 2).replace(/\.?0+$/, '') + ' credits. Add your earlier GPA and credits to see your cumulative GPA.');
    if (!(pg >= 0 && pg <= 4.5) || !(pc >= 0 && pc <= MAX_CREDITS)) return say('us-detail', creditProblem($('us-prev-cr').value, pc, 'For the cumulative GPA, type your earlier GPA (0 to 4.5) and credits.'), true);
    say('us-detail', 'Cumulative GPA: ' + fix((pg * pc + pts) / (pc + cr), 2) + ' over ' + fix(pc + cr, 2).replace(/\.?0+$/, '') + ' credits.');
  }
  $('us-prev-gpa').addEventListener('input', usCalc); $('us-prev-cr').addEventListener('input', usCalc);

  // ---- UK ----
  const ukRows = list('uk', [
    { key: 'name', label: 'Module (optional)', type: 'text', v: '' },
    { key: 'mark', label: 'Mark (%)', type: 'num', v: '' },
    { key: 'w', label: 'Weight (credits or %)', type: 'num', qty: true, v: '20' },
  ], [{ mark: '70' }, { mark: '62' }, { mark: '58' }], ukCalc);
  function ukCalc() {
    let s = 0, w = 0;
    for (const r of ukRows()) {
      if (r.mark.trim() === '') continue;
      const m = num(r.mark), x = num(r.w);
      if (!(m >= 0 && m <= 100)) return say('uk-result', 'Marks must be between 0 and 100 (row ' + (+r.i + 1) + ').', true), say('uk-detail', '');
      if (!(x > 0 && x <= MAX_CREDITS)) return say('uk-result', creditProblem(r.w, x, 'Weights must be above 0 (row ' + (+r.i + 1) + ').', r.i), true), say('uk-detail', '');
      s += m * x; w += x;
    }
    if (!w) return say('uk-result', 'Add a module with a mark.'), say('uk-detail', '');
    const avg = s / w;
    const classOf = (x) => x >= 70 ? 'First class honours (a First)' : x >= 60 ? 'Upper second class (2:1)' : x >= 50 ? 'Lower second class (2:2)' : x >= 40 ? 'Third class' : 'Below 40: no honours class';
    const cls = classOf(avg);
    // Rounding to 1 decimal must not show a boundary number (like 60.0) next to the class below it: then show the unrounded number.
    const shown = classOf(+fix(avg, 1)) === cls ? fix(avg, 1) : classOf(+fix(avg, 2)) === cls ? fix(avg, 2) : (Math.floor(avg * 100) / 100).toFixed(2);
    say('uk-result', 'Weighted average ' + shown + '%: ' + cls);
    say('uk-detail', 'Exact average: ' + fix(avg, 2) + '%. Some universities round or move borderline marks up a class. Check your own rules.');
  }

  // ---- India ----
  function inCalc() {
    const rule = $('in-rule').value, c = num($('in-cgpa').value);
    $('in-mult-wrap').hidden = rule !== 'custom';
    if (!(c >= 0 && c <= 10)) return say('in-result', 'Type a CGPA between 0 and 10.', true), say('in-detail', '');
    let p, how;
    if (rule === 'vtu') { p = (c - 0.75) * 10; how = '(' + c + ' - 0.75) x 10'; }
    else if (rule === 'custom') {
      const m = num($('in-mult').value);
      if (!(m > 0 && m <= 20)) return say('in-result', 'Type your university\'s multiplier (for example 9.5).', true), say('in-detail', '');
      p = c * m; how = c + ' x ' + m;
    } else { p = c * Number(rule); how = c + ' x ' + rule; }
    if (p < 0) p = 0;
    say('in-result', 'About ' + fix(p, 2) + '%');
    say('in-detail', how + ' = ' + fix(p, 2) + '. The formula varies by university. This is an estimate, not an official percentage.');
  }
  for (const id of ['in-cgpa', 'in-rule', 'in-mult']) { $(id).addEventListener('input', inCalc); $(id).addEventListener('change', inCalc); }

  // ---- Germany ----
  const DE = ['1.0', '1.3', '1.7', '2.0', '2.3', '2.7', '3.0', '3.3', '3.7', '4.0', '5.0'];
  const deRows = list('de', [
    { key: 'name', label: 'Module (optional)', type: 'text', v: '' },
    { key: 'grade', label: 'Grade (1.0 best)', type: 'select', opts: DE.map((g) => [g, g]), v: '2.0' },
    { key: 'ects', label: 'Credits (ECTS)', type: 'num', qty: true, v: '5' },
  ], [{ grade: '1.3' }, { grade: '2.3', ects: '6' }, { grade: '2.0' }], deCalc);
  function deCalc() {
    let s = 0, w = 0, fails = 0;
    for (const r of deRows()) {
      if (r.ects.trim() === '') continue;
      const e = num(r.ects);
      if (!(e > 0 && e <= MAX_CREDITS)) return say('de-result', creditProblem(r.ects, e, 'Credits must be above 0 (row ' + (+r.i + 1) + ').', r.i), true), say('de-detail', '');
      s += num(r.grade) * e; w += e;
      if (r.grade === '5.0') fails++;
    }
    if (!w) return say('de-result', 'Add a module with credits.'), say('de-detail', '');
    const avg = s / w, cut = Math.floor(avg * 10 + 1e-9) / 10; // the page's rule: cut after the first decimal, the word follows the cut number
    const word = cut <= 1.5 ? 'sehr gut (very good)' : cut <= 2.5 ? 'gut (good)' : cut <= 3.5 ? 'befriedigend (satisfactory)' : cut <= 4.0 ? 'ausreichend (sufficient)' : 'nicht ausreichend (fail)';
    say('de-result', 'Average ' + fix(avg, 2) + ': ' + word);
    say('de-detail', 'Cut after the first decimal without rounding: ' + cut.toFixed(1) + '. Lower is better.' + (fails ? ' ' + fails + ' module' + (fails > 1 ? 's are' : ' is') + ' failed (5.0) and would need a resit.' : ''));
  }

  // ---- Australia ----
  const AU = [['HD', 'High Distinction (7)', 7], ['D', 'Distinction (6)', 6], ['C', 'Credit (5)', 5], ['P', 'Pass (4)', 4], ['F', 'Fail', null]];
  const auRows = list('au', [
    { key: 'name', label: 'Subject (optional)', type: 'text', v: '' },
    { key: 'grade', label: 'Grade', type: 'select', opts: AU.map((g) => [g[0], g[1]]), v: 'HD' },
    { key: 'units', label: 'Credit points or units', type: 'num', qty: true, v: '6' },
  ], [{ grade: 'HD' }, { grade: 'D', units: '3' }], auCalc);
  function auCalc() {
    const f = num($('au-fail').value);
    if (!(f >= 0 && f <= 7)) return say('au-result', 'Points for a Fail must be between 0 and 7.', true), say('au-detail', '');
    let s = 0, w = 0;
    for (const r of auRows()) {
      if (r.units.trim() === '') continue;
      const u = num(r.units);
      if (!(u > 0 && u <= MAX_CREDITS)) return say('au-result', creditProblem(r.units, u, 'Units must be above 0 (row ' + (+r.i + 1) + ').', r.i), true), say('au-detail', '');
      const p = r.grade === 'F' ? f : AU.find((g) => g[0] === r.grade)[2];
      s += p * u; w += u;
    }
    if (!w) return say('au-result', 'Add a subject with units.'), say('au-detail', '');
    say('au-result', 'GPA (7-point scale): ' + fix(s / w, 2));
    say('au-detail', 'Sum of points x units: ' + fix(s, 2) + ', divided by ' + fix(w, 2).replace(/\.?0+$/, '') + ' units.');
  }
  $('au-fail').addEventListener('input', auCalc);

  // ---- ECTS ----
  function ectsCalc() {
    const r = num($('ects-rank').value), t = num($('ects-total').value);
    if (!(Number.isInteger(r) && Number.isInteger(t) && r >= 1 && t >= 1 && r <= t)) return say('ects-result', 'Type whole numbers. The rank must be between 1 and the number of passing students.', true);
    const top = (r / t) * 100;
    const g = top <= 10 ? 'A' : top <= 35 ? 'B' : top <= 65 ? 'C' : top <= 90 ? 'D' : 'E';
    say('ects-result', 'ECTS grade ' + g + ' (you are in the best ' + fix(top, 1).replace(/\.0$/, '') + '% of passing students)');
  }
  $('ects-rank').addEventListener('input', ectsCalc); $('ects-total').addEventListener('input', ectsCalc);

  // ---- Final exam ----
  function finCalc() {
    const cur = num($('f-cur').value), w = num($('f-w').value), t = num($('f-t').value);
    if (!(cur >= 0 && cur <= 100) || !(w > 0 && w <= 100) || !(t >= 0 && t <= 100)) return say('f-result', 'Type percentages between 0 and 100. The final exam weight must be above 0.', true), say('f-detail', '');
    const need = (t - cur * (1 - w / 100)) / (w / 100), top = cur * (1 - w / 100) + w, low = cur * (1 - w / 100);
    if (need > 100 + 1e-9) {
      say('f-result', 'Not possible: you would need ' + fix(need, 1) + '% on the final.', true);
      say('f-detail', 'Even 100% on the final gives ' + fix(top, 1) + '% overall.');
    } else if (need <= 1e-9) {
      say('f-result', 'You already reach ' + t + '%, whatever you score on the final.');
      say('f-detail', 'With 0% on the final your overall grade is still ' + fix(low, 1) + '%.');
    } else {
      say('f-result', 'You need ' + fix(need, 1) + '% on the final exam');
      say('f-detail', 'Check: ' + cur + ' x ' + fix(1 - w / 100, 2) + ' + ' + fix(need, 1) + ' x ' + fix(w / 100, 2) + ' = ' + fix(cur * (1 - w / 100) + need * (w / 100), 1) + '.');
    }
  }
  for (const id of ['f-cur', 'f-w', 'f-t']) $(id).addEventListener('input', finCalc);

  usCalc(); ukCalc(); inCalc(); deCalc(); auCalc(); ectsCalc(); finCalc();
})();

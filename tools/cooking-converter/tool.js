/* Cooking converter. Weights are estimates (see page text). */
(function () {
  'use strict';
  const { el, copy } = window.ET;
  const $ = (id) => document.getElementById(id);
  window.ET.tabs($('tablist'));

  // ---- Units ----
  // ml per volume unit, grams per weight unit.
  const VOL = { cup: 236.588, cupm: 250, tbsp: 14.7868, tsp: 4.92892, floz: 29.5735, ml: 1, l: 1000 };
  const WT = { g: 1, kg: 1000, oz: 28.3495, lb: 453.592 };
  const UNITS = [
    ['cup', 'cups (US, 236.6 ml)'], ['cupm', 'cups (metric, 250 ml)'], ['tbsp', 'tablespoons'], ['tsp', 'teaspoons'],
    ['floz', 'fluid ounces (US)'], ['ml', 'milliliters (ml)'], ['l', 'liters (l)'],
    ['g', 'grams (g)'], ['kg', 'kilograms (kg)'], ['oz', 'ounces (weight)'], ['lb', 'pounds (lb)'],
  ];
  // Grams per US cup. Dry items: rounded from the King Arthur Baking weight chart. Liquids: typical density.
  const INGREDIENTS = [
    ['All-purpose flour', 120], ['Bread flour', 120], ['Whole wheat flour', 113], ['Granulated sugar', 198],
    ['Brown sugar (packed)', 213], ['Powdered sugar', 113], ['Butter', 227], ['Rice (long grain, uncooked)', 198],
    ['Milk', 244], ['Honey', 336], ['Cooking oil', 198], ['Cocoa powder', 84], ['Water', 237],
    ['Table salt', 288], ['Cornstarch', 112], ['Baking powder', 192], ['Peanut butter', 270], ['Maple syrup', 312],
  ];

  const fill = (sel, rows) => rows.forEach(([v, t]) => sel.append(el('option', { value: v, text: t })));
  fill($('from'), UNITS); fill($('to'), UNITS);
  INGREDIENTS.forEach(([n], i) => $('ingredient').append(el('option', { value: i, text: n })));
  $('from').value = 'cup'; $('to').value = 'g';

  const num = window.ET.num;
  function fmt(x) {
    if (!isFinite(x)) return '';
    const a = Math.abs(x);
    const d = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3;
    return String(Number(x.toFixed(d)));
  }
  // density in g per ml
  const density = () => INGREDIENTS[$('ingredient').value][1] / VOL.cup;
  function convert(amount, from, to, dens) {
    const fromVol = from in VOL, toVol = to in VOL;
    if (fromVol === toVol) {
      const t = fromVol ? VOL : WT;
      return (amount * t[from]) / t[to];
    }
    return fromVol ? (amount * VOL[from] * dens) / WT[to] : (amount * WT[from]) / dens / VOL[to];
  }
  const unitName = (u) => UNITS.find((x) => x[0] === u)[1];

  function updateUnits() {
    const amount = num($('amount').value);
    const res = $('units-result'), all = $('units-all');
    all.textContent = '';
    const [name, gCup] = INGREDIENTS[$('ingredient').value];
    $('density-note').textContent = name + ': about ' + gCup + ' g per US cup (' + (gCup / VOL.cup).toFixed(3) + ' g per ml). Used only when you switch between volume and weight.';
    if (!(amount >= 0)) { res.textContent = window.ET.numError($('amount').value) || 'Type a number, for example 2 or 1.5.'; return; }
    const d = density();
    res.textContent = fmt(amount) + ' ' + unitName($('from').value) + ' = ' + fmt(convert(amount, $('from').value, $('to').value, d)) + ' ' + unitName($('to').value);
    for (const [u, label] of UNITS) {
      all.append(el('tr', { class: 'border-b border-stone-200' },
        el('td', { class: 'py-2 pr-4', text: label }),
        el('td', { class: 'py-2 font-semibold', text: fmt(convert(amount, $('from').value, u, d)) })));
    }
  }
  ['amount', 'ingredient', 'from', 'to'].forEach((id) => $(id).addEventListener('input', updateUnits));
  updateUnits();

  // ---- Oven ----
  const GAS = [['¼', 110, 225], ['½', 120, 250], ['1', 140, 275], ['2', 150, 300], ['3', 170, 325], ['4', 180, 350], ['5', 190, 375], ['6', 200, 400], ['7', 220, 425], ['8', 230, 450], ['9', 240, 475]];
  for (const [g, c, f] of GAS) $('gas-table').append(el('tr', { class: 'border-b border-stone-200' }, el('td', { class: 'py-2', text: g }), el('td', { text: String(c) }), el('td', { text: String(f) })));
  const gasSel = el('select', { class: 'field', id: 'oven-gas', 'aria-label': 'Gas mark' });
  GAS.forEach(([g], i) => gasSel.append(el('option', { value: i, text: 'Gas mark ' + g })));
  gasSel.value = '6'; gasSel.hidden = true; // index 6 = gas mark 5
  $('oven-val').parentNode.append(gasSel);

  function updateOven() {
    const unit = $('oven-unit').value, res = $('oven-result'), note = $('oven-note');
    gasSel.hidden = unit !== 'G';
    $('oven-val').hidden = unit === 'G';
    $('oven-val').previousElementSibling.setAttribute('for', unit === 'G' ? 'oven-gas' : 'oven-val');
    let c, f;
    if (unit === 'G') { const row = GAS[gasSel.value]; c = row[1]; f = row[2]; }
    else {
      const v = num($('oven-val').value);
      if (!isFinite(v)) { res.textContent = window.ET.numError($('oven-val').value) || 'Type a temperature, for example 180.'; note.textContent = ''; return; }
      if (unit === 'C') { c = v; f = (v * 9) / 5 + 32; } else { f = v; c = ((v - 32) * 5) / 9; }
    }
    // nearest gas mark by Celsius
    const near = GAS.reduce((b, r) => (Math.abs(r[1] - c) < Math.abs(b[1] - c) ? r : b));
    res.textContent = Math.round(c) + ' °C = ' + Math.round(f) + ' °F = gas mark ' + near[0];
    const five = (x) => Math.round(x / 5) * 5;
    note.textContent = 'Most ovens are set in steps of 5 or 10: about ' + five(c) + ' °C or ' + five(f) + ' °F. Gas mark is the nearest match (' + near[1] + ' °C / ' + near[2] + ' °F).' + (c < 100 || c > 300 ? ' That is outside normal oven range.' : '');
  }
  ['oven-val', 'oven-unit', 'oven-gas'].forEach((id) => $(id).addEventListener('input', updateOven));
  updateOven();

  // ---- Scale ----
  const FR = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
  const NUM = '(\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+\\s*[½¼¾⅓⅔⅛]|[½¼¾⅓⅔⅛]|[.,]\\d+|\\d+(?:[.,]\\d+)*)';
  const LEAD = new RegExp('^(\\s*)' + NUM + '(?:(\\s*[-–]\\s*)' + NUM + ')?');
  function parseQty(s) {
    s = s.trim();
    let m;
    if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3];
    if ((m = s.match(/^(\d+)\/(\d+)$/))) return m[1] / m[2];
    if ((m = s.match(/^(\d+)\s*([½¼¾⅓⅔⅛])$/))) return +m[1] + FR[m[2]];
    if (FR[s]) return FR[s];
    return num(s); // the shared number reader: 1,5 and 1.5 are 1.5, 1,000 is 1000
  }
  const FRACS = [[0, ''], [1 / 8, '1/8'], [1 / 4, '1/4'], [1 / 3, '1/3'], [3 / 8, '3/8'], [1 / 2, '1/2'], [5 / 8, '5/8'], [2 / 3, '2/3'], [3 / 4, '3/4'], [7 / 8, '7/8'], [1, '']];
  function fmtQty(x) {
    let whole = Math.floor(x + 1e-9);
    const rest = x - whole;
    const best = FRACS.reduce((b, r) => (Math.abs(r[0] - rest) < Math.abs(b[0] - rest) ? r : b));
    if (Math.abs(best[0] - rest) > 0.02) return String(Number(x.toFixed(2)));
    if (best[0] === 1) whole += 1;
    return ((whole ? String(whole) : '') + (whole && best[1] ? ' ' : '') + best[1]) || '0';
  }
  // A number written with a decimal comma ("1,5", "0,5") is scaled with a decimal comma and no fractions.
  const commaStyle = (s) => /,\d{1,2}$|^0?,\d+$/.test(s.trim());
  function scaleOne(token, k) {
    const q = parseQty(token);
    if (!isFinite(q)) return null;
    if (window.ET.parseNumber(token).ambiguous) ambiguous = ambiguous || token.trim();
    return commaStyle(token) ? String(Number((q * k).toFixed(2))).replace('.', ',') : fmtQty(q * k);
  }
  let ambiguous = '';
  function updateScale() {
    const a = num($('serv-from').value), b = num($('serv-to').value), out = $('scaled');
    if (!(a > 0) || !(b > 0)) { out.textContent = window.ET.numError($('serv-from').value) || window.ET.numError($('serv-to').value) || 'Type the number of servings in both boxes.'; return; }
    const k = b / a;
    ambiguous = '';
    out.textContent = $('recipe').value.split('\n').map((line) => line.replace(LEAD, (all, sp, n1, dash, n2) => {
      const a1 = scaleOne(n1, k), a2 = n2 ? scaleOne(n2, k) : '';
      return a1 === null || a2 === null ? all : sp + a1 + (n2 ? dash + a2 : '');
    })).join('\n');
    $('scale-hint').textContent = window.ET.numHint(ambiguous);
    $('scale-hint').hidden = !ambiguous;
  }
  ['serv-from', 'serv-to', 'recipe'].forEach((id) => $(id).addEventListener('input', updateScale));
  $('scale-copy').addEventListener('click', (e) => copy($('scaled').textContent, e.currentTarget));
  updateScale();
})();

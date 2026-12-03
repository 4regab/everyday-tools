/* Printables generator. Every sheet is an SVG drawn in millimetres at the real paper size.
   Printing uses window.print() with an @page rule for the chosen paper. No PDF library.
   Text from the form goes in with textContent (SVG text), never as HTML. */
(function () {
  'use strict';
  const { el } = window.ET;
  const $ = (id) => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const SANS = 'system-ui, Arial, Helvetica, sans-serif', SERIF = "Georgia, 'Times New Roman', serif";
  const PAPERS = { a4: [210, 297, 'A4'], letter: [215.9, 279.4, 'Letter'] };

  const S = (tag, attrs, text) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
    if (text != null) e.textContent = text;
    return e;
  };
  const line = (x1, y1, x2, y2, color, w) => S('line', { x1: +x1.toFixed(3), y1: +y1.toFixed(3), x2: +x2.toFixed(3), y2: +y2.toFixed(3), stroke: color, 'stroke-width': w });
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  // Break text into lines of about `max` characters (words are not split).
  function wrap(text, max) {
    const out = [];
    for (const para of String(text).split('\n')) {
      let cur = '';
      for (const w of para.split(/\s+/).filter(Boolean)) {
        if (cur && (cur + ' ' + w).length > max) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
      }
      out.push(cur);
    }
    return out;
  }

  // Each type: fields (id k), default direction, and draw(svg, o, g) where g = { W, H, x0, y0, x1, y1 }. draw returns a short note or throws Error(message).
  const TYPES = {
    graph: {
      name: 'Graph paper', land: false,
      fields: [
        { k: 'size', label: 'Square size (mm)', v: 5, min: 1.5, max: 50 },
        { k: 'color', label: 'Line color', t: 'color', v: '#8fb8de' },
        { k: 'bold', label: 'Darker line every 5 squares', t: 'checkbox', v: true },
      ],
      draw(svg, o, g) {
        const n = Math.floor((g.x1 - g.x0) / o.size), m = Math.floor((g.y1 - g.y0) / o.size);
        if (n < 1 || m < 1) throw new Error('The squares are too big for this paper.');
        const gx = g.x0 + (g.x1 - g.x0 - n * o.size) / 2, gy = g.y0 + (g.y1 - g.y0 - m * o.size) / 2;
        for (let i = 0; i <= n; i++) { const l = line(gx + i * o.size, gy, gx + i * o.size, gy + m * o.size, o.color, o.bold && i % 5 === 0 ? 0.35 : 0.15); l.setAttribute('data-d', 'v'); svg.append(l); }
        for (let j = 0; j <= m; j++) { const l = line(gx, gy + j * o.size, gx + n * o.size, gy + j * o.size, o.color, o.bold && j % 5 === 0 ? 0.35 : 0.15); l.setAttribute('data-d', 'h'); svg.append(l); }
        return n + ' x ' + m + ' squares';
      },
    },
    lined: {
      name: 'Lined paper', land: false,
      fields: [
        { k: 'gap', label: 'Line spacing (mm). Wide ruled is about 8.7, college ruled about 7.1', v: 8, min: 4, max: 20 },
        { k: 'color', label: 'Line color', t: 'color', v: '#8fb8de' },
        { k: 'mline', label: 'Margin line on the left', t: 'checkbox', v: true },
        { k: 'mx', label: 'Margin line distance from the paper edge (mm)', v: 25, min: 10, max: 60 },
      ],
      draw(svg, o, g) {
        let n = 0;
        for (let y = g.y0 + o.gap; y <= g.y1 + 0.01; y += o.gap) { const l = line(g.x0, y, g.x1, y, o.color, 0.2); l.setAttribute('data-d', 'h'); svg.append(l); n++; }
        if (o.mline) { const x = Math.min(Math.max(o.mx, g.x0 + 2), g.x1 - 10); const l = line(x, g.y0, x, g.y1, '#d9534f', 0.3); l.setAttribute('data-d', 'margin'); svg.append(l); }
        return n + ' lines';
      },
    },
    dots: {
      name: 'Dot grid', land: false,
      fields: [
        { k: 'gap', label: 'Distance between dots (mm)', v: 5, min: 2, max: 30 },
        { k: 'dot', label: 'Dot size (mm)', v: 0.6, min: 0.2, max: 2 },
        { k: 'color', label: 'Dot color', t: 'color', v: '#555555' },
      ],
      draw(svg, o, g) {
        const n = Math.floor((g.x1 - g.x0) / o.gap) + 1, m = Math.floor((g.y1 - g.y0) / o.gap) + 1;
        const gx = g.x0 + (g.x1 - g.x0 - (n - 1) * o.gap) / 2, gy = g.y0 + (g.y1 - g.y0 - (m - 1) * o.gap) / 2;
        for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) svg.append(S('circle', { cx: +(gx + i * o.gap).toFixed(3), cy: +(gy + j * o.gap).toFixed(3), r: o.dot / 2, fill: o.color }));
        return n + ' x ' + m + ' dots';
      },
    },
    music: {
      name: 'Music staff paper', land: false,
      fields: [
        { k: 'gap', label: 'Space between the 5 lines (mm)', v: 2, min: 1.2, max: 4 },
        { k: 'between', label: 'Space between staves (mm)', v: 12, min: 4, max: 40 },
        { k: 'count', label: 'Number of staves (the most that fit is used if this is too big)', v: 10, min: 1, max: 40, int: true },
        { k: 'color', label: 'Line color', t: 'color', v: '#000000' },
      ],
      draw(svg, o, g) {
        const h = 4 * o.gap, fit = Math.floor((g.y1 - g.y0 + o.between) / (h + o.between));
        if (fit < 1) throw new Error('A staff does not fit on this paper.');
        const n = Math.min(o.count, fit), total = n * h + (n - 1) * o.between, top = g.y0 + (g.y1 - g.y0 - total) / 2;
        for (let s = 0; s < n; s++) for (let k = 0; k < 5; k++) { const l = line(g.x0, top + s * (h + o.between) + k * o.gap, g.x1, top + s * (h + o.between) + k * o.gap, o.color, 0.2); l.setAttribute('data-d', 'staff'); svg.append(l); }
        return n + ' staves' + (n < o.count ? ' (' + fit + ' fit)' : '');
      },
    },
    planner: {
      name: 'Weekly planner', land: true,
      fields: [
        { k: 'title', label: 'Title', t: 'text', v: 'Weekly planner' },
        { k: 'first', label: 'Week starts on', t: 'select', v: '1', opts: [['1', 'Monday'], ['0', 'Sunday']] },
        { k: 'date', label: 'Date of the first day (optional)', t: 'date', v: '' },
        { k: 'color', label: 'Accent color', t: 'color', v: '#0f766e' },
      ],
      draw(svg, o, g) {
        const land = g.W > g.H, cols = land ? 4 : 2, rows = land ? 2 : 4, top = g.y0 + 14;
        svg.append(S('text', { x: g.x0, y: g.y0 + 8, 'font-size': 8, 'font-weight': 700, 'font-family': SANS, fill: '#111' }, o.title));
        let first = +o.first, d0 = null;
        if (o.date) { d0 = new Date(o.date + 'T00:00:00Z'); if (isNaN(d0)) d0 = null; else first = d0.getUTCDay(); }
        const cw = (g.x1 - g.x0) / cols, ch = (g.y1 - top) / rows;
        for (let i = 0; i < 8; i++) {
          const cx = g.x0 + (i % cols) * cw, cy = top + Math.floor(i / cols) * ch;
          svg.append(S('rect', { x: +cx.toFixed(2), y: +cy.toFixed(2), width: +cw.toFixed(2), height: +ch.toFixed(2), fill: 'none', stroke: '#333', 'stroke-width': 0.35, 'data-cell': i }));
          svg.append(S('rect', { x: +cx.toFixed(2), y: +cy.toFixed(2), width: +cw.toFixed(2), height: 7, fill: o.color }));
          let label = 'Notes';
          if (i < 7) {
            label = DAYS[(first + i) % 7];
            if (d0) label += ', ' + new Date(d0.getTime() + i * 864e5).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
          }
          svg.append(S('text', { x: +(cx + 2).toFixed(2), y: +(cy + 5).toFixed(2), 'font-size': 4, 'font-weight': 700, 'font-family': SANS, fill: '#fff' }, label));
          for (let y = cy + 15; y < cy + ch - 2; y += 8) svg.append(line(cx + 2, y, cx + cw - 2, y, '#bbb', 0.15));
        }
        return '8 boxes';
      },
    },
    habit: {
      name: 'Habit tracker', land: true,
      fields: [
        { k: 'title', label: 'Title', t: 'text', v: 'Habit tracker' },
        { k: 'month', label: 'Month (optional)', t: 'text', v: '' },
        { k: 'rows', label: 'Number of habits', v: 12, min: 1, max: 25, int: true },
        { k: 'days', label: 'Number of days', v: 31, min: 7, max: 31, int: true },
        { k: 'color', label: 'Accent color', t: 'color', v: '#0f766e' },
      ],
      draw(svg, o, g) {
        const nameW = 45, top = g.y0 + 16, cw = (g.x1 - g.x0 - nameW) / o.days, rh = Math.min(11, (g.y1 - top - 6) / o.rows);
        svg.append(S('text', { x: g.x0, y: g.y0 + 8, 'font-size': 8, 'font-weight': 700, 'font-family': SANS, fill: '#111' }, o.title + (o.month ? ': ' + o.month : '')));
        svg.append(S('text', { x: g.x0, y: top + 4, 'font-size': 3.5, 'font-family': SANS, fill: '#111' }, 'Habit'));
        for (let d = 0; d < o.days; d++) svg.append(S('text', { x: +(g.x0 + nameW + d * cw + cw / 2).toFixed(2), y: top + 4, 'font-size': 3, 'text-anchor': 'middle', 'font-family': SANS, fill: '#111' }, String(d + 1)));
        for (let r = 0; r < o.rows; r++) {
          const y = top + 6 + r * rh;
          svg.append(S('rect', { x: g.x0, y: +y.toFixed(2), width: nameW, height: +rh.toFixed(2), fill: r % 2 ? '#fff' : '#f3f4f6', stroke: '#555', 'stroke-width': 0.2 }));
          for (let d = 0; d < o.days; d++) svg.append(S('rect', { x: +(g.x0 + nameW + d * cw).toFixed(2), y: +y.toFixed(2), width: +cw.toFixed(2), height: +rh.toFixed(2), fill: '#fff', stroke: o.color, 'stroke-width': 0.25, 'data-box': 1 }));
        }
        return o.rows + ' habits, ' + o.days + ' days';
      },
    },
    certificate: {
      name: 'Certificate', land: true,
      fields: [
        { k: 'title', label: 'Title', t: 'text', v: 'Certificate of Achievement' },
        { k: 'intro', label: 'Line above the name', t: 'text', v: 'This certificate is proudly presented to' },
        { k: 'name', label: 'Name', t: 'text', v: 'Your Name' },
        { k: 'body', label: 'Reason or message', t: 'area', v: 'For outstanding effort and great results.' },
        { k: 'left', label: 'Label under the left line', t: 'text', v: 'Date' },
        { k: 'right', label: 'Label under the right line', t: 'text', v: 'Signature' },
        { k: 'color', label: 'Border and title color', t: 'color', v: '#7a5c14' },
      ],
      draw(svg, o, g) {
        const cx = g.W / 2, w = g.x1 - g.x0, h = g.y1 - g.y0;
        svg.append(S('rect', { x: g.x0, y: g.y0, width: w, height: h, fill: 'none', stroke: o.color, 'stroke-width': 1.6 }));
        svg.append(S('rect', { x: g.x0 + 3, y: g.y0 + 3, width: w - 6, height: h - 6, fill: 'none', stroke: o.color, 'stroke-width': 0.4 }));
        // data-maxw: render() shrinks the text until it fits that width (it needs the browser to measure).
        const T = (txt, y, size, extra) => svg.append(S('text', Object.assign({ x: cx, y: +y.toFixed(2), 'text-anchor': 'middle', 'font-family': SERIF, 'font-size': size, 'data-maxw': w - 24, fill: '#222' }, extra || {}), txt));
        T(o.title, g.y0 + h * 0.22, 15, { fill: o.color, 'font-weight': 700, 'data-role': 'title' });
        T(o.intro, g.y0 + h * 0.36, 7);
        T(o.name, g.y0 + h * 0.5, 14, { 'font-style': 'italic', 'data-role': 'name' });
        svg.append(line(cx - w * 0.3, g.y0 + h * 0.53, cx + w * 0.3, g.y0 + h * 0.53, o.color, 0.4));
        wrap(o.body, Math.floor((w - 40) / 2.6)).slice(0, 6).forEach((t, i) => T(t, g.y0 + h * 0.63 + i * 8, 6.5, { 'data-role': 'body' }));
        const ly = g.y1 - 20;
        svg.append(line(g.x0 + 20, ly, g.x0 + 20 + 55, ly, '#333', 0.3));
        svg.append(line(g.x1 - 20 - 55, ly, g.x1 - 20, ly, '#333', 0.3));
        svg.append(S('text', { x: g.x0 + 20 + 27.5, y: ly + 6, 'text-anchor': 'middle', 'font-family': SERIF, 'font-size': 5, fill: '#222' }, o.left));
        svg.append(S('text', { x: g.x1 - 20 - 27.5, y: ly + 6, 'text-anchor': 'middle', 'font-family': SERIF, 'font-size': 5, fill: '#222' }, o.right));
        return 'certificate';
      },
    },
  };

  const typeSel = $('type');
  for (const [k, t] of Object.entries(TYPES)) typeSel.append(el('option', { value: k, text: t.name }));

  function buildFields() {
    const t = TYPES[typeSel.value], box = $('fields');
    box.textContent = '';
    for (const f of t.fields) {
      const id = 'o-' + f.k;
      let input;
      if (f.t === 'checkbox') {
        input = el('input', { id, type: 'checkbox', class: 'h-6 w-6' });
        input.checked = f.v;
        box.append(el('div', { class: 'flex items-center gap-2 sm:col-span-2' }, input, el('label', { for: id, text: f.label })));
        continue;
      }
      if (f.t === 'select') {
        input = el('select', { id, class: 'field' });
        for (const [v, l] of f.opts) input.append(el('option', { value: v, text: l }));
      } else if (f.t === 'area') {
        input = el('textarea', { id, class: 'field', rows: '3', maxlength: '300' });
      } else if (f.t === 'color') {
        input = el('input', { id, type: 'color', class: 'field p-1' });
      } else if (f.t === 'date') {
        input = el('input', { id, type: 'date', class: 'field' });
      } else if (f.t === 'text') {
        input = el('input', { id, type: 'text', class: 'field', maxlength: '80', autocomplete: 'off' });
      } else {
        input = el('input', { id, type: 'text', inputmode: 'decimal', class: 'field', autocomplete: 'off' });
      }
      input.value = f.v;
      box.append(el('div', { class: f.t === 'area' ? 'sm:col-span-2' : '' }, el('label', { class: 'label', for: id, text: f.label }), input));
    }
  }

  function values() {
    const t = TYPES[typeSel.value], o = {};
    for (const f of t.fields) {
      const inp = $('o-' + f.k);
      if (f.t === 'checkbox') o[f.k] = inp.checked;
      else if (f.min != null) {
        let n = Number(String(inp.value).replace(',', '.'));
        if (!isFinite(n) || inp.value.trim() === '') n = f.v;
        n = Math.min(f.max, Math.max(f.min, n));
        o[f.k] = f.int ? Math.round(n) : n;
      } else o[f.k] = inp.value;
    }
    return o;
  }

  function render() {
    const t = TYPES[typeSel.value], [pw, ph, pname] = PAPERS[$('paper').value];
    const land = $('orient').value === 'l', W = land ? ph : pw, H = land ? pw : ph;
    let M = Number(String($('margin').value).replace(',', '.'));
    if (!isFinite(M) || $('margin').value.trim() === '') M = 10;
    M = Math.min(40, Math.max(0, M));
    const svg = S('svg', { xmlns: NS, viewBox: '0 0 ' + W + ' ' + H, width: W + 'mm', height: H + 'mm', role: 'img', 'aria-label': 'Preview of ' + t.name + ' on ' + pname, preserveAspectRatio: 'xMinYMin meet' });
    svg.append(S('rect', { x: 0, y: 0, width: W, height: H, fill: '#fff' }));
    const prob = $('problem');
    let note = '';
    try {
      note = t.draw(svg, values(), { W, H, x0: M, y0: M, x1: W - M, y1: H - M });
      prob.hidden = true;
    } catch (e) {
      prob.textContent = e.message; prob.hidden = false;
    }
    const sheet = $('sheet');
    sheet.textContent = '';
    sheet.append(svg);
    for (const t of svg.querySelectorAll('text[data-maxw]')) {
      let size = +t.getAttribute('font-size');
      while (t.getBBox().width > +t.getAttribute('data-maxw') && size > 2) { size -= 0.5; t.setAttribute('font-size', size); }
    }
    sheet.className = land ? 'mx-auto max-w-2xl shadow' : 'mx-auto max-w-md shadow';
    document.documentElement.style.setProperty('--pw', W + 'mm');
    document.documentElement.style.setProperty('--ph', H + 'mm');
    $('page-style').textContent = '@page { size: ' + W + 'mm ' + H + 'mm; margin: 0; }';
    $('paper-name').textContent = pname;
    $('count').textContent = note;
  }

  typeSel.addEventListener('change', () => { buildFields(); $('orient').value = TYPES[typeSel.value].land ? 'l' : 'p'; render(); });
  for (const id of ['paper', 'orient', 'margin']) $(id).addEventListener('input', render);
  $('fields').addEventListener('input', render);
  $('print').addEventListener('click', () => window.print());

  buildFields();
  render();
})();

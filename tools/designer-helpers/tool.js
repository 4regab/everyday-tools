/* Designer helpers: contrast checker, palette from photo, gradient maker. */
(function () {
  'use strict';
  const { el, copy } = window.ET;
  const $ = (id) => document.getElementById(id);
  window.ET.tabs($('tablist'));

  // ---- Shared color helpers ----
  function parseHex(s) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(s).trim());
    if (!m) return null;
    let h = m[1];
    if (h.length === 3) h = h.replace(/./g, '$&$&');
    return '#' + h.toLowerCase();
  }
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const toHex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  function lum(hex) {
    const c = rgb(hex).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function ratio(a, b) {
    const x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  const inkFor = (hex) => (ratio(hex, '#000000') >= ratio(hex, '#ffffff') ? '#000000' : '#ffffff');

  // ---- Contrast ----
  const CHECKS = [['Normal text, level AA', 4.5], ['Large text, level AA', 3], ['Normal text, level AAA', 7], ['Large text, level AAA', 4.5], ['Buttons and icons (UI parts), level AA', 3]];
  function contrast() {
    const fg = parseHex($('fg-hex').value), bg = parseHex($('bg-hex').value), out = $('ratio'), body = $('wcag');
    body.textContent = '';
    if (!fg || !bg) { out.textContent = 'Type colors like #1a2b3c or #fff.'; return; }
    $('fg-pick').value = fg; $('bg-pick').value = bg;
    const r = ratio(fg, bg);
    const shown = Math.floor(r * 100) / 100; // round down so a near miss is not shown as a pass
    out.textContent = 'Contrast ratio ' + shown + ':1';
    for (const [name, need] of CHECKS) {
      body.append(el('tr', { class: 'border-b border-stone-200' },
        el('td', { class: 'py-2 pr-2', text: name }),
        el('td', { class: 'py-2 pr-2', text: need + ':1' }),
        el('td', { class: 'py-2 font-semibold', text: r >= need ? 'Pass' : 'Fail' })));
    }
    $('sample').style.color = fg;
    $('sample').style.backgroundColor = bg;
  }
  for (const k of ['fg', 'bg']) {
    $(k + '-hex').addEventListener('input', contrast);
    $(k + '-pick').addEventListener('input', (e) => { $(k + '-hex').value = e.target.value; contrast(); });
  }
  $('swap').addEventListener('click', () => { const t = $('fg-hex').value; $('fg-hex').value = $('bg-hex').value; $('bg-hex').value = t; contrast(); });
  contrast();

  // ---- Palette from photo ----
  // Median cut: split the pixel group with the widest color range at its middle until we have n groups.
  function medianCut(px, n) {
    const boxes = [px];
    const range = (b) => [0, 1, 2].map((c) => { let lo = 255, hi = 0; for (const p of b) { if (p[c] < lo) lo = p[c]; if (p[c] > hi) hi = p[c]; } return hi - lo; });
    while (boxes.length < n) {
      let bi = -1, bc = 0, br = 0;
      boxes.forEach((b, i) => {
        if (b.length < 2) return;
        const r = range(b), m = Math.max(...r);
        if (m > 0 && b.length * m > br) { br = b.length * m; bi = i; bc = r.indexOf(m); }
      });
      if (bi < 0) break;
      const b = boxes[bi].sort((p, q) => p[bc] - q[bc]);
      const mid = b.length >> 1;
      boxes.splice(bi, 1, b.slice(0, mid), b.slice(mid));
    }
    return boxes.sort((a, b) => b.length - a.length).map((b) => [0, 1, 2].map((c) => b.reduce((s, p) => s + p[c], 0) / b.length));
  }
  let colors = [];
  function showSwatches() {
    const ul = $('swatches');
    ul.textContent = '';
    for (const hex of colors) {
      const b = el('button', { type: 'button', class: 'flex min-h-20 w-full items-end rounded-lg border border-stone-500 p-2 text-left font-mono text-base font-semibold', 'aria-label': 'Copy ' + hex });
      b.style.backgroundColor = hex;
      b.style.color = inkFor(hex);
      b.textContent = hex;
      b.addEventListener('click', () => copy(hex));
      ul.append(el('li', {}, b));
    }
    $('pall-wrap').hidden = colors.length === 0;
  }
  function makePalette(img) {
    const c = $('pcanvas'), max = 160;
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
    c.width = w; c.height = h; c.hidden = false;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data, px = [];
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) px.push([d[i], d[i + 1], d[i + 2]]);
    if (!px.length) { $('pmsg').textContent = 'That image is empty.'; colors = []; showSwatches(); return; }
    colors = medianCut(px, parseInt($('pcount').value, 10)).map(toHex);
    $('pmsg').textContent = 'Found ' + colors.length + ' colors. Tap one to copy its code.';
    showSwatches();
  }
  let currentImg = null;
  $('photo').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    if (!/^image\//.test(f.type)) { $('pmsg').textContent = 'That file is not a picture.'; return; }
    const url = URL.createObjectURL(f), img = new Image();
    img.onload = () => { currentImg = img; makePalette(img); URL.revokeObjectURL(url); };
    img.onerror = () => { $('pmsg').textContent = 'This browser cannot open that picture. Try a JPEG or PNG.'; URL.revokeObjectURL(url); };
    img.src = url;
  });
  $('pcount').addEventListener('input', () => currentImg && makePalette(currentImg));
  $('pall').addEventListener('click', (e) => copy(':root {\n' + colors.map((c, i) => '  --color-' + (i + 1) + ': ' + c + ';').join('\n') + '\n}', e.currentTarget));

  // ---- Gradient ----
  const stops = [{ c: '#0f766e', p: 0 }, { c: '#f59e0b', p: 100 }];
  function gradient() {
    const type = $('gtype').value;
    $('angle-wrap').hidden = type !== 'linear';
    const angle = Math.max(0, Math.min(360, parseInt($('gangle').value, 10) || 0));
    const list = stops.slice().sort((a, b) => a.p - b.p).map((s) => s.c + ' ' + s.p + '%').join(', ');
    const g = type === 'linear' ? 'linear-gradient(' + angle + 'deg, ' + list + ')' : 'radial-gradient(circle, ' + list + ')';
    $('gpreview').style.background = g;
    $('gcss').value = 'background: ' + stops.slice().sort((a, b) => a.p - b.p)[0].c + ';\nbackground: ' + g + ';';
  }
  function drawStops() {
    const ul = $('stops');
    ul.textContent = '';
    stops.forEach((s, i) => {
      const color = el('input', { class: 'field w-16 shrink-0 p-1', type: 'color', value: s.c, 'aria-label': 'Color ' + (i + 1) });
      const pos = el('input', { class: 'field w-24', type: 'number', min: '0', max: '100', step: '1', value: String(s.p), 'aria-label': 'Position of color ' + (i + 1) + ' in percent' });
      const del = el('button', { type: 'button', class: 'btn-2', text: 'Remove', 'aria-label': 'Remove color ' + (i + 1) });
      del.disabled = stops.length <= 2;
      color.addEventListener('input', () => { s.c = color.value; gradient(); });
      pos.addEventListener('input', () => { s.p = Math.max(0, Math.min(100, parseInt(pos.value, 10) || 0)); gradient(); });
      del.addEventListener('click', () => { stops.splice(i, 1); drawStops(); gradient(); });
      ul.append(el('li', { class: 'flex flex-wrap items-center gap-2' }, color, pos, el('span', { class: 'text-base', text: '%' }), del));
    });
    $('addstop').disabled = stops.length >= 5;
  }
  $('addstop').addEventListener('click', () => { stops.push({ c: '#ffffff', p: 50 }); drawStops(); gradient(); });
  $('gtype').addEventListener('input', gradient);
  $('gangle').addEventListener('input', gradient);
  $('gcopy').addEventListener('click', (e) => copy($('gcss').value, e.currentTarget));
  drawStops();
  gradient();
})();

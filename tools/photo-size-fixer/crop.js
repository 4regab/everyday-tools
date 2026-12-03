/* Photo and file size fixer, part 2: ID and visa photo crop guide and print sheet.
   Sizes are in millimetres; pixel sizes are made at 300 dpi. Source texts name where each size comes from.
   No face detection. The head guide is only a drawing on screen. */
(function () {
  'use strict';
  const { download } = window.ET;
  const PS = window.PS;
  const $ = (id) => document.getElementById(id);
  const DPI = 300, IN = 25.4;
  const px = (mm) => Math.round((mm / IN) * DPI);

  // verified: true = size read on an official government or embassy page. false = say "check the official site".
  const PRESETS = [
    { id: 'us', g: 'Countries', name: 'US passport and visa', mm: [50.8, 50.8], text: '2 x 2 in (51 x 51 mm)', head: [25.4, 34.9], verified: true,
      src: 'Source: travel.state.gov, "Passport Photos" (printed 2 x 2 in) and "Digital Image Requirements" (online photo 600 to 1200 px, square). Head 1 to 1 3/8 in, chin to top. Online passport renewal asks for 54 KB to 10 MB.' },
    { id: 'uk', g: 'Countries', name: 'UK passport', mm: [35, 45], text: '35 x 45 mm', head: [29, 34], verified: true,
      online: [600, 750],
      src: 'Source: gov.uk, "Get a passport photo". Printed photo 35 x 45 mm, chin to crown 29 to 34 mm. A digital photo for the online form needs at least 600 x 750 pixels.' },
    { id: 'schengen', g: 'Countries', name: 'Schengen visa', mm: [35, 45], text: '35 x 45 mm', head: [32, 36], verified: false,
      src: 'Check the official site of the consulate you apply to. The size 35 x 45 mm follows the ICAO photo standard and is listed by visa centres such as VFS Global. We did not find one official EU page that gives the numbers. The head size 32 to 36 mm comes from visa centre guides.' },
    { id: 'in', g: 'Countries', name: 'India passport', mm: [50.8, 50.8], text: '2 x 2 in (51 x 51 mm)', verified: true,
      src: 'Source: photo specification sheets of Indian embassies and consulates (for example cgiistanbul.gov.in). Colour photo 2 x 2 in. For an online upload they list 20 to 100 KB and 350 to 1000 px. Check passportindia.gov.in for your case.' },
    { id: 'cn', g: 'Countries', name: 'China visa', mm: [33, 48], text: '33 x 48 mm', head: [28, 33], verified: true,
      src: 'Source: Chinese Visa Application Service Center (visaforchina.cn) and Chinese embassy pages. Head height 28 to 33 mm, head width 15 to 22 mm. Rules for an online upload differ, so check your visa centre.' },
    { id: 'ca', g: 'Countries', name: 'Canada passport', mm: [50, 70], text: '50 x 70 mm', head: [31, 36], verified: true,
      src: 'Source: canada.ca (IRCC), passport photo requirements. 50 x 70 mm, face 31 to 36 mm from chin to crown. Canada has more rules, for example a photographer stamp on the back, so read the official page.' },
    { id: 'au', g: 'Countries', name: 'Australia passport', mm: [35, 45], text: '35 x 45 mm', head: [32, 36], verified: true,
      src: 'Source: Australian embassy photo guidelines (embassy.gov.au): 35 to 40 mm wide and 45 to 50 mm high, so 35 x 45 mm fits. The head size 32 to 36 mm comes from guide sites, so check passports.gov.au.' },
    { id: 'jp', g: 'Countries', name: 'Japan passport', mm: [35, 45], text: '35 x 45 mm', head: [32, 36], verified: true,
      src: 'Source: Japanese embassy and consulate pages (emb-japan.go.jp). 35 x 45 mm, top of head to chin 32 to 36 mm. Some posts also accept the 2 x 2 in US size.' },
    { id: 'ph', g: 'Countries', name: 'Philippines passport', mm: [35, 45], text: '35 x 45 mm', verified: false,
      src: 'Check the official site (dfa.gov.ph or your embassy). We saw 35 x 45 mm only on non-official sites. Other sites report that the DFA takes your passport photo at the appointment, so you may not need to bring one. We could not read that on dfa.gov.ph.' },
    { id: 'g1', g: 'Common sizes', name: '1 x 1 in', mm: [25.4, 25.4], text: '1 x 1 in', verified: null, src: 'A common size, not tied to one country.' },
    { id: 'g2', g: 'Common sizes', name: '2 x 2 in', mm: [50.8, 50.8], text: '2 x 2 in', verified: null, src: 'A common size, not tied to one country.' },
    { id: 'g3', g: 'Common sizes', name: '3 x 4 cm', mm: [30, 40], text: '30 x 40 mm', verified: null, src: 'A common size, not tied to one country.' },
    { id: 'g4', g: 'Common sizes', name: '4 x 6 cm', mm: [40, 60], text: '40 x 60 mm', verified: null, src: 'A common size, not tied to one country.' },
  ];
  for (const p of PRESETS) { p.w = px(p.mm[0]); p.h = px(p.mm[1]); }
  window.PS.PRESETS = PRESETS;

  const sel = $('crop-preset');
  for (const grp of ['Countries', 'Common sizes']) {
    const og = document.createElement('optgroup');
    og.label = grp;
    for (const p of PRESETS.filter((x) => x.g === grp)) {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.name + ' (' + p.w + ' x ' + p.h + ' px)';
      og.append(o);
    }
    sel.append(og);
  }

  let src = null, view = null; // view = { s, cx, cy } (s = output pixels per photo pixel; cx, cy = photo point shown in the middle)
  const cv = $('crop-canvas'), ctx = cv.getContext('2d');
  let preset = PRESETS[0], W = 0, H = 0;

  function setPreset() {
    preset = PRESETS.find((p) => p.id === sel.value);
    const wrap = $('crop-size-wrap'), size = $('crop-size');
    size.textContent = '';
    const o1 = document.createElement('option'); o1.value = 'print'; o1.textContent = 'Print size, 300 dpi: ' + preset.w + ' x ' + preset.h + ' px'; size.append(o1);
    if (preset.online) {
      const o2 = document.createElement('option'); o2.value = 'online'; o2.textContent = 'Online upload minimum: ' + preset.online[0] + ' x ' + preset.online[1] + ' px'; size.append(o2);
    }
    wrap.hidden = !preset.online;
    $('crop-src').textContent = (preset.verified === false ? 'Not confirmed. ' : '') + preset.src;
    $('crop-head').textContent = preset.head ? 'Head guide: about ' + preset.head[0].toFixed(0) + ' to ' + preset.head[1].toFixed(0) + ' mm from chin to top of head (' + Math.round((preset.head[0] / preset.mm[1]) * 100) + '% to ' + Math.round((preset.head[1] / preset.mm[1]) * 100) + '% of the photo height).' : 'No head size is shown for this choice. Follow the rules of the office that asks for the photo.';
    applySize();
  }

  function outSize() {
    return $('crop-size').value === 'online' && preset.online ? preset.online : [preset.w, preset.h];
  }
  // W x H is the saved picture size. The drawing area and the saved photo share this shape.
  function applySize() {
    [W, H] = outSize();
    sizeBox();
    if (src) resetView();
    draw();
  }
  function updateInfo() {
    const [w, h] = outSize();
    $('crop-info').textContent = preset.name + ': ' + preset.text + ' = ' + w + ' x ' + h + ' pixels at 300 dpi';
    $('crop-dl-info').textContent = 'The saved photo will be exactly ' + w + ' x ' + h + ' pixels.';
  }

  // The drawing area has the same shape as the photo. Its size on screen follows the page width.
  function sizeBox() {
    const maxW = Math.min(360, (cv.parentElement.clientWidth || 360) - 8, Math.floor(window.innerHeight * 0.55 * (W / H)));
    const cw = Math.max(160, Math.floor(maxW)), ch = Math.round(cw * (H / W));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
    cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
    updateInfo();
  }

  const sMin = () => Math.min(W / src.w, H / src.h);
  const sCover = () => Math.max(W / src.w, H / src.h);
  const sMax = () => Math.max(sCover() * 4, sMin() * 2);
  const tOf = (s) => Math.log(s / sMin()) / Math.log(sMax() / sMin());
  const sOf = (t) => sMin() * Math.pow(sMax() / sMin(), t);

  function resetView() {
    view = { s: sCover(), cx: src.w / 2, cy: src.h / 2 };
    syncSlider();
  }
  function syncSlider() { $('crop-zoom').value = Math.round(tOf(view.s) * 1000); warn(); }
  function warn() {
    const w = $('crop-warn');
    const need = view.s > 1.0001; // more than 1 output pixel per photo pixel = enlarging
    w.hidden = !need;
    if (need) w.textContent = 'At this zoom the photo is enlarged to reach ' + W + ' x ' + H + ' pixels. It may look soft. A bigger or closer photo gives a better result.';
  }
  function clamp() {
    view.s = Math.min(sMax(), Math.max(sMin(), view.s));
    view.cx = Math.min(src.w, Math.max(0, view.cx));
    view.cy = Math.min(src.h, Math.max(0, view.cy));
  }

  // Paint the photo into a canvas of any size (f = canvas pixels per output pixel).
  function paint(g, f, withGuide) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W * f, H * f);
    if (src) {
      g.imageSmoothingQuality = 'high';
      g.setTransform(f * view.s, 0, 0, f * view.s, f * (W / 2 - view.cx * view.s), f * (H / 2 - view.cy * view.s));
      g.drawImage(src.img, 0, 0);
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
    if (withGuide && $('crop-guide').checked && preset.head) {
      const mid = (preset.head[0] + preset.head[1]) / 2, hh = (mid / preset.mm[1]) * H * f, ww = hh * 0.72;
      const top = (H * f - hh) * 0.42;
      g.save();
      g.lineWidth = 2 * (cv.width / 360 > 1 ? 1.5 : 1);
      g.setLineDash([8, 6]);
      g.strokeStyle = '#fff'; g.beginPath(); g.ellipse(W * f / 2, top + hh / 2, ww / 2, hh / 2, 0, 0, Math.PI * 2); g.stroke();
      g.lineDashOffset = 7; g.strokeStyle = '#0f766e'; g.beginPath(); g.ellipse(W * f / 2, top + hh / 2, ww / 2, hh / 2, 0, 0, Math.PI * 2); g.stroke();
      g.restore();
    }
  }
  function draw() { paint(ctx, cv.width / W, true); }

  async function exportCanvas() {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    paint(c.getContext('2d'), 1, false);
    return c;
  }

  // ---- events ----
  sel.addEventListener('change', setPreset);
  $('crop-size').addEventListener('change', applySize);
  $('crop-guide').addEventListener('change', draw);
  window.addEventListener('resize', () => { if (!$('crop-stage').hidden) { sizeBox(); draw(); } });

  $('crop-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    $('sheet-out').hidden = true; $('sheet-msg').hidden = true;
    try {
      const o = await PS.openImage(f);
      if (src) URL.revokeObjectURL(src.url);
      src = Object.assign(o, { file: f });
      $('crop-stage').hidden = false;
      sizeBox(); resetView(); draw();
      ET.say('Photo opened. Drag to move it and zoom to fit the frame.');
    } catch (err) {
      const m = $('crop-info'); m.textContent = err.message; src = null; $('crop-stage').hidden = true;
    }
  });

  // Drag to move, two fingers to zoom, wheel to zoom.
  const ptrs = new Map();
  let pinch = 0;
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
  const up = (e) => { ptrs.delete(e.pointerId); pinch = 0; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointermove', (e) => {
    if (!src || !ptrs.has(e.pointerId)) return;
    const prev = ptrs.get(e.pointerId), r = cv.getBoundingClientRect(), k = W / r.width; // output px per screen px
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 1) {
      view.cx -= ((e.clientX - prev[0]) * k) / view.s;
      view.cy -= ((e.clientY - prev[1]) * k) / view.s;
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) view.s *= d / pinch;
      pinch = d;
    }
    clamp(); syncSlider(); draw();
  });
  cv.addEventListener('wheel', (e) => { if (!src) return; e.preventDefault(); view.s *= e.deltaY < 0 ? 1.08 : 1 / 1.08; clamp(); syncSlider(); draw(); }, { passive: false });
  cv.addEventListener('keydown', (e) => {
    if (!src) return;
    const step = 10 / view.s, m = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (m) { view.cx += m[0]; view.cy += m[1]; }
    else if (e.key === '+' || e.key === '=') view.s *= 1.08;
    else if (e.key === '-' || e.key === '_') view.s /= 1.08;
    else return;
    e.preventDefault(); clamp(); syncSlider(); draw();
  });
  $('crop-zoom').addEventListener('input', (e) => { if (!src) return; view.s = sOf(e.target.value / 1000); clamp(); warn(); draw(); });
  $('crop-in').addEventListener('click', () => { if (!src) return; view.s *= 1.15; clamp(); syncSlider(); draw(); });
  $('crop-out').addEventListener('click', () => { if (!src) return; view.s /= 1.15; clamp(); syncSlider(); draw(); });

  $('crop-dl').addEventListener('click', async () => {
    if (!src) return;
    const c = await exportCanvas();
    const b = await PS.toBlob(c, 'image/jpeg', 0.95);
    const [w, h] = outSize();
    $('crop-dl-info').textContent = 'Saved ' + w + ' x ' + h + ' pixels, ' + PS.fmt(b.size) + '. Need a smaller file? Use the first tab on this saved photo.';
    download(b, 'photo-' + preset.id + '-' + w + 'x' + h + '.jpg');
  });

  // ---- print sheet (300 dpi) ----
  const PAPER = { '4x6': [1200, 1800, '4 x 6 inch'], a4: [Math.round((210 / IN) * DPI), Math.round((297 / IN) * DPI), 'A4'] };
  // Most copies that fit, in portrait or landscape, with a small gap if it still fits as many.
  function layout(SW, SH, w, h) {
    let best = null;
    for (const gap of [12, 0]) for (const rot of [false, true]) {
      const [pw, ph] = rot ? [SH, SW] : [SW, SH], m = gap ? 30 : 0;
      const cols = Math.floor((pw - 2 * m + gap) / (w + gap)), rows = Math.floor((ph - 2 * m + gap) / (h + gap));
      if (cols < 1 || rows < 1) continue;
      const n = cols * rows;
      if (!best || n > best.n) best = { n, cols, rows, gap, m, rot, pw, ph };
    }
    return best;
  }
  PS.layout = layout;

  $('sheet-make').addEventListener('click', async () => {
    if (!src) return;
    const [SW, SH, name] = PAPER[$('sheet-paper').value];
    const [w, h] = outSize();
    const L = layout(SW, SH, w, h), box = $('sheet-msg');
    box.hidden = false;
    if (!L) { box.textContent = 'This photo is bigger than the ' + name + ' sheet.'; $('sheet-out').hidden = true; return; }
    const raw = $('sheet-copies').value.trim();
    let n = L.n;
    if (raw) {
      const v = window.ET.num(raw);
      if (!Number.isInteger(v) || v < 1) { box.textContent = 'Type a whole number of copies, or leave it empty.'; return; }
      n = Math.min(v, L.n);
    }
    const photo = await exportCanvas();
    const c = $('sheet-canvas');
    c.width = L.pw; c.height = L.ph;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    const gw = L.cols * w + (L.cols - 1) * L.gap, gh = L.rows * h + (L.rows - 1) * L.gap;
    const x0 = Math.round((L.pw - gw) / 2), y0 = Math.round((L.ph - gh) / 2);
    for (let i = 0; i < n; i++) g.drawImage(photo, x0 + (i % L.cols) * (w + L.gap), y0 + Math.floor(i / L.cols) * (h + L.gap));
    if (L.gap) { // thin cut lines in the gaps
      g.fillStyle = '#9ca3af';
      for (let i = 1; i < L.cols; i++) g.fillRect(x0 + i * (w + L.gap) - L.gap / 2, y0 - 8, 1, gh + 16);
      for (let i = 1; i < L.rows; i++) g.fillRect(x0 - 8, y0 + i * (h + L.gap) - L.gap / 2, gw + 16, 1);
    }
    c.setAttribute('aria-label', 'Print sheet preview with ' + n + ' photos');
    $('sheet-out').hidden = false;
    box.textContent = n + ' photo' + (n === 1 ? '' : 's') + ' on one ' + name + ' sheet (' + L.pw + ' x ' + L.ph + ' px, 300 dpi). Up to ' + L.n + ' fit.' + (raw && Number(raw) > L.n ? ' You asked for ' + raw + ', but only ' + L.n + ' fit.' : '');
    c.dataset.n = n;
  });
  $('sheet-dl').addEventListener('click', async () => {
    const c = $('sheet-canvas');
    const b = await PS.toBlob(c, 'image/jpeg', 0.95);
    download(b, 'print-sheet-' + preset.id + '-' + $('sheet-paper').value + '.jpg');
  });

  setPreset();
})();

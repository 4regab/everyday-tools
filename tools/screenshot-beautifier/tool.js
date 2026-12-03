/* Screenshot beautifier. Everything is drawn on one canvas at the real export size. */
(function () {
  'use strict';
  const { download } = window.ET;
  const $ = (id) => document.getElementById(id);
  const MAX_W = 2400, MAX_FILE = 30 * 1024 * 1024;
  let img = null, name = 'screenshot';

  const msg = (t, bad) => { $('msg').textContent = t; $('msg').className = 'rounded-lg border p-3 text-sm ' + (bad ? 'border-red-700 bg-red-50 text-red-900' : 'border-stone-300 bg-stone-50 text-stone-800'); };

  function rr(g, x, y, w, h, r) { // rounded rectangle path
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  function settings() {
    return { bg: $('bg').value, custom: $('custom').value, frame: $('frame').value, shadow: +$('shadow').value, pad: +$('pad').value, rad: +$('rad').value };
  }

  // Draw into canvas c. Returns the pixel size. The screenshot fills the area inside the frame.
  function render(c, s) {
    const k = Math.min(1, MAX_W / img.naturalWidth);
    const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    const bar = s.frame === 'browser' ? 44 : 0;
    const bez = s.frame === 'phone' ? 16 : 0;
    const fw = w + 2 * bez, fh = h + bar + 2 * bez;        // the framed window
    const W = fw + 2 * s.pad, H = fh + 2 * s.pad;
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    // background
    if (s.bg === 'custom') g.fillStyle = s.custom;
    else if (s.bg.startsWith('solid:')) g.fillStyle = s.bg.slice(6);
    else { const [a, b] = s.bg.slice(5).split(','); const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; }
    g.fillRect(0, 0, W, H);
    // the window: rounded shape with a shadow
    const x = s.pad, y = s.pad;
    const r = s.frame === 'phone' ? Math.max(s.rad, 8) + bez : s.rad;
    g.save();
    if (s.shadow) { g.shadowColor = 'rgba(0,0,0,' + (s.shadow === 2 ? 0.5 : 0.28) + ')'; g.shadowBlur = s.shadow === 2 ? 60 : 32; g.shadowOffsetY = s.shadow === 2 ? 24 : 12; }
    rr(g, x, y, fw, fh, r);
    g.fillStyle = s.frame === 'phone' ? '#111827' : s.frame === 'browser' ? '#e7e5e4' : '#ffffff';
    g.fill();
    g.restore();
    // frame details
    if (s.frame === 'browser') {
      [['#ef4444', 22], ['#f59e0b', 42], ['#22c55e', 62]].forEach(([col, dx]) => { g.beginPath(); g.arc(x + dx, y + bar / 2, 7, 0, 6.2832); g.fillStyle = col; g.fill(); });
      rr(g, x + 88, y + 10, Math.max(40, fw - 88 - 20), bar - 20, (bar - 20) / 2); g.fillStyle = '#ffffff'; g.fill();
    }
    // the screenshot, clipped to rounded corners
    const ix = x + bez, iy = y + bar + bez;
    g.save();
    if (s.frame === 'browser') { // only the bottom corners are rounded
      g.beginPath(); const rr2 = Math.min(r, w / 2, h / 2);
      g.moveTo(ix, iy); g.lineTo(ix + w, iy); g.lineTo(ix + w, iy + h - rr2); g.arcTo(ix + w, iy + h, ix + w - rr2, iy + h, rr2);
      g.lineTo(ix + rr2, iy + h); g.arcTo(ix, iy + h, ix, iy + h - rr2, rr2); g.closePath();
    } else rr(g, ix, iy, w, h, s.frame === 'phone' ? Math.max(s.rad, 8) : s.rad);
    g.clip();
    g.fillStyle = '#ffffff'; g.fillRect(ix, iy, w, h);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, ix, iy, w, h);
    g.restore();
    if (s.frame === 'phone') { // plain camera pill at the top
      rr(g, x + fw / 2 - 36, y + 4, 72, 8, 4); g.fillStyle = '#374151'; g.fill();
    }
    return { W, H };
  }

  function update() {
    $('pad-v').textContent = $('pad').value; $('rad-v').textContent = $('rad').value;
    $('custom-wrap').hidden = $('bg').value !== 'custom';
    if (!img) return;
    const { W, H } = render($('canvas'), settings());
    $('size').textContent = 'Download size: ' + W + ' x ' + H + ' pixels.';
    $('dl').disabled = false;
  }
  for (const id of ['bg', 'custom', 'frame', 'shadow', 'pad', 'rad']) $(id).addEventListener('input', update);

  async function load(file) {
    img = null; $('dl').disabled = true; $('size').textContent = ''; $('canvas').width = 320; $('canvas').height = 200; // clear the old result while a new file loads or fails
    if (!file) return;
    if (/heic|heif/i.test(file.type + file.name)) return msg('HEIC photos cannot be opened by browsers. Export or share it as JPEG or PNG first.', true);
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) return msg('This file type is not supported. Use a PNG, JPEG or WebP picture.', true);
    if (file.size > MAX_FILE) return msg('This file is too big (limit 30 MB).', true);
    const url = URL.createObjectURL(file), im = new Image();
    im.src = url;
    try { await im.decode(); } catch (e) { URL.revokeObjectURL(url); return msg('The browser could not open this picture. It may be damaged.', true); }
    URL.revokeObjectURL(url);
    img = im;
    name = (file.name || 'screenshot').replace(/\.[^.]*$/, '').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'screenshot';
    msg('Screenshot opened: ' + im.naturalWidth + ' x ' + im.naturalHeight + ' pixels. Change the settings and download when it looks right.');
    update();
  }
  $('file').addEventListener('change', (e) => load(e.target.files[0]));
  document.addEventListener('paste', (e) => {
    const f = [...(e.clipboardData ? e.clipboardData.files : [])].find((x) => x.type.startsWith('image/'));
    if (f) { e.preventDefault(); load(f); }
  });

  $('dl').addEventListener('click', () => {
    if (!img) return;
    const c = document.createElement('canvas');
    render(c, settings());
    c.toBlob((b) => (b ? download(b, name + '-beautified.png') : msg('The browser could not make the PNG. Try a smaller padding or picture.', true)), 'image/png');
  });
  update();
})();

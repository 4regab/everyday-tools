/* Styled QR codes. Encoder: vendor/qrcodegen (Project Nayuki, MIT). */
(function () {
  'use strict';
  const { download } = window.ET;
  const $ = (id) => document.getElementById(id);
  let tab = 'p-link';
  window.ET.tabs($('tablist'), { onChange: (id) => { tab = id; render(); } });

  const esc = (s) => s.replace(/([\\;,:"])/g, '\\$1'); // Wi-Fi code escaping
  const vesc = (s) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([;,])/g, '\\$1'); // vCard escaping

  function payload() {
    if (tab === 'p-link') {
      const v = $('link').value.trim();
      if (!v) return '';
      return /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : 'https://' + v;
    }
    if (tab === 'p-text') return $('text').value;
    if (tab === 'p-wifi') {
      const ssid = $('ssid').value, sec = $('wsec').value;
      if (!ssid) return '';
      return 'WIFI:T:' + sec + ';S:' + esc(ssid) + ';' + (sec === 'nopass' ? '' : 'P:' + esc($('wpass').value) + ';') + ($('whidden').checked ? 'H:true;' : '') + ';';
    }
    const first = $('c-first').value.trim(), last = $('c-last').value.trim();
    const rows = { ORG: $('c-org').value.trim(), 'TEL;TYPE=CELL': $('c-tel').value.trim(), EMAIL: $('c-mail').value.trim(), URL: $('c-url').value.trim() };
    if (!first && !last && !Object.values(rows).some(Boolean)) return '';
    const lines = ['BEGIN:VCARD', 'VERSION:3.0', 'N:' + vesc(last) + ';' + vesc(first) + ';;;', 'FN:' + vesc((first + ' ' + last).trim())];
    for (const [k, v] of Object.entries(rows)) if (v) lines.push(k + ':' + vesc(v));
    lines.push('END:VCARD');
    return lines.join('\r\n');
  }

  const HEX = /^#[0-9a-f]{6}$/i;
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };

  // Build one path string used for both the canvas and the SVG.
  function shapePath(qr, border, shape) {
    const n = qr.size, d = [];
    const finder = (x, y) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!qr.getModule(x, y)) continue;
        const X = x + border, Y = y + border;
        if (shape === 'dots' && !finder(x, y)) {
          const r = 0.45;
          d.push('M' + (X + 0.5 - r) + ' ' + (Y + 0.5) + 'a' + r + ' ' + r + ' 0 1 0 ' + 2 * r + ' 0a' + r + ' ' + r + ' 0 1 0 ' + -2 * r + ' 0z');
        } else if (shape === 'rounded') {
          const r = 0.3, s = 1 - 2 * r;
          d.push('M' + (X + r) + ' ' + Y + 'h' + s + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r + 'v' + s + 'a' + r + ' ' + r + ' 0 0 1 ' + -r + ' ' + r + 'h' + -s + 'a' + r + ' ' + r + ' 0 0 1 ' + -r + ' ' + -r + 'v' + -s + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + -r + 'z');
        } else {
          d.push('M' + X + ' ' + Y + 'h1v1h-1z');
        }
      }
    }
    return d.join('');
  }

  let current = null; // { path, total, fg, bg, shape }
  function render() {
    const msg = $('msg'), info = $('info'), canvas = $('canvas');
    current = null;
    const text = payload();
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    $('dl-png').disabled = $('dl-svg').disabled = true;
    info.textContent = '';
    if (!text) { msg.textContent = 'Fill in the form to see your code.'; return; }
    const fg = $('fg').value, bg = $('bg').value;
    if (!HEX.test(fg) || !HEX.test(bg)) { msg.textContent = 'Pick valid colors.'; return; }
    const border = Math.max(0, Math.min(10, parseInt($('border').value, 10) || 0));
    let qr;
    try {
      const segs = qrcodegen.QrSegment.makeSegments(text);
      qr = qrcodegen.QrCode.encodeSegments(segs, qrcodegen.QrCode.Ecc[$('ecc').value], 1, 40, -1, false);
    } catch (e) {
      msg.textContent = 'That is too long for a QR code. Shorten it or use lower error correction.';
      return;
    }
    const shape = $('shape').value, total = qr.size + border * 2;
    current = { path: shapePath(qr, border, shape), total, fg, bg, shape };
    // Preview canvas: 4 pixels per canvas unit at least, sharp on phones.
    const px = Math.max(256, Math.min(1024, total * 8));
    canvas.width = canvas.height = px;
    drawTo(canvas.getContext('2d'), px);
    const ratio = (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05);
    const warns = [];
    if (ratio < 3) warns.push('Low contrast between the two colors. Many phones will not scan this.');
    else if (lum(fg) > lum(bg)) warns.push('Light code on a dark background. Some scanner apps cannot read this.');
    msg.textContent = warns.join(' ') || 'Ready. Scan it with your phone before you print it.';
    info.textContent = 'Version ' + qr.version + ', ' + qr.size + ' by ' + qr.size + ' squares.';
    $('dl-png').disabled = $('dl-svg').disabled = false;
  }

  function drawTo(ctx, px) {
    ctx.fillStyle = current.bg;
    ctx.fillRect(0, 0, px, px);
    ctx.save();
    ctx.scale(px / current.total, px / current.total);
    ctx.fillStyle = current.fg;
    ctx.fill(new Path2D(current.path));
    ctx.restore();
  }

  function size() { return Math.max(128, Math.min(2048, parseInt($('size').value, 10) || 512)); }

  $('dl-png').addEventListener('click', () => {
    if (!current) return;
    const s = size(), c = document.createElement('canvas');
    c.width = c.height = s;
    drawTo(c.getContext('2d'), s);
    c.toBlob((b) => download(b, 'qr-code.png'), 'image/png');
  });
  $('dl-svg').addEventListener('click', () => {
    if (!current) return;
    const s = size(), t = current.total;
    const svg = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + t + ' ' + t + '" width="' + s + '" height="' + s + '"' + (current.shape === 'square' ? ' shape-rendering="crispEdges"' : '') + '>\n<rect width="' + t + '" height="' + t + '" fill="' + current.bg + '"/>\n<path d="' + current.path + '" fill="' + current.fg + '"/>\n</svg>\n';
    download(new Blob([svg], { type: 'image/svg+xml' }), 'qr-code.svg');
  });

  for (const e of document.querySelectorAll('input, select, textarea')) e.addEventListener('input', render);
  render();
})();

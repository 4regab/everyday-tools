/* Privacy checker: read photo details, remove them, test a password offline.
   Every read is bounds-checked. All text goes on the page with textContent. */
(function () {
  'use strict';
  const { download, copy, el } = window.ET;
  const $ = (id) => document.getElementById(id);
  const MAX_FILE = 50 * 1024 * 1024, MAX_PIXELS = 40e6;
  const tabs = window.ET.tabs($('tablist'), { onChange: (id) => history.replaceState(null, '', '#' + (id === 'p-pass' ? 'password' : 'photo')) });
  if (location.hash === '#password') tabs.show('p-pass');

  const fmt = (b) => (b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1024 / 1024).toFixed(2) + ' MB');
  const msg = (t, bad) => { $('ph-msg').textContent = t; $('ph-msg').className = 'mt-3 rounded-lg border p-3 text-sm ' + (bad ? 'border-red-700 bg-red-50 text-red-900' : 'border-stone-300 bg-stone-50 text-stone-800'); };
  const ascii = (u8, a, b) => { let s = ''; for (let i = a; i < b && i < u8.length; i++) s += String.fromCharCode(u8[i]); return s; };
  const startsWith = (u8, off, str) => ascii(u8, off, off + str.length) === str;
  const utf8 = (u8, a, b) => new TextDecoder('utf-8').decode(u8.subarray(a, b));

  // ---------- EXIF (TIFF) reader ----------
  const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
  function readTiff(u8, base) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const le = ascii(u8, base, base + 2) === 'II';
    if (!le && ascii(u8, base, base + 2) !== 'MM') throw new Error('bad byte order');
    const u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le);
    if (u16(base + 2) !== 42) throw new Error('bad TIFF header');
    function ifd(off) {
      const out = {}, n = u16(base + off);
      if (n > 500) throw new Error('too many entries');
      for (let i = 0; i < n; i++) {
        const e = base + off + 2 + i * 12, tag = u16(e), type = u16(e + 2), count = u32(e + 4);
        const size = (TYPE_SIZE[type] || 1) * count;
        const at = size <= 4 ? e + 8 : base + u32(e + 8);
        if (size > 65536 || at + size > u8.length) continue;
        let v;
        if (type === 2) v = ascii(u8, at, at + count).replace(/\0.*$/s, '').trim();
        else if (type === 3) { v = []; for (let k = 0; k < count; k++) v.push(u16(at + k * 2)); }
        else if (type === 4) { v = []; for (let k = 0; k < count; k++) v.push(u32(at + k * 4)); }
        else if (type === 5) { v = []; for (let k = 0; k < count; k++) { const d = u32(at + k * 8 + 4); v.push(d ? u32(at + k * 8) / d : 0); } }
        else continue;
        out[tag] = v;
      }
      return out;
    }
    const r = { entries: 0 };
    const i0 = ifd(u32(base + 4)); r.entries += Object.keys(i0).length;
    const one = (v) => (Array.isArray(v) ? v[0] : v);
    r.make = i0[0x010f]; r.model = i0[0x0110]; r.software = i0[0x0131]; r.date = i0[0x0132]; r.orientation = one(i0[0x0112]);
    if (i0[0x8769]) { try { const ex = ifd(one(i0[0x8769])); r.entries += Object.keys(ex).length; r.date = ex[0x9003] || r.date; r.lens = ex[0xa434]; r.owner = ex[0xa430]; } catch (e) { /* keep what we have */ } }
    if (i0[0x8825]) {
      try {
        const g = ifd(one(i0[0x8825])); r.entries += Object.keys(g).length;
        const dms = (v) => (Array.isArray(v) && v.length === 3 ? v[0] + v[1] / 60 + v[2] / 3600 : null);
        const la = dms(g[2]), lo = dms(g[4]);
        if (la !== null && lo !== null) r.gps = { lat: (g[1] === 'S' ? -1 : 1) * la, lon: (g[3] === 'W' ? -1 : 1) * lo, alt: Array.isArray(g[6]) ? g[6][0] * (one(g[5]) === 1 ? -1 : 1) : null };
        else r.gpsOther = true;
      } catch (e) { /* ignore */ }
    }
    return r;
  }
  const safeTiff = (u8, base, info) => { try { Object.assign(info, readTiff(u8, base)); info.exif = true; } catch (e) { info.exif = true; info.exifBroken = true; } };
  const xmpBasics = (text, info) => { info.xmp = true; const m = /CreatorTool(?:="|>)([^"<]{1,80})/.exec(text); if (m) info.xmpTool = m[1]; };

  // ---------- format readers ----------
  const XMP_ID = 'http:' + '//ns.adobe.com/xap/1.0/\0'; // the standard label inside a JPEG, not a web address
  const JPEG_NO_LEN = (m) => m === 0x01 || (m >= 0xd0 && m <= 0xd8);
  function jpegSegments(u8) { // list of segments before the picture data; stops at SOS
    if (u8[0] !== 0xff || u8[1] !== 0xd8) throw new Error('not a JPEG');
    const segs = []; let p = 2;
    while (p + 3 < u8.length) {
      if (u8[p] !== 0xff) throw new Error('bad marker');
      while (u8[p + 1] === 0xff) p++;      // fill bytes
      const m = u8[p + 1];
      if (m === 0xda) { segs.push({ m, start: p, end: u8.length, sos: true }); return segs; }
      if (JPEG_NO_LEN(m)) { p += 2; continue; }
      const len = (u8[p + 2] << 8) | u8[p + 3];
      if (len < 2 || p + 2 + len > u8.length) throw new Error('bad segment');
      segs.push({ m, start: p, end: p + 2 + len, data: p + 4 });
      p += 2 + len;
    }
    throw new Error('no picture data');
  }
  function readJpeg(u8) {
    const info = { type: 'JPEG', other: [] };
    for (const s of jpegSegments(u8)) {
      if (s.sos) break;
      if (s.m >= 0xc0 && s.m <= 0xcf && s.m !== 0xc4 && s.m !== 0xc8 && s.m !== 0xcc) { info.h = (u8[s.data + 1] << 8) | u8[s.data + 2]; info.w = (u8[s.data + 3] << 8) | u8[s.data + 4]; }
      else if (s.m === 0xe1 && startsWith(u8, s.data, 'Exif\0\0')) safeTiff(u8, s.data + 6, info);
      else if (s.m === 0xe1 && startsWith(u8, s.data, XMP_ID)) xmpBasics(utf8(u8, s.data + 29, s.end), info);
      else if (s.m === 0xe1) info.other.push('another note block (APP1)');
      else if (s.m === 0xed) info.iptc = true;
      else if (s.m === 0xfe) info.comment = utf8(u8, s.data, s.end).slice(0, 120);
      else if (s.m >= 0xe3 && s.m <= 0xef && s.m !== 0xed && s.m !== 0xee) info.other.push('extra data block (APP' + (s.m - 0xe0) + ')');
    }
    return info;
  }
  function readPng(u8) {
    const info = { type: 'PNG', other: [], texts: [] };
    if (!startsWith(u8, 1, 'PNG')) throw new Error('not a PNG');
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let p = 8;
    while (p + 12 <= u8.length) {
      const len = dv.getUint32(p), type = ascii(u8, p + 4, p + 8), d = p + 8;
      if (d + len > u8.length) break;
      if (type === 'IHDR') { info.w = dv.getUint32(d); info.h = dv.getUint32(d + 4); }
      else if (type === 'eXIf') safeTiff(u8, d, info);
      else if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt') {
        let z = d; while (z < d + len && u8[z] !== 0) z++;
        const key = ascii(u8, d, z);
        if (key === 'XML:com.adobe.xmp') { xmpBasics(type === 'iTXt' ? utf8(u8, d, d + len) : '', info); }
        else {
          let val = '(compressed)';
          if (type === 'tEXt') val = ascii(u8, z + 1, d + len);
          else if (type === 'iTXt' && u8[z + 1] === 0) { let q = z + 3; for (let k = 0; k < 2 && q < d + len; k++) { while (q < d + len && u8[q] !== 0) q++; q++; } val = utf8(u8, q, d + len); }
          info.texts.push(key + ': ' + val.slice(0, 120));
          if (key === 'Software') info.software = val.slice(0, 120);
        }
      } else if (type === 'tIME') info.other.push('save time (tIME)');
      if (type === 'IEND') break;
      p = d + len + 4;
    }
    return info;
  }
  function readWebp(u8) {
    const info = { type: 'WebP', other: [] };
    if (ascii(u8, 0, 4) !== 'RIFF' || ascii(u8, 8, 12) !== 'WEBP') throw new Error('not a WebP');
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let p = 12;
    while (p + 8 <= u8.length) {
      const type = ascii(u8, p, p + 4), len = dv.getUint32(p + 4, true), d = p + 8;
      if (d + len > u8.length) break;
      if (type === 'VP8X') { info.w = 1 + (u8[d + 4] | (u8[d + 5] << 8) | (u8[d + 6] << 16)); info.h = 1 + (u8[d + 7] | (u8[d + 8] << 8) | (u8[d + 9] << 16)); }
      else if (type === 'EXIF') safeTiff(u8, startsWith(u8, d, 'Exif\0\0') ? d + 6 : d, info);
      else if (type === 'XMP ') xmpBasics(utf8(u8, d, d + len), info);
      p = d + len + (len & 1);
    }
    return info;
  }
  function readAny(u8) {
    if (u8[0] === 0xff && u8[1] === 0xd8) return readJpeg(u8);
    if (u8[0] === 0x89 && startsWith(u8, 1, 'PNG')) return readPng(u8);
    if (ascii(u8, 0, 4) === 'RIFF') return readWebp(u8);
    throw new Error('This is not a JPEG, PNG or WebP file.');
  }

  // ---------- remove, JPEG: drop note blocks, keep every other byte ----------
  function stripJpeg(u8) {
    const segs = jpegSegments(u8), parts = [u8.subarray(0, 2)];
    for (const s of segs) {
      if (s.sos) { parts.push(u8.subarray(s.start)); break; }      // picture data and the end marker, byte for byte
      const icc = s.m === 0xe2 && startsWith(u8, s.data, 'ICC_PROFILE\0');
      const drop = s.m === 0xe1 || s.m === 0xed || s.m === 0xfe || (s.m >= 0xe3 && s.m <= 0xec) || s.m === 0xef || (s.m === 0xe2 && !icc);
      if (!drop) parts.push(u8.subarray(s.start, s.end));
    }
    return new Blob(parts, { type: 'image/jpeg' });
  }

  // ---------- page ----------
  let file = null, bytes = null, info = null, out = null, outName = '';
  const row = (k, v) => el('tr', { class: 'border-b border-stone-200' }, el('th', { scope: 'row', class: 'py-2 pr-4 align-top font-semibold', text: k }), el('td', { class: 'py-2 align-top break-words', text: v }));
  const orientText = (o) => (!o || o === 1 ? 'Normal' : 'Turned by a hidden tag (value ' + o + ')');
  function rows(tbody, i) {
    const list = [];
    list.push(['File type', i.type + (i.w ? ', ' + i.w + ' x ' + i.h + ' pixels' : '')]);
    const cam = [i.make, i.model].filter(Boolean).join(' ');
    list.push(['Camera or phone', cam || 'Not found']);
    if (i.lens) list.push(['Lens', i.lens]);
    list.push(['Date and time taken', i.date || 'Not found']);
    list.push(['Software', i.software || i.xmpTool || 'Not found']);
    list.push(['Orientation', i.orientation ? orientText(i.orientation) : 'Not found']);
    list.push(['GPS place', i.gps ? i.gps.lat.toFixed(6) + ', ' + i.gps.lon.toFixed(6) + (i.gps.alt !== null ? ' (height ' + Math.round(i.gps.alt) + ' m)' : '') : i.gpsOther ? 'Found, but could not be read' : 'Not found']);
    if (i.owner) list.push(['Owner name', i.owner]);
    list.push(['Exif block', i.exif ? 'Present' + (i.entries ? ' (' + i.entries + ' entries)' : '') + (i.exifBroken ? ', could not be read fully' : '') : 'Not found']);
    list.push(['XMP block', i.xmp ? 'Present' : 'Not found']);
    if (i.type === 'JPEG') list.push(['IPTC block', i.iptc ? 'Present' : 'Not found']);
    if (i.comment) list.push(['Comment', i.comment]);
    for (const t of i.texts || []) list.push(['Text note', t]);
    for (const o of i.other) list.push(['Other', o]);
    tbody.replaceChildren(...list.map(([k, v]) => row(k, v)));
  }
  const hasDetails = (i) => !!(i.exif || i.xmp || i.iptc || i.comment || (i.texts && i.texts.length) || i.other.length);

  async function load(f) {
    $('ph-before').hidden = true; $('ph-after').hidden = true; out = null; file = null;
    if (!f) return msg('Choose a photo to start.');
    if (/heic|heif/i.test(f.type + f.name)) return msg('HEIC photos are not supported. Export or share the photo as JPEG first.', true);
    if (f.size > MAX_FILE) return msg('This file is ' + fmt(f.size) + '. The limit is 50 MB.', true);
    bytes = new Uint8Array(await f.arrayBuffer());
    try { info = readAny(bytes); } catch (e) { return msg(/^This is not/.test(e.message) ? e.message : 'This file could not be read. It may be damaged or not a JPEG, PNG or WebP photo.', true); }
    file = f;
    rows($('ph-rows'), info);
    $('ph-gps').hidden = !info.gps;
    if (info.gps) $('ph-map').value = 'https:' + '//www.openstreetmap.org/?mlat=' + info.gps.lat.toFixed(6) + '&mlon=' + info.gps.lon.toFixed(6) + '#map=16/' + info.gps.lat.toFixed(6) + '/' + info.gps.lon.toFixed(6);
    const w = $('ph-warn'), isJpeg = info.type === 'JPEG';
    const turned = info.orientation && info.orientation !== 1;
    w.hidden = !(isJpeg && turned);
    w.textContent = 'This photo is turned by a hidden tag. If you only remove the details, some apps will show it sideways. Use "Re-save photo with rotation applied" instead (lowers quality a little).';
    $('ph-resave').hidden = !(isJpeg && turned);
    $('ph-strip').textContent = 'Remove hidden details';
    $('ph-how').textContent = isJpeg
      ? 'For a JPEG, the note blocks are cut out and the picture data is kept byte for byte. The quality does not change.'
      : info.type === 'PNG' ? 'For a PNG, the picture is drawn again and saved as a new PNG. The pixels stay the same except where the picture is partly see-through, where they can change slightly. The color profile is lost.'
      : 'For a WebP, the picture is drawn again and saved as a new WebP. This lowers the quality a little.';
    $('ph-before').hidden = false;
    msg(hasDetails(info) ? 'Hidden details found. See the list below.' : 'No hidden details found in this photo.');
  }
  $('ph-file').addEventListener('change', (e) => load(e.target.files[0]));

  function finishOut(blob, name, note) {
    out = blob; outName = name;
    return blob.arrayBuffer().then((b) => {
      let i2; try { i2 = readAny(new Uint8Array(b)); } catch (e) { return msg('The new file could not be checked again.', true); }
      rows($('ph-rows2'), i2);
      $('ph-after-msg').textContent = (hasDetails(i2) ? 'Some details are still in the new file. See the list.' : 'No hidden details found in the new file.') + ' Size: ' + fmt(file.size) + ' before, ' + fmt(blob.size) + ' after. ' + note;
      $('ph-after').hidden = false;
    });
  }
  const stem = () => (file.name || 'photo').replace(/\.[^.]*$/, '').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'photo';

  async function resave(type) { // draw again on a canvas; the browser applies the rotation tag
    const url = URL.createObjectURL(file), img = new Image(); img.src = url;
    try { await img.decode(); } catch (e) { URL.revokeObjectURL(url); throw new Error('The browser could not open this photo.'); }
    let w = img.naturalWidth, h = img.naturalHeight;
    const k = Math.min(1, Math.sqrt(MAX_PIXELS / (w * h)));
    w = Math.round(w * k); h = Math.round(h * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }
    g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
    const blob = await new Promise((res) => c.toBlob(res, type, 0.92));
    if (!blob) throw new Error('The browser could not save the new picture.');
    return { blob, scaled: k < 1 };
  }

  $('ph-strip').addEventListener('click', async () => {
    if (!file) return;
    try {
      if (info.type === 'JPEG') await finishOut(stripJpeg(bytes), stem() + '-clean.jpg', 'The picture data was not changed.');
      else {
        const type = info.type === 'PNG' ? 'image/png' : 'image/webp';
        const r = await resave(type);
        await finishOut(r.blob, stem() + '-clean.' + (info.type === 'PNG' ? 'png' : 'webp'), (info.type === 'WebP' ? 'The picture was saved again, which lowers quality a little.' : 'The picture was drawn and saved again.') + (r.scaled ? ' It was made smaller to fit in memory.' : ''));
      }
    } catch (e) { msg('Could not remove the details: ' + e.message, true); }
  });
  $('ph-resave').addEventListener('click', async () => {
    if (!file) return;
    try { const r = await resave('image/jpeg'); await finishOut(r.blob, stem() + '-clean.jpg', 'The picture was saved again with the rotation applied, which lowers quality a little.'); }
    catch (e) { msg('Could not re-save the photo: ' + e.message, true); }
  });
  $('ph-dl').addEventListener('click', () => { if (out) download(out, outName); });
  $('ph-map-copy').addEventListener('click', () => copy($('ph-map').value, $('ph-map-copy')));

  // ---------- password strength (zxcvbn, offline) ----------
  const LEVELS = [['Very weak', 'w-1/5', 'bg-red-700'], ['Weak', 'w-2/5', 'bg-orange-700'], ['Fair', 'w-3/5', 'bg-amber-600'], ['Strong', 'w-4/5', 'bg-lime-700'], ['Very strong', 'w-full', 'bg-green-700']];
  const pw = $('pw');
  $('pw-show').addEventListener('change', () => { pw.type = $('pw-show').checked ? 'text' : 'password'; });
  pw.addEventListener('input', () => {
    const v = pw.value.slice(0, 100);
    $('pw-out').hidden = !v;
    if (!v) return;
    if (!window.zxcvbn) { $('pw-out').hidden = false; $('pw-rating').textContent = 'The test program did not load. Reload the page.'; return; }
    const r = window.zxcvbn(v);
    // Rated by the offline attack time below (zxcvbn's own 0-4 score is for slow online guessing and is too generous here).
    const lv = r.guesses_log10 < 10 ? 0 : r.guesses_log10 < 12 ? 1 : r.guesses_log10 < 14 ? 2 : r.guesses_log10 < 17 ? 3 : 4, L = LEVELS[lv];
    $('pw-rating').textContent = 'Rating: ' + L[0] + ' (' + (lv + 1) + ' out of 5)';
    $('pw-bar').className = 'h-3 ' + L[1] + ' ' + L[2];
    $('pw-time').textContent = 'Rough time to guess it, in a fast attack on a stolen database: ' + r.crack_times_display.offline_fast_hashing_1e10_per_second + '.';
    $('pw-warn').textContent = r.feedback.warning || '';
    const tips = r.feedback.suggestions.slice();
    if (lv < 3 && v.length < 12) tips.push('Longer is better. Try a phrase of four or more random words.');
    $('pw-tips').replaceChildren(...tips.map((t) => el('li', { text: t })));
  });
})();

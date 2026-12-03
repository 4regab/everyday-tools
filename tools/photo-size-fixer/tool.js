/* Photo and file size fixer, part 1: tabs and "photo to a size in KB". */
(function () {
  'use strict';
  const { download } = window.ET;
  const $ = (id) => document.getElementById(id);
  const PS = (window.PS = {});

  PS.fmt = (b) => (b < 1024 * 1024 ? (b / 1024).toFixed(1) + ' KB' : (b / 1024 / 1024).toFixed(2) + ' MB');
  PS.stem = (name) => (name || 'photo').replace(/\.[^.]*$/, '').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'photo';
  // iPhone, iPad and other WebKit browsers run out of canvas memory sooner than Chrome. Checked by user agent and by a Chromium-only feature that WebKit lacks.
  PS.lowMemory = (() => {
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const webkit = /AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg|OPR|Android|Firefox/.test(ua) && !('userAgentData' in navigator);
    return ios || webkit;
  })();
  PS.MAX_FILE = 50 * 1024 * 1024;
  PS.MAX_PIXELS = 40e6; // bigger pictures are scaled down first so phones do not run out of memory

  // Open an image file. Returns { img, w, h, url }. The browser applies the photo's rotation.
  PS.openImage = async function (file) {
    const heic = await window.ET.heicMessage(file);
    if (heic) throw new Error(heic);
    if (heic === null && !/^image\/(jpeg|png|webp)$/.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) throw new Error('This file type is not supported. Use a JPEG, PNG or WebP photo.');
    if (file.size > PS.MAX_FILE) throw new Error('This file is ' + PS.fmt(file.size) + '. The limit is 50 MB, so a phone does not run out of memory.');
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch (e) { URL.revokeObjectURL(url); throw new Error('The browser could not open this photo. It may be damaged.'); }
    return { img, w: img.naturalWidth, h: img.naturalHeight, url };
  };

  PS.toBlob = (canvas, type, q) => new Promise((res) => canvas.toBlob(res, type, q));

  // Tabs. The hash picks a tab: #image, #crop, #pdf.
  const names = { 'p-image': 'image', 'p-crop': 'crop', 'p-pdf': 'pdf' };
  const tabs = window.ET.tabs($('tablist'), { onChange: (id) => history.replaceState(null, '', '#' + names[id]) });
  const want = location.hash.slice(1);
  for (const [id, n] of Object.entries(names)) if (n === want) tabs.show(id);

  // ---- A. image to a target size ----
  let src = null; // { file, img, w, h, url }
  let outBlob = null, outName = '';
  const msg = (t, bad) => { $('img-msg').textContent = t; $('img-msg').className = 'mt-3 rounded-lg border p-3 text-sm ' + (bad ? 'border-red-700 bg-red-50 text-red-900' : 'border-stone-300 bg-stone-50 text-stone-800'); };

  $('img-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    $('img-go').disabled = true; $('img-dl').disabled = true; $('img-out').hidden = true; outBlob = null;
    for (const id of ['img-s0', 'img-s1', 'img-d0', 'img-d1', 'img-q']) $(id).textContent = '';
    $('img-preview').removeAttribute('src');
    if (src) URL.revokeObjectURL(src.url);
    src = null;
    if (!f) return msg('Choose a photo to start.');
    try {
      src = Object.assign(await PS.openImage(f), { file: f });
      msg('Photo opened: ' + src.w + ' x ' + src.h + ' pixels, ' + PS.fmt(f.size) + '. Set a target and press Shrink photo.');
      $('img-go').disabled = false;
    } catch (err) { msg(err.message, true); }
  });

  // Draw the picture at a scale on a white canvas (white stops see-through areas turning black in a JPEG).
  function draw(scale, type) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(src.w * scale));
    c.height = Math.max(1, Math.round(src.h * scale));
    const g = c.getContext('2d');
    if (type !== 'image/png') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
    g.imageSmoothingQuality = 'high';
    g.drawImage(src.img, 0, 0, c.width, c.height);
    return c;
  }

  // Find the best picture that is at most `limit` bytes. Prefers high quality; shrinks the picture only when quality 0.5 is not enough.
  // JPEG and WebP: binary search on quality at each picture size. PNG: only the picture size can change.
  async function fit(type, limit, startScale, progress) {
    const scales = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.15, 0.1].map((s) => s * startScale);
    let last = null;
    for (const s of scales) {
      const c = draw(s, type);
      progress(Math.round(s / startScale * 100));
      if (type === 'image/png') {
        const b = await PS.toBlob(c, type);
        last = { blob: b, c, q: null, s };
        if (b && b.size <= limit) return { ...last, ok: true };
        continue;
      }
      let lo = 0.5, hi = 0.95, best = null;
      const top = await PS.toBlob(c, type, hi);
      if (!top) return { ok: false, failed: true };
      if (top.size <= limit) return { blob: top, c, q: hi, s, ok: true };
      const low = await PS.toBlob(c, type, lo);
      last = { blob: low, c, q: lo, s };
      if (low.size > limit) continue;
      best = { blob: low, c, q: lo, s };
      for (let i = 0; i < 6; i++) {
        const mid = (lo + hi) / 2, b = await PS.toBlob(c, type, mid);
        if (b.size <= limit) { best = { blob: b, c, q: mid, s }; lo = mid; } else hi = mid;
      }
      return { ...best, ok: true };
    }
    // Last try: very low quality at the smallest picture size.
    if (type !== 'image/png') {
      const c = draw(scales[scales.length - 1], type);
      for (const q of [0.4, 0.3, 0.2, 0.1]) {
        const b = await PS.toBlob(c, type, q);
        last = { blob: b, c, q, s: scales[scales.length - 1] };
        if (b.size <= limit) return { ...last, ok: true };
      }
    }
    return { ...last, ok: false };
  }

  $('img-go').addEventListener('click', async () => {
    if (!src) return;
    const kb = window.ET.num($('img-kb').value);
    if (!(kb >= 5 && kb <= 20000)) return msg(window.ET.numError($('img-kb').value) || 'Type a target between 5 and 20000 KB.', true);
    const type = $('img-fmt').value, limit = Math.floor(kb * 1024);
    $('img-go').disabled = true; $('img-dl').disabled = true; $('img-out').hidden = true;
    msg('Working. This can take a few seconds for large photos.');
    await new Promise((r) => setTimeout(r, 30));
    try {
      const startScale = src.w * src.h > PS.MAX_PIXELS ? Math.sqrt(PS.MAX_PIXELS / (src.w * src.h)) : 1;
      const r = await fit(type, limit, startScale, () => {});
      if (!r.blob) throw new Error('This browser could not save the photo in that format. Try JPEG.');
      const gotType = r.blob.type || type;
      const ext = { 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/png': 'png' }[gotType] || 'jpg';
      outBlob = r.blob; outName = PS.stem(src.file.name) + '-small.' + ext;
      $('img-s0').textContent = PS.fmt(src.file.size);
      $('img-s1').textContent = PS.fmt(r.blob.size) + (r.ok ? '' : ' (still over the target)');
      $('img-d0').textContent = src.w + ' x ' + src.h + ' px';
      $('img-d1').textContent = r.c.width + ' x ' + r.c.height + ' px';
      $('img-q').textContent = r.q == null ? 'Lossless (PNG)' : Math.round(r.q * 100) + ' out of 100';
      const prev = $('img-preview');
      if (prev.dataset.url) URL.revokeObjectURL(prev.dataset.url);
      prev.dataset.url = prev.src = URL.createObjectURL(r.blob);
      $('img-out').hidden = false;
      $('img-dl').disabled = false;
      let m = r.ok ? 'Done. The photo is ' + PS.fmt(r.blob.size) + ', under your target of ' + kb + ' KB.' : 'This is as small as it can go without ruining the photo: ' + PS.fmt(r.blob.size) + '. Try a bigger target.';
      if (gotType !== type) m += ' This browser saved it as ' + gotType.replace('image/', '').toUpperCase() + ' instead.';
      if (r.s < 1 && r.ok) m += ' The picture size was reduced to reach the target.';
      msg(m, !r.ok);
    } catch (err) {
      msg(err.message || 'Something went wrong.', true);
    }
    $('img-go').disabled = false;
  });

  $('img-dl').addEventListener('click', () => { if (outBlob) download(outBlob, outName); });
})();

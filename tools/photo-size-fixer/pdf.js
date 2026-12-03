/* Photo and file size fixer, part 3: make a PDF smaller (best effort).
   Each page is drawn to a picture with pdf.js, saved as a JPEG, and put in a new PDF with pdf-lib.
   Both libraries load from vendor/ only when this tab is used. */
(function () {
  'use strict';
  const { download, el } = window.ET;
  const PS = window.PS;
  const $ = (id) => document.getElementById(id);
  const root = window.ET.root;
  const MAX_BYTES = 25 * 1024 * 1024, MAX_PAGES = PS.lowMemory ? 15 : 30;
  const MAX_PIXELS = PS.lowMemory ? 2e6 : 6e6, MAX_SCALE = PS.lowMemory ? 1.3 : 2.0; // iPhone and Safari: smaller pictures, fewer pages
  // [pixels per PDF point, JPEG quality]. 1.0 is 72 dpi, 2.0 is 144 dpi. Tried in order until the file fits.
  const LADDER = [[2.0, 0.8], [1.6, 0.7], [1.3, 0.6], [1.1, 0.5], [1.0, 0.4], [0.85, 0.35], [0.7, 0.3], [0.55, 0.25], [0.45, 0.2]];

  if (PS.lowMemory) $('pdf-file').labels[0].textContent = 'PDF file (up to 25 MB and ' + MAX_PAGES + ' pages)';

  let pdfjs = null, file = null, bytes = null, pageCount = 0, result = null, cancelled = false;
  const abs = (p) => new URL(root + p, location.href).href;
  const msg = (t, bad) => { const m = $('pdf-msg'); m.textContent = t; m.className = 'mt-3 rounded-lg border p-3 text-sm ' + (bad ? 'border-red-700 bg-red-50 text-red-900' : 'border-stone-300 bg-stone-50 text-stone-800'); };

  async function loadLibs() {
    if (!pdfjs) {
      pdfjs = await import(abs('vendor/pdfjs/pdf.min.mjs'));
      pdfjs.GlobalWorkerOptions.workerSrc = abs('vendor/pdfjs/pdf.worker.min.mjs');
    }
    if (!window.PDFLib) {
      await new Promise((ok, no) => {
        const s = el('script', { src: abs('vendor/pdf-lib/pdf-lib.min.js') });
        s.onload = ok; s.onerror = () => no(new Error('Could not load the PDF library.'));
        document.head.append(s);
      });
    }
  }
  // Returns the loaded PDF. Call close(doc) when done so the memory is freed.
  const tasks = new WeakMap();
  const close = (doc) => { const t = tasks.get(doc); if (t) t.destroy(); };
  const open = async (data) => {
    const task = pdfjs.getDocument({
    data, isEvalSupported: false,
    wasmUrl: abs('vendor/pdfjs/wasm/'), standardFontDataUrl: abs('vendor/pdfjs/standard_fonts/'),
    cMapUrl: abs('vendor/pdfjs/cmaps/'), cMapPacked: true, iccUrl: abs('vendor/pdfjs/iccs/'),
    });
    const doc = await task.promise;
    tasks.set(doc, task);
    return doc;
  };

  $('pdf-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    $('pdf-go').disabled = true; $('pdf-dl').disabled = true; result = null; file = null;
    if (!f) return msg('Choose a PDF to start.');
    if (f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) return msg('This is not a PDF file.', true);
    if (f.size > MAX_BYTES) return msg('This PDF is ' + PS.fmt(f.size) + '. The limit is 25 MB, so a phone does not run out of memory. Split the PDF first, or use a computer program.', true);
    msg('Reading the PDF.');
    try {
      await loadLibs();
      bytes = new Uint8Array(await f.arrayBuffer());
      const doc = await open(bytes.slice());
      pageCount = doc.numPages;
      close(doc);
      if (pageCount > MAX_PAGES) return msg('This PDF has ' + pageCount + ' pages. The limit is ' + MAX_PAGES + ' pages, so a phone does not run out of memory. Split the PDF first.', true);
      file = f;
      msg('PDF opened: ' + pageCount + ' page' + (pageCount === 1 ? '' : 's') + ', ' + PS.fmt(f.size) + '. Set a target and press Make PDF smaller.');
      $('pdf-go').disabled = false;
    } catch (err) {
      msg(err && err.name === 'PasswordException' ? 'This PDF is locked with a password. Remove the password first.' : 'The browser could not read this PDF. It may be damaged. ' + (err && err.message ? '(' + err.message + ')' : ''), true);
    }
  });

  // Draw every page at one setting and return the JPEG bytes. Stops early when the total is already over the limit.
  async function pass(doc, scale, quality, limit, onPage) {
    const out = [];
    let total = 0;
    for (let i = 1; i <= doc.numPages; i++) {
      if (cancelled) throw new Error('stopped');
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const s = Math.min(scale, MAX_SCALE, Math.sqrt(MAX_PIXELS / (base.width * base.height)), 2400 / Math.max(base.width, base.height));
      const vp = page.getViewport({ scale: s });
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(vp.width)); c.height = Math.max(1, Math.round(vp.height));
      await page.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: vp, background: '#ffffff' }).promise;
      const blob = await PS.toBlob(c, 'image/jpeg', quality);
      c.width = c.height = 0; page.cleanup(); // free the picture memory before the next page
      if (!blob) throw new Error('This browser could not make a JPEG.');
      const u8 = new Uint8Array(await blob.arrayBuffer());
      out.push({ u8, w: base.width, h: base.height });
      total += u8.length;
      onPage(i);
      await new Promise((r) => setTimeout(r, 0)); // let the browser free memory between pages
      if (total + 700 * doc.numPages > limit) return { out, total, over: true };
    }
    return { out, total, over: false };
  }

  async function build(pages) {
    const { PDFDocument } = window.PDFLib;
    const pdf = await PDFDocument.create();
    for (const p of pages) {
      const img = await pdf.embedJpg(p.u8);
      const page = pdf.addPage([p.w, p.h]);
      page.drawImage(img, { x: 0, y: 0, width: p.w, height: p.h });
    }
    return pdf.save();
  }

  $('pdf-go').addEventListener('click', async () => {
    if (!file) return;
    const kb = window.ET.num($('pdf-kb').value);
    if (!(kb >= 20 && kb <= 25000)) return msg(window.ET.numError($('pdf-kb').value) || 'Type a target between 20 and 25000 KB.', true);
    const limit = Math.floor(kb * 1024);
    if (file.size <= limit) return msg('This PDF is already ' + PS.fmt(file.size) + ', under your target of ' + kb + ' KB. Nothing to do.');
    cancelled = false; result = null;
    $('pdf-go').disabled = true; $('pdf-dl').disabled = true; $('pdf-cancel').hidden = false; $('pdf-bar').hidden = false; $('pdf-bar').value = 0;
    let doc, best = null, fits = false;
    try {
      await loadLibs();
      doc = await open(bytes.slice());
      for (let k = 0; k < LADDER.length && !fits; k++) {
        const [scale, q] = LADDER[k];
        msg('Trying setting ' + (k + 1) + ' of ' + LADDER.length + ' (' + Math.round(scale * 72) + ' dpi, JPEG quality ' + Math.round(q * 100) + '). Page 1 of ' + doc.numPages + '.');
        const r = await pass(doc, scale, q, limit, (i) => {
          $('pdf-bar').value = Math.round(((k + i / doc.numPages) / LADDER.length) * 100);
          msg('Trying setting ' + (k + 1) + ' of ' + LADDER.length + ' (' + Math.round(scale * 72) + ' dpi, JPEG quality ' + Math.round(q * 100) + '). Page ' + i + ' of ' + doc.numPages + '.');
        });
        if (r.over && k < LADDER.length - 1) continue;
        // last setting, or a setting that looks like it fits: build the real file to know its true size
        const full = r.over ? (await pass(doc, scale, q, Infinity, () => {})) : r;
        const data = await build(full.out);
        best = { data, scale, q };
        fits = data.length <= limit;
      }
      if (!best) throw new Error('No PDF was made.');
      result = best;
      const size = best.data.length;
      const small = size < file.size;
      const rep = [PS.fmt(file.size) + ' before, ' + PS.fmt(size) + ' after. Setting used: ' + Math.round(best.scale * 72) + ' dpi, JPEG quality ' + Math.round(best.q * 100) + '.'];
      if (!small) {
        result = null;
        msg('This PDF cannot be made smaller this way (it came out ' + PS.fmt(size) + ', not smaller than ' + PS.fmt(file.size) + '). It is probably already compact. ' + rep[0], true);
      } else if (fits) {
        $('pdf-dl').disabled = false;
        msg('Done. ' + rep[0] + ' It is under your target of ' + kb + ' KB. Pages are now pictures, so text cannot be selected.');
      } else {
        $('pdf-dl').disabled = false;
        msg('This is the smallest it can go at readable quality: ' + rep[0] + ' Still over your target of ' + kb + ' KB. You can download it, or try a bigger target.', true);
      }
    } catch (err) {
      msg(err.message === 'stopped' ? 'Stopped.' : 'Something went wrong: ' + (err.message || err), err.message !== 'stopped');
    } finally {
      if (doc) close(doc);
      $('pdf-cancel').hidden = true; $('pdf-bar').hidden = true; $('pdf-go').disabled = !file;
    }
  });
  $('pdf-cancel').addEventListener('click', () => { cancelled = true; });
  $('pdf-dl').addEventListener('click', () => { if (result) download(new Blob([result.data], { type: 'application/pdf' }), PS.stem(file.name) + '-small.pdf'); });
})();

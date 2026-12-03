/* Photo to text. Tesseract.js with the worker, core and English data all stored in vendor/tesseract.
   If any of the three paths were missing, the library would quietly download from a CDN, so all three are set. */
(function () {
  'use strict';
  const { copy, download } = window.ET;
  const $ = (id) => document.getElementById(id);
  const MAX_FILE = 30 * 1024 * 1024; // bytes
  const MAX_SIDE = 2000;             // pixels; bigger pictures are scaled down first
  let canvas = null, name = 'photo', busy = false, worker = null;

  const abs = (p) => new URL('../../vendor/tesseract/' + p, location.href).href;
  const msg = (t, bad) => { $('msg').textContent = t; $('msg').className = 'mt-3 rounded-lg border p-3 text-sm ' + (bad ? 'border-red-700 bg-red-50 text-red-900' : 'border-stone-300 bg-stone-50 text-stone-800'); };

  async function load(file) {
    $('go').disabled = true; canvas = null; $('preview').hidden = true;
    $('out').value = ''; $('copy').disabled = $('dl').disabled = true; // the old text belongs to the old picture
    if (!file) return msg('Choose a picture to start.');
    if (/heic|heif/i.test(file.type + file.name)) return msg('HEIC photos cannot be opened by browsers. Export or share the photo as JPEG first.', true);
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) return msg('This file type is not supported. Use a JPEG, PNG or WebP picture.', true);
    if (file.size > MAX_FILE) return msg('This file is too big (limit 30 MB).', true);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch (e) { URL.revokeObjectURL(url); return msg('The browser could not open this picture. It may be damaged.', true); }
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * k)); canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height); // white behind see-through PNGs
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    $('preview').src = url; $('preview').hidden = false;
    name = (file.name || 'photo').replace(/\.[^.]*$/, '').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'photo';
    msg('Picture ready: ' + img.naturalWidth + ' x ' + img.naturalHeight + ' pixels' + (k < 1 ? ', scaled down to ' + canvas.width + ' x ' + canvas.height + ' for reading' : '') + '. Press Read the text.');
    $('go').disabled = false;
  }
  $('file').addEventListener('change', (e) => load(e.target.files[0]));
  document.addEventListener('paste', (e) => {
    const f = [...(e.clipboardData ? e.clipboardData.files : [])].find((x) => x.type.startsWith('image/'));
    if (f) { e.preventDefault(); load(f); }
  });

  async function getWorker() {
    if (worker) return worker;
    if (!window.Tesseract) throw new Error('The reading program did not load. Reload the page.');
    worker = await window.Tesseract.createWorker('eng', 1, {
      workerPath: abs('worker.min.js'), corePath: abs('core'), langPath: abs('lang'), gzip: true, cacheMethod: 'none',
      logger: (m) => {
        if (typeof m.progress !== 'number') return;
        $('prog').value = Math.round(m.progress * 100);
        msg(m.status.charAt(0).toUpperCase() + m.status.slice(1) + ' ' + Math.round(m.progress * 100) + '%');
      },
    });
    return worker;
  }

  $('go').addEventListener('click', async () => {
    if (busy || !canvas) return;
    busy = true; $('go').disabled = true; $('prog-wrap').hidden = false; $('prog').value = 0;
    msg('Starting the reading program...');
    try {
      const w = await getWorker();
      const { data } = await w.recognize(canvas);
      const text = (data.text || '').trim();
      $('out').value = text;
      $('copy').disabled = $('dl').disabled = !text;
      msg(text ? 'Done. Found ' + text.split(/\s+/).length + ' words (reading confidence ' + Math.round(data.confidence) + '%). Check the text and fix any mistakes.' : 'No text was found. Try a sharper, straighter picture with dark text on a light background.');
    } catch (e) {
      if (worker) { worker.terminate().catch(() => {}); worker = null; }
      msg('Reading failed: ' + (e && e.message ? e.message : e), true);
    }
    busy = false; $('go').disabled = false; $('prog-wrap').hidden = true;
  });

  $('out').addEventListener('input', () => { $('copy').disabled = $('dl').disabled = !$('out').value; });
  $('copy').addEventListener('click', () => copy($('out').value, $('copy')));
  $('dl').addEventListener('click', () => download(new Blob([$('out').value], { type: 'text/plain;charset=utf-8' }), name + '.txt'));
  window.addEventListener('pagehide', () => { if (worker) worker.terminate(); });
})();

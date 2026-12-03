/* Audio tools: trim (waveform, WAV), audio from video (WAV), voice recorder.
   Uses only the browser's own decoder (decodeAudioData) and recorder (MediaRecorder). No conversion program. */
(function () {
  'use strict';
  const { download } = window.ET;
  const $ = (id) => document.getElementById(id);
  const MAX_FILE = 100 * 1024 * 1024;
  const MIN_SEL = 0.1; // shortest clip, seconds
  const names = { 'p-trim': 'trim', 'p-extract': 'extract', 'p-record': 'record' };
  const tabs = window.ET.tabs($('tablist'), { onChange: (id) => { history.replaceState(null, '', '#' + names[id]); if (id === 'p-trim') drawWave(); } });
  for (const [id, n] of Object.entries(names)) if (n === location.hash.slice(1)) tabs.show(id);

  const note = (id, t, bad) => { $(id).textContent = t; $(id).className = 'mt-3 rounded-lg border p-3 text-sm ' + (bad ? 'border-red-700 bg-red-50 text-red-900' : 'border-stone-300 bg-stone-50 text-stone-800'); };
  const stem = (f) => (f.name || 'audio').replace(/\.[^.]*$/, '').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'audio';
  const mb = (b) => (b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1024 / 1024).toFixed(1) + ' MB');
  const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

  // Some browsers never answer decodeAudioData for a file they cannot read, so waiting stops after 20 seconds.
  const DECODE_MS = 20000;
  const SLOW_MSG = 'This browser could not read this file in time. Try a smaller WAV or MP3 file, or use Chrome or Edge.';
  async function decode(file) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('This browser cannot read audio files.');
    const data = await file.arrayBuffer();
    const c = new AC();
    let timer;
    const work = c.decodeAudioData(data);
    work.catch(() => {}); // an answer that comes after the time limit is ignored
    try {
      return await Promise.race([work, new Promise((_, no) => { timer = setTimeout(() => no(Object.assign(new Error('slow'), { slow: true })), DECODE_MS); })]);
    } finally { clearTimeout(timer); c.close().catch(() => {}); }
  }

  // The real container of a file, from its first bytes (the name can be wrong). Used to say what the browser failed to read.
  async function containerName(file) {
    const h = new Uint8Array(await file.slice(0, 64).arrayBuffer());
    const t = (a, n) => String.fromCharCode(...h.slice(a, a + n));
    if (t(4, 4) === 'ftyp') return t(8, 4) === 'qt  ' ? 'MOV' : /^M4[AB] /.test(t(8, 4)) ? 'M4A' : 'MP4';
    if (h[0] === 0x1a && h[1] === 0x45 && h[2] === 0xdf && h[3] === 0xa3) return t(0, 64).includes('webm') ? 'WebM' : 'MKV';
    if (t(0, 4) === 'OggS') return 'Ogg';
    if (t(0, 4) === 'RIFF' && t(8, 4) === 'WAVE') return 'WAV';
    if (t(0, 4) === 'RIFF' && t(8, 4) === 'AVI ') return 'AVI';
    if (t(0, 3) === 'ID3' || (h[0] === 0xff && (h[1] & 0xe0) === 0xe0)) return 'MP3';
    if (t(0, 4) === 'fLaC') return 'FLAC';
    const ext = /\.([a-z0-9]{2,4})$/i.exec(file.name || '');
    return ext ? ext[1].toUpperCase() : 'video';
  }

  // 16-bit WAV of buf from second s to second e.
  function toWav(buf, s, e) {
    const sr = buf.sampleRate, ch = buf.numberOfChannels;
    const a = Math.max(0, Math.round(s * sr)), b = Math.min(buf.length, Math.round(e * sr)), n = Math.max(0, b - a);
    const dv = new DataView(new ArrayBuffer(44 + n * ch * 2));
    const str = (o, t) => { for (let i = 0; i < t.length; i++) dv.setUint8(o + i, t.charCodeAt(i)); };
    str(0, 'RIFF'); dv.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true); dv.setUint32(24, sr, true);
    dv.setUint32(28, sr * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true); str(36, 'data'); dv.setUint32(40, n * ch * 2, true);
    const chans = []; for (let c = 0; c < ch; c++) chans.push(buf.getChannelData(c));
    let o = 44;
    for (let i = a; i < b; i++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, chans[c][i])); dv.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; }
    return new Blob([dv], { type: 'audio/wav' });
  }

  // ---------- A. Trim ----------
  let tb = null, tbName = 'audio', selA = 0, selB = 0, peaks = null, peaksW = 0, playing = null, playCtx = null;
  const wave = $('tr-wave');

  function computePeaks(W) {
    const d = tb.getChannelData(0), per = d.length / W;
    peaks = new Float32Array(W * 2); peaksW = W;
    for (let x = 0; x < W; x++) {
      let lo = 0, hi = 0;
      const i0 = Math.floor(x * per), i1 = Math.min(d.length, Math.max(i0 + 1, Math.floor((x + 1) * per)));
      for (let i = i0; i < i1; i++) { const v = d[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      peaks[x * 2] = lo; peaks[x * 2 + 1] = hi;
    }
  }
  function drawWave() {
    if (!tb || $('tr-stage').hidden || $('p-trim').hidden) return;
    const dpr = window.devicePixelRatio || 1, W = Math.max(50, Math.round(wave.clientWidth * dpr)), H = Math.round(wave.clientHeight * dpr);
    if (wave.width !== W || wave.height !== H) { wave.width = W; wave.height = H; }
    if (peaksW !== W) computePeaks(W);
    const g = wave.getContext('2d');
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#0f766e';
    for (let x = 0; x < W; x++) {
      const y1 = H / 2 - peaks[x * 2 + 1] * H / 2, y2 = H / 2 - peaks[x * 2] * H / 2;
      g.fillRect(x, y1, 1, Math.max(1, y2 - y1));
    }
    const xa = selA / tb.duration * W, xb = selB / tb.duration * W;
    g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(0, 0, xa, H); g.fillRect(xb, 0, W - xb, H);
    g.fillStyle = '#7c2d12';
    for (const x of [xa, xb]) {
      g.fillRect(x - 1.5 * dpr, 0, 3 * dpr, H);
      g.beginPath(); g.arc(x, H / 2, 14 * dpr, 0, 6.2832); g.fill();
      g.fillStyle = '#fff'; g.fillRect(x - 5 * dpr, H / 2 - 1 * dpr, 10 * dpr, 2 * dpr); g.fillStyle = '#7c2d12';
    }
  }
  // What is wrong with the typed start and end, in plain words. '' means the range can be saved.
  function rangeProblem(a, b) {
    if (!isFinite(a) || !isFinite(b)) return 'Type a start time and an end time in seconds.';
    if (a > b) return 'The start is after the end. Make the end later than the start.';
    if (a < 0 || b > tb.duration + 0.005) return 'This range is outside the file. The file is ' + tb.duration.toFixed(2) + ' seconds long.'; // 0.005: the boxes show 2 decimals
    if (b - a < MIN_SEL - 1e-6) return 'This clip would be shorter than 0.1 seconds. Pick a longer part.';
    return '';
  }
  const trimProblem = () => window.ET.numError($('tr-start').value) || window.ET.numError($('tr-end').value) || rangeProblem(window.ET.num($('tr-start').value), window.ET.num($('tr-end').value));
  function showTrim(problem) {
    $('tr-info').textContent = problem || 'Selected ' + (selB - selA).toFixed(2) + ' s of ' + tb.duration.toFixed(2) + ' s (from ' + clock(selA) + ' to ' + clock(selB) + ').';
    $('tr-info').classList.toggle('text-red-800', !!problem);
    $('tr-dl').disabled = !!problem;
  }
  function sync(fromInputs) {
    selA = Math.max(0, Math.min(selA, tb.duration)); selB = Math.max(selA + MIN_SEL, Math.min(selB, tb.duration)); selA = Math.min(selA, selB - MIN_SEL);
    if (!fromInputs) { $('tr-start').value = selA.toFixed(2); $('tr-end').value = selB.toFixed(2); }
    showTrim(rangeProblem(selA, selB));
    drawWave();
  }
  function stopPlay() { if (playing) { try { playing.stop(); } catch (e) { /* already stopped */ } playing = null; } if (playCtx) { playCtx.close().catch(() => {}); playCtx = null; } $('tr-play').textContent = 'Play selection'; }

  $('tr-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    stopPlay(); tb = null; peaks = null; peaksW = 0; $('tr-stage').hidden = true;
    if (!f) return note('tr-msg', 'Choose an audio file to start.');
    if (f.size > MAX_FILE) return note('tr-msg', 'This file is ' + mb(f.size) + '. The limit is 100 MB.', true);
    note('tr-msg', 'Reading the sound...');
    try { tb = await decode(f); } catch (err) { return note('tr-msg', err.slow ? SLOW_MSG : 'This browser could not read the sound in this file. Try an MP3, WAV, M4A or OGG file.', true); }
    tbName = stem(f); selA = 0; selB = tb.duration;
    note('tr-msg', 'Opened: ' + tb.duration.toFixed(2) + ' seconds, ' + (tb.numberOfChannels === 1 ? 'mono' : tb.numberOfChannels + ' channels') + '. The browser changes the sound to ' + tb.sampleRate + ' Hz when it opens a file, so the WAV you save is ' + tb.sampleRate + ' Hz, whatever the original was.');
    $('tr-stage').hidden = false; sync();
  });
  for (const id of ['tr-start', 'tr-end']) {
    $(id).addEventListener('input', () => {
      if (!tb) return;
      const problem = trimProblem();
      if (problem) return showTrim(problem); // keep what was typed and say what is wrong; the last good range stays on the wave
      selA = window.ET.num($('tr-start').value); selB = window.ET.num($('tr-end').value); sync(true);
    });
  }
  for (const id of ['tr-start', 'tr-end']) $(id).addEventListener('change', () => { if (tb && !trimProblem()) sync(); });

  let drag = null;
  const timeAt = (ev) => { const r = wave.getBoundingClientRect(); return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * tb.duration; };
  wave.addEventListener('pointerdown', (ev) => {
    if (!tb) return;
    const t = timeAt(ev);
    drag = Math.abs(t - selA) <= Math.abs(t - selB) ? 'a' : 'b';
    wave.setPointerCapture(ev.pointerId);
    ev.preventDefault();
    move(ev);
  });
  function move(ev) {
    if (!drag || !tb) return;
    const t = timeAt(ev);
    if (drag === 'a') selA = Math.min(t, selB - MIN_SEL); else selB = Math.max(t, selA + MIN_SEL);
    sync();
  }
  wave.addEventListener('pointermove', move);
  const endDrag = () => { drag = null; };
  wave.addEventListener('pointerup', endDrag); wave.addEventListener('pointercancel', endDrag);
  window.addEventListener('resize', drawWave);

  $('tr-play').addEventListener('click', () => {
    if (!tb) return;
    if (playing) return stopPlay();
    const AC = window.AudioContext || window.webkitAudioContext;
    playCtx = new AC();
    playing = playCtx.createBufferSource(); playing.buffer = tb; playing.connect(playCtx.destination);
    playing.onended = () => { if (playing) stopPlay(); };
    playing.start(0, selA, selB - selA);
    $('tr-play').textContent = 'Stop playing';
  });
  $('tr-dl').addEventListener('click', () => { if (tb && !$('tr-dl').disabled) download(toWav(tb, selA, selB), tbName + '-trimmed.wav'); });

  // ---------- B. Audio from video ----------
  let eb = null, ebName = 'video';
  $('ex-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    eb = null; $('ex-dl').disabled = true; $('ex-info').hidden = true;
    if (!f) return note('ex-msg', 'Choose a video to start.');
    if (f.size > MAX_FILE) return note('ex-msg', 'This file is ' + mb(f.size) + '. The limit is 100 MB.', true);
    note('ex-msg', 'Reading the sound...');
    try { eb = await decode(f); } catch (err) {
      if (err.slow) return note('ex-msg', SLOW_MSG, true);
      const kind = await containerName(f);
      return note('ex-msg', 'This browser could not read this ' + kind + ' file. Try a ' + (kind === 'WebM' ? 'MP4' : 'WebM') + ' file, or open this page in Chrome or Edge. A video with no sound cannot be used.', true);
    }
    ebName = stem(f);
    note('ex-msg', 'Sound found.');
    $('ex-info').hidden = false;
    $('ex-info').textContent = eb.duration.toFixed(2) + ' seconds, ' + (eb.numberOfChannels === 1 ? 'mono' : eb.numberOfChannels + ' channels') + ', ' + eb.sampleRate + ' Hz (the browser changes the rate when it opens a file, and the WAV uses this rate). The WAV file will be about ' + mb(eb.length * eb.numberOfChannels * 2) + '.';
    $('ex-dl').disabled = false;
  });
  $('ex-dl').addEventListener('click', () => { if (eb) download(toWav(eb, 0, eb.duration), ebName + '-audio.wav'); });

  // ---------- C. Recorder ----------
  let rec = null, stream = null, chunks = [], t0 = 0, tick = 0, recBlob = null, recUrl = '', recWav = null;
  const MAX_REC = 30 * 60; // seconds
  const extOf = (m) => (/mp4/.test(m) ? 'm4a' : /ogg/.test(m) ? 'ogg' : 'webm');
  function release() { clearInterval(tick); if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; }

  $('rc-start').addEventListener('click', async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) return note('rc-msg', 'This browser cannot record sound. Try a recent Chrome, Firefox, Edge or Safari.', true);
    $('rc-start').disabled = true;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (err) {
      $('rc-start').disabled = false;
      const n = err && err.name;
      return note('rc-msg', n === 'NotAllowedError' || n === 'SecurityError' ? 'The microphone is blocked. Allow the microphone for this site in your browser settings, then press Start recording again.'
        : n === 'NotFoundError' ? 'No microphone was found on this device.'
        : n === 'NotReadableError' ? 'The microphone is being used by another app. Close it and try again.'
        : 'The microphone could not be opened.', true);
    }
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
    try { rec = type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream); } catch (err) { release(); $('rc-start').disabled = false; return note('rc-msg', 'This browser could not start the recorder.', true); }
    chunks = [];
    rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) chunks.push(ev.data); };
    rec.onstop = () => {
      release();
      const mime = rec.mimeType || type || 'audio/webm';
      recBlob = new Blob(chunks, { type: mime });
      if (recUrl) URL.revokeObjectURL(recUrl);
      recUrl = URL.createObjectURL(recBlob);
      $('rc-audio').src = recUrl; $('rc-out').hidden = false;
      // A WAV made from the recording has its length in the header; the browser's own WebM or MP4 may not. shortcut: skipped above 100 MB, the WebM/MP4 download stays.
      recWav = null; $('rc-wav').hidden = true;
      const mine = recBlob;
      if (mine.size <= MAX_FILE) decode(mine).then((b) => { if (recBlob === mine) { recWav = toWav(b, 0, b.duration); $('rc-wav').hidden = false; } }).catch(() => {});
      $('rc-start').disabled = false; $('rc-stop').disabled = true;
      note('rc-msg', 'Saved in memory: ' + clock((Date.now() - t0) / 1000) + ', ' + mb(recBlob.size) + ', ' + mime.split(';')[0] + ' (not MP3). Press Download recording to keep it.');
    };
    rec.start(1000);
    t0 = Date.now(); $('rc-time').textContent = '0:00'; $('rc-stop').disabled = false;
    note('rc-msg', 'Recording... press Stop when you are done.');
    tick = setInterval(() => { const s = (Date.now() - t0) / 1000; $('rc-time').textContent = clock(s); if (s >= MAX_REC && rec.state === 'recording') rec.stop(); }, 250);
  });
  $('rc-stop').addEventListener('click', () => { if (rec && rec.state === 'recording') rec.stop(); });
  $('rc-dl').addEventListener('click', () => { if (recBlob) download(recBlob, 'recording.' + extOf(recBlob.type)); });
  $('rc-wav').addEventListener('click', () => { if (recWav) download(recWav, 'recording.wav'); });
  window.addEventListener('pagehide', release);
})();

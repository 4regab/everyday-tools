/* Text to diagram. Draws with Mermaid (stored in vendor/mermaid, pinned to one version).
   The picture is made from the SVG text with DOMParser, never as raw page HTML. */
(function () {
  'use strict';
  const { download } = window.ET;
  const $ = (id) => document.getElementById(id);
  const MAX = 5000;

  const STARTERS = {
    flow: 'flowchart TD\n  A[Start] --> B{Is it raining?}\n  B -->|Yes| C[Take an umbrella]\n  B -->|No| D[Wear sunglasses]\n  C --> E[Go outside]\n  D --> E',
    dfd: 'flowchart TB\n  S[Student]\n  P1(1 Check login)\n  P2(2 Submit work)\n  P3(3 Mark work)\n  U[Users]\n  W[Submissions]\n  S -->|username and password| P1\n  P1 <-->|look up account| U\n  P1 -->|access granted| P2\n  S -->|assignment file| P2\n  P2 -->|store file| W\n  W -->|file| P3\n  P3 -->|grade| S',
    seq: 'sequenceDiagram\n  actor User\n  participant App\n  participant Server\n  User->>App: Press Log in\n  App->>Server: Send name and password\n  Server-->>App: Login OK\n  App-->>User: Show home page',
    er: 'erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  ORDER ||--|{ ORDER_ITEM : contains\n  PRODUCT ||--o{ ORDER_ITEM : "is in"\n  CUSTOMER {\n    int id PK\n    string name\n    string email\n  }\n  ORDER {\n    int id PK\n    int customer_id FK\n    date ordered_on\n  }\n  PRODUCT {\n    int id PK\n    string title\n    decimal price\n  }\n  ORDER_ITEM {\n    int order_id FK\n    int product_id FK\n    int quantity\n  }',
  };

  const src = $('src'), msg = $('msg'), stage = $('stage');
  let svgText = '';            // the finished drawing, as SVG text
  let ticket = 0, timer = 0, n = 0;

  function say(text, bad) {
    msg.textContent = text;
    msg.className = 'rounded-lg border p-3 text-sm whitespace-pre-wrap ' + (bad ? 'border-red-700 bg-red-50 text-red-900' : 'border-stone-300 bg-stone-50 text-stone-800');
  }
  function clearOut() {
    svgText = '';
    stage.replaceChildren(); stage.hidden = true; $('stage-hint').hidden = true;
    $('dl-svg').disabled = true; $('dl-png').disabled = true;
  }

  // Mermaid is about 1 MB, so it is loaded when the first drawing is needed, not with the page. The text box and the examples work before it arrives.
  // The file comes from vendor/ and is saved by the offline copy the first time it is loaded.
  let mermaidLoad = null;
  function loadMermaid() {
    if (!mermaidLoad) mermaidLoad = new Promise((ok, no) => {
      const s = window.ET.el('script', { src: window.ET.root + 'vendor/mermaid/mermaid.min.js' });
      s.onload = () => {
        // securityLevel strict and htmlLabels false: no scripts or HTML can come out of the text.
        window.mermaid.initialize({
          startOnLoad: false, securityLevel: 'strict', htmlLabels: false, theme: 'default', maxTextSize: MAX,
          suppressErrorRendering: true, fontFamily: 'Arial, Helvetica, sans-serif',
          flowchart: { htmlLabels: false }, class: { htmlLabels: false }, state: { htmlLabels: false },
        });
        ok();
      };
      s.onerror = () => { mermaidLoad = null; no(new Error('The drawing library did not load. Reload the page and try again.')); };
      document.head.append(s);
    });
    return mermaidLoad;
  }

  // Give the SVG a fixed width and height (from its viewBox) so it opens at the right size elsewhere.
  function finish(raw) {
    const doc = new DOMParser().parseFromString(raw, 'image/svg+xml');
    const svg = doc.documentElement;
    if (svg.nodeName !== 'svg' || doc.querySelector('parsererror')) throw new Error('The drawing could not be read back.');
    const vb = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number);
    const w = Math.ceil(vb[2]), h = Math.ceil(vb[3]);
    if (!(w > 0 && h > 0)) throw new Error('The drawing has no size.');
    svg.setAttribute('width', w); svg.setAttribute('height', h);
    svg.style.removeProperty('max-width');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Your diagram');
    return { svg, w, h };
  }

  async function draw() {
    const mine = ++ticket;
    const text = src.value;
    $('count').textContent = text.length;
    if (!text.trim()) { clearOut(); return say('Type some text or pick an example.'); }
    if (text.length > MAX) { clearOut(); return say('The text is too long (' + text.length + ' characters). The limit is ' + MAX + '.', true); }
    try {
      if (!window.mermaid) { clearOut(); say('Loading the diagram tool...'); }
      await loadMermaid();
      if (mine !== ticket) return;
      await window.mermaid.parse(text);
      const id = 'dg' + (++n);
      const { svg: raw } = await window.mermaid.render(id, text);
      if (mine !== ticket) return;
      const { svg, w, h } = finish(raw);
      stage.replaceChildren(document.importNode(svg, true)); stage.hidden = false; $('stage-hint').hidden = false;
      stage.firstChild.style.maxWidth = 'none';
      svgText = new XMLSerializer().serializeToString(svg);
      $('dl-svg').disabled = false; $('dl-png').disabled = false;
      say('Drawn: ' + w + ' x ' + h + ' pixels.');
    } catch (err) {
      if (mine !== ticket) return;
      clearOut();
      const d = document.getElementById('d' + 'dg' + n); if (d) d.remove(); // leftover from a failed drawing
      say(window.mermaid ? 'Mermaid could not read this text.\n' + String((err && (err.message || err.str)) || err).slice(0, 600) : String(err.message || err), true);
    }
  }

  const later = () => { clearTimeout(timer); timer = setTimeout(draw, 300); };
  src.addEventListener('input', later);
  $('starter').addEventListener('change', () => { src.value = STARTERS[$('starter').value]; draw(); });

  $('dl-svg').addEventListener('click', () => {
    if (svgText) download(new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + svgText], { type: 'image/svg+xml' }), 'diagram.svg');
  });

  // PNG: the SVG is drawn on a canvas. Browsers may block that, so test it first and hide the button if it fails.
  function toPng(svgString, w, h, scale) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(new Blob([svgString], { type: 'image/svg+xml' }));
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = w * scale; c.height = h * scale;
          const g = c.getContext('2d');
          g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
          g.drawImage(img, 0, 0, c.width, c.height);
          c.toBlob((b) => (b ? res(b) : rej(new Error('The browser gave no image'))), 'image/png');
        } catch (e) { rej(e); } finally { URL.revokeObjectURL(url); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('The browser could not draw the SVG')); };
      img.src = url;
    });
  }
  $('dl-png').addEventListener('click', async () => {
    try {
      const { w, h } = finish(svgText);
      const scale = Math.max(1, Math.min(3, Math.floor(4000 / Math.max(w, h))));
      download(await toPng(svgText, w, h, scale), 'diagram.png');
    } catch (e) { say('PNG export failed in this browser (' + (e.message || e) + '). Use the SVG download.', true); }
  });
  const probe = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><text x="2" y="14" font-size="12">Hi</text></svg>';
  toPng(probe, 40, 20, 1).then(
    () => { $('dl-png').hidden = false; },
    (e) => { const p = $('png-note'); p.hidden = false; p.textContent = 'PNG download is hidden because this browser blocks saving a drawing as a picture (' + (e.message || e) + '). Use the SVG download.'; }
  );

  src.value = STARTERS.flow;
  // The first drawing starts after the page has loaded, so loading Mermaid never holds up the page itself.
  if (document.readyState === 'complete') draw(); else window.addEventListener('load', draw);
})();

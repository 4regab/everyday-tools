/* Small inline icons (24x24, drawn with lines). ET.icon(name) returns an <svg> built with DOM calls, never from HTML text. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const P = {
    'cooking-converter': 'M4 11h16v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z M2 11h20 M8 8V5 M12 8V3 M16 8V5',
    'qr-code-maker': 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h2v2h-2z M18 14h2v6h-4v-2 M14 18h2',
    'date-calculators': 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4',
    'designer-helpers': 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18z M12 3v18 M12 8h4 M12 12h4 M12 16h4',
    'cheat-sheets': 'M4 5h16v14H4z M8 10l3 2-3 2 M13 15h4',
    'photo-size-fixer': 'M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M15 9h.01',
    'printables': 'M4 4h16v16H4z M4 9h16 M4 14h16 M9 4v16 M14 4v16',
    'gpa-calculator': 'M2 9l10-5 10 5-10 5z M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5',
    'freelancer-kit': 'M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6',
    'cv-builder': 'M6 3h9l4 4v14H6z M15 3v4h4 M9 12h6 M9 16h6',
    'study-kit': 'M3 8l9-4 9 4-9 4z M3 12l9 4 9-4 M3 16l9 4 9-4',
    'bill-splitter': 'M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 7l12-3v3 M16 14h2',
    'text-to-diagram': 'M9 3h6v5H9z M3 16h6v5H3z M15 16h6v5h-6z M12 8v4 M6 16v-4h12v4',
    'photo-to-text': 'M4 8V5a1 1 0 0 1 1-1h3 M16 4h3a1 1 0 0 1 1 1v3 M20 16v3a1 1 0 0 1-1 1h-3 M8 20H5a1 1 0 0 1-1-1v-3 M8 9h8 M8 12h8 M8 15h5',
    'screenshot-beautifier': 'M3 5h18v14H3z M7 9h10v6H7z',
    'audio-tools': 'M4 10v4 M8 6v12 M12 3v18 M16 8v8 M20 10v4',
    'privacy-checker': 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M9 12l2 2 4-4',
    sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4',
    moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
    system: 'M3 5h18v11H3z M8 20h8 M12 16v4',
    search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14z M21 21l-4.5-4.5',
    grid: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
    flag: 'M5 21V4 M5 4h12l-2 4 2 4H5',
    bulb: 'M9 18h6 M10 21h4 M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z',
    briefcase: 'M3 8h18v12H3z M9 8V5h6v3 M3 13h18',
    logo: 'M5 12.5l4.5 4.5L19 7',
    arrow: 'M5 12h14 M13 6l6 6-6 6',
  };
  window.ET = window.ET || {};
  window.ET.icon = function (name, cls) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('width', '20'); s.setAttribute('height', '20');
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.75'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
    if (cls) s.setAttribute('class', cls);
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', P[name] || P.grid);
    s.append(p);
    return s;
  };
})();

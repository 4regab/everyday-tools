/* One shared number reader for every tool: window.ET.num(text) and window.ET.numError(text).
   Rules (tested in tools/num.test.mjs):
   - A "." and a "," both present: the last one is the decimal mark ("1,234.56" and "1.234,56" are 1234.56).
   - Only commas: groups of exactly 3 digits after 1 to 3 leading digits are thousands marks ("1,000", "12,345,678").
     One comma with 1 or 2 digits after it is a decimal mark ("2,5"). A leading 0 is never followed by a thousands mark ("0,125" is 0.125).
   - Only dots: one dot is always a decimal point ("1.000" is 1). Several dots in groups of three are thousands marks ("1.000.000").
   - Indian grouping works too: "1,00,000" is 100000 and "12,34,567" is 1234567 (groups of 2, then the last group of 3). "1,23,456" is 123456.
   - Spaces and apostrophes between digits are thousands marks ("1 000 000", "1'000"). A "." or "," after them is the decimal mark.
   - Letters or anything else cannot be read. Empty text has no value and no error message.
   parseNumber returns { value, empty, error, ambiguous }. value is NaN when the text cannot be read.
   ambiguous is true for 1 to 3 digits, one dot and exactly 3 digits ("1.000"): it is read as 1 but may mean one thousand. numHint(text) gives the plain hint to show.
   Any field with a data-qty attribute shows that hint under itself while the text is ambiguous. */
(function (root) {
  'use strict';
  // 1 to 3 digits, then groups of exactly 3 digits split by sep (a regex source). A leading 0 never takes a thousands mark.
  const grouped = (s, sep) => new RegExp('^[1-9]\\d{0,2}(?:' + sep + '\\d{3})+$').test(s);

  // Indian grouping: 1 or 2 leading digits, groups of 2, then a last group of 3 ("1,00,000", "12,34,567").
  const indian = (s) => /^[1-9]\d?(?:,\d{2})+,\d{3}$/.test(s);

  function parseNumber(text) {
    const none = (error) => ({ value: NaN, empty: false, error, ambiguous: false });
    let s = String(text == null ? '' : text).trim().replace(/[\u00a0\u202f\u2009]/g, ' ');
    if (s === '') return { value: NaN, empty: true, error: '', ambiguous: false };
    if (/[A-Za-z\u00c0-\u024f]/.test(s)) return none('Use digits only, like 1250.50. Letters are not allowed.');
    const unreadable = none('This number cannot be read. Use digits with one decimal mark, like 1250.50 or 1,250.50.');
    let sign = 1;
    s = s.replace(/^\u2212/, '-');
    if (/^[+-]/.test(s)) { if (s[0] === '-') sign = -1; s = s.slice(1); }
    if (!/^[\d.,' \u2019]+$/.test(s) || !/\d/.test(s)) return unreadable;
    const ambiguous = sign === 1 && /^[1-9]\d{0,2}\.\d{3}$/.test(s);

    if (/[ '\u2019]/.test(s)) {
      const m = /^(\d{1,3}(?:[ '\u2019]\d{3})+)(?:[.,](\d+))?$/.exec(s);
      if (!m || m[1][0] === '0') return unreadable;
      s = m[1].replace(/[ '\u2019]/g, '') + (m[2] != null ? '.' + m[2] : '');
    } else {
      const dots = (s.match(/\./g) || []).length, commas = (s.match(/,/g) || []).length;
      if (dots && commas) {
        const dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',', th = dec === '.' ? ',' : '\\.';
        const parts = s.split(dec);
        if (parts.length !== 2 || !/^\d+$/.test(parts[1]) || !(grouped(parts[0], th) || (dec === '.' && indian(parts[0])))) return unreadable;
        s = parts[0].split(dec === '.' ? ',' : '.').join('') + '.' + parts[1];
      } else if (commas) {
        if (/^\d*,\d{1,2}$/.test(s) || /^0,\d+$/.test(s)) s = s.replace(',', '.');
        else if (grouped(s, ',') || indian(s)) s = s.replace(/,/g, '');
        else return unreadable;
      } else if (dots > 1) {
        if (grouped(s, '\\.')) s = s.replace(/\./g, '');
        else return unreadable;
      }
    }
    const value = sign * Number(s) + 0; // + 0 turns -0 into 0
    return isFinite(value) ? { value, empty: false, error: '', ambiguous } : none('This number is too big.');
  }

  // The plain hint for an ambiguous number, or '' when there is nothing to say.
  const WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  function numHint(text) {
    const r = parseNumber(text);
    if (!r.ambiguous) return '';
    const digits = String(text).trim().replace(/^\+/, '').replace('.', '');
    const said = /^[1-9]000$/.test(digits) ? WORDS[digits[0]] + ' thousand' : Number(digits).toLocaleString('en-US');
    return 'Read as ' + r.value + '. Use ' + digits + ' for ' + said + '.';
  }

  // Why a box that takes at most `max` refuses a big number: '' when the number is not too big.
  // Text like 1e9 is a big number written with a letter, so it gets the limit and a note about the letter.
  function bigError(text, max) {
    const r = parseNumber(text);
    if (!(r.value > max) && !/^\s*[\d.,]+e\+?\d+\s*$/i.test(String(text))) return '';
    return 'Enter a number up to ' + max.toLocaleString('en-US') + '.' + (r.error ? ' Use digits only, without letters like e.' : '');
  }

  const api = { parseNumber, numHint, bigError, num: (t) => parseNumber(t).value, numError: (t) => parseNumber(t).error };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && root.ET) Object.assign(root.ET, api);

  // Show the hint under any money or quantity field (data-qty) while its text is ambiguous. One listener covers fields made later too.
  if (root && root.document) root.document.addEventListener('input', (e) => {
    const f = e.target;
    if (!f || !f.hasAttribute || !f.hasAttribute('data-qty')) return;
    const text = numHint(f.value);
    let h = f.nextElementSibling;
    if (!h || !h.hasAttribute('data-qty-hint')) {
      if (!text) return;
      h = root.document.createElement('p');
      h.className = 'hint mt-1';
      h.setAttribute('data-qty-hint', '');
      h.setAttribute('role', 'status');
      h.id = 'hint-' + (f.id || Math.random().toString(36).slice(2));
      f.setAttribute('aria-describedby', h.id);
      f.insertAdjacentElement('afterend', h);
    }
    h.textContent = text;
    h.hidden = !text;
  });
})(typeof window !== 'undefined' ? window : null);

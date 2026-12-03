/* One shared number reader for every tool: window.ET.num(text) and window.ET.numError(text).
   Rules (tested in tools/num.test.mjs):
   - A "." and a "," both present: the last one is the decimal mark ("1,234.56" and "1.234,56" are 1234.56).
   - Only commas: groups of exactly 3 digits after 1 to 3 leading digits are thousands marks ("1,000", "12,345,678").
     One comma with 1 or 2 digits after it is a decimal mark ("2,5"). A leading 0 is never followed by a thousands mark ("0,125" is 0.125).
   - Only dots: one dot is always a decimal point ("1.000" is 1). Several dots in groups of three are thousands marks ("1.000.000").
   - Spaces and apostrophes between digits are thousands marks ("1 000 000", "1'000"). A "." or "," after them is the decimal mark.
   - Letters or anything else cannot be read. Empty text has no value and no error message.
   parseNumber returns { value, empty, error }. value is NaN when the text cannot be read. */
(function (root) {
  'use strict';
  // 1 to 3 digits, then groups of exactly 3 digits split by sep (a regex source). A leading 0 never takes a thousands mark.
  const grouped = (s, sep) => new RegExp('^[1-9]\\d{0,2}(?:' + sep + '\\d{3})+$').test(s);

  function parseNumber(text) {
    const none = (error) => ({ value: NaN, empty: false, error });
    let s = String(text == null ? '' : text).trim().replace(/[\u00a0\u202f\u2009]/g, ' ');
    if (s === '') return { value: NaN, empty: true, error: '' };
    if (/[A-Za-z\u00c0-\u024f]/.test(s)) return none('Use digits only, like 1250.50. Letters are not allowed.');
    const unreadable = none('This number cannot be read. Use digits with one decimal mark, like 1250.50 or 1,250.50.');
    let sign = 1;
    s = s.replace(/^\u2212/, '-');
    if (/^[+-]/.test(s)) { if (s[0] === '-') sign = -1; s = s.slice(1); }
    if (!/^[\d.,' \u2019]+$/.test(s) || !/\d/.test(s)) return unreadable;

    if (/[ '\u2019]/.test(s)) {
      const m = /^(\d{1,3}(?:[ '\u2019]\d{3})+)(?:[.,](\d+))?$/.exec(s);
      if (!m || m[1][0] === '0') return unreadable;
      s = m[1].replace(/[ '\u2019]/g, '') + (m[2] != null ? '.' + m[2] : '');
    } else {
      const dots = (s.match(/\./g) || []).length, commas = (s.match(/,/g) || []).length;
      if (dots && commas) {
        const dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',', th = dec === '.' ? ',' : '\\.';
        const parts = s.split(dec);
        if (parts.length !== 2 || !/^\d+$/.test(parts[1]) || !grouped(parts[0], th)) return unreadable;
        s = parts[0].split(dec === '.' ? ',' : '.').join('') + '.' + parts[1];
      } else if (commas) {
        if (/^\d*,\d{1,2}$/.test(s) || /^0,\d+$/.test(s)) s = s.replace(',', '.');
        else if (grouped(s, ',')) s = s.replace(/,/g, '');
        else return unreadable;
      } else if (dots > 1) {
        if (grouped(s, '\\.')) s = s.replace(/\./g, '');
        else return unreadable;
      }
    }
    const value = sign * Number(s) + 0; // + 0 turns -0 into 0
    return isFinite(value) ? { value, empty: false, error: '' } : none('This number is too big.');
  }

  const api = { parseNumber, num: (t) => parseNumber(t).value, numError: (t) => parseNumber(t).error };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && root.ET) Object.assign(root.ET, api);
})(typeof window !== 'undefined' ? window : null);

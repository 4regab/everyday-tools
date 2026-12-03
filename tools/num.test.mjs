// Tests for assets/num.js. Run: node tools/num.test.mjs   (no npm needed; exits 1 on any failure)
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const { parseNumber, numHint, bigError } = createRequire(import.meta.url)(join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'num.js'));

// [text, expected value]. null means "cannot be read" (NaN with an error message), 'empty' means NaN with no message.
const cases = [
  ['1,000', 1000], ['50,000', 50000], ['5,000', 5000], ['12,345,678', 12345678], ['999,999', 999999],
  ['1,234.56', 1234.56], ['1.234,56', 1234.56], ['1,234,567.89', 1234567.89], ['1.234.567,89', 1234567.89],
  ['2,5', 2.5], ['12,75', 12.75], ['0,125', 0.125], ['0,5', 0.5], [',5', 0.5],
  ['1.000', 1], ['1.5', 1.5], ['.5', 0.5], ['5.', 5], ['0.125', 0.125], ['1.000.000', 1000000], ['12.345.678', 12345678],
  ['1 000 000', 1000000], ["1'000", 1000], ['1\u00a0000', 1000], ['1 000,5', 1000.5], ["1'234.5", 1234.5],
  ['42', 42], ['0', 0], ['007', 7], ['  15  ', 15],
  ['-5', -5], ['-1,000', -1000], ['-2,5', -2.5], ['+3', 3], ['\u22121.5', -1.5], ['-0', 0],
  // Indian grouping (fix round 2): groups of 2 after the first 3 digits from the right
  ['1,00,000', 100000], ['12,34,567', 1234567], ['1,00,000.50', 100000.5], ['1,23,456', 123456], ['10,00,00,000', 100000000], ['-1,00,000', -100000], ['12,34,567.89', 1234567.89],
  ['', 'empty'], ['   ', 'empty'],
  ['abc', null], ['12abc', null], ['1e3', null], ['$5', null], ['-', null], ['.', null], ['1,2345', null],
  ['1.5.5', null], ['1,234.5.6', null], ['1,23.4', null], ['1 0 0', null], ['1,,000', null], ['1,00,00', null], ['1,0,000', null], ['01,00,000', null], ['1,00,0000', null], ['1,00,000.5.5', null], ['9'.repeat(400), null],
];

let fails = 0;
for (const [text, want] of cases) {
  const r = parseNumber(text);
  let ok, shown;
  if (want === 'empty') { ok = Number.isNaN(r.value) && r.empty && r.error === ''; shown = 'empty'; }
  else if (want === null) { ok = Number.isNaN(r.value) && !r.empty && r.error.length > 0; shown = 'error'; }
  else { ok = Object.is(r.value, want) || (want === 0 && r.value === 0); shown = String(want); }
  if (!ok) fails++;
  console.log((ok ? 'PASS ' : 'FAIL ') + JSON.stringify(text.length > 20 ? text.slice(0, 8) + '...' : text) + ' -> ' + shown + (ok ? '' : ' (got ' + r.value + ', error "' + r.error + '")'));
}
// non-text input
for (const v of [null, undefined]) { const r = parseNumber(v); const ok = r.empty && Number.isNaN(r.value); if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + String(v) + ' -> empty'); }
const letters = parseNumber('12abc').error;
const okMsg = /letters/i.test(letters); if (!okMsg) fails++; console.log((okMsg ? 'PASS ' : 'FAIL ') + 'letters give a plain message: ' + letters);
// ambiguous flag and hint (fix round 2): one dot and exactly 3 digits after 1 to 3 digits
let extra = 0;
const flag = (text, want) => { extra++; const got = parseNumber(text).ambiguous === want; if (!got) fails++; console.log((got ? 'PASS ' : 'FAIL ') + JSON.stringify(text) + ' ambiguous -> ' + want); };
for (const t of ['1.000', '1.234', '12.000', '999.999', ' 1.000 ']) flag(t, true);
for (const t of ['1,000', '1.0', '1.00', '1.0000', '0.125', '1000.000', '1.000.000', '1.000,5', '1,000.500', '-1.000', '5', '', 'abc']) flag(t, false);
const hint = (text, want) => { extra++; const got = numHint(text) === want; if (!got) fails++; console.log((got ? 'PASS ' : 'FAIL ') + JSON.stringify(text) + ' hint -> ' + JSON.stringify(want) + (got ? '' : ' (got ' + JSON.stringify(numHint(text)) + ')')); };
hint('1.000', 'Read as 1. Use 1000 for one thousand.'); hint('1.234', 'Read as 1.234. Use 1234 for 1,234.'); hint('1,000', ''); hint('2.5', '');
// too-big message (fix round 2): the real limit, and a note when the big number is written with a letter (1e9)
const big = (text, max, want) => { extra++; const got = bigError(text, max) === want; if (!got) fails++; console.log((got ? 'PASS ' : 'FAIL ') + JSON.stringify(text) + ' limit ' + max + ' -> ' + JSON.stringify(want) + (got ? '' : ' (got ' + JSON.stringify(bigError(text, max)) + ')')); };
big('1000000000', 1000, 'Enter a number up to 1,000.'); big('1001', 1000, 'Enter a number up to 1,000.'); big('1000', 1000, ''); big('5', 1000, ''); big('', 1000, ''); big('abc', 1000, '');
big('1e9', 1000, 'Enter a number up to 1,000. Use digits only, without letters like e.'); big('1e9', 999999999.99, 'Enter a number up to 999,999,999.99. Use digits only, without letters like e.');
const total = cases.length + 3 + extra;
console.log(fails ? '\n' + fails + ' FAILED of ' + total : '\nAll ' + total + ' parser cases passed');
process.exit(fails ? 1 : 0);

// Tests for assets/num.js. Run: node tools/num.test.mjs   (no npm needed; exits 1 on any failure)
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const { parseNumber } = createRequire(import.meta.url)(join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'num.js'));

// [text, expected value]. null means "cannot be read" (NaN with an error message), 'empty' means NaN with no message.
const cases = [
  ['1,000', 1000], ['50,000', 50000], ['5,000', 5000], ['12,345,678', 12345678], ['999,999', 999999],
  ['1,234.56', 1234.56], ['1.234,56', 1234.56], ['1,234,567.89', 1234567.89], ['1.234.567,89', 1234567.89],
  ['2,5', 2.5], ['12,75', 12.75], ['0,125', 0.125], ['0,5', 0.5], [',5', 0.5],
  ['1.000', 1], ['1.5', 1.5], ['.5', 0.5], ['5.', 5], ['0.125', 0.125], ['1.000.000', 1000000], ['12.345.678', 12345678],
  ['1 000 000', 1000000], ["1'000", 1000], ['1\u00a0000', 1000], ['1 000,5', 1000.5], ["1'234.5", 1234.5],
  ['42', 42], ['0', 0], ['007', 7], ['  15  ', 15],
  ['-5', -5], ['-1,000', -1000], ['-2,5', -2.5], ['+3', 3], ['\u22121.5', -1.5], ['-0', 0],
  ['', 'empty'], ['   ', 'empty'],
  ['abc', null], ['12abc', null], ['1e3', null], ['$5', null], ['-', null], ['.', null], ['1,2345', null], ['1,23,456', null],
  ['1.5.5', null], ['1,234.5.6', null], ['1,23.4', null], ['1 0 0', null], ['1,,000', null], ['9'.repeat(400), null],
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
console.log(fails ? '\n' + fails + ' FAILED of ' + (cases.length + 3) : '\nAll ' + (cases.length + 3) + ' parser cases passed');
process.exit(fails ? 1 : 0);

import assert from 'node:assert/strict';
import { parseLabel } from './update-status.mjs';
const js = 'x();d.id="ccgver7";d.textContent=(location.hostname==="a"?"QA":"DEV")+" build 12/5a \\u00b7 6:00 PM";d.title="z"';
assert.deepEqual(parseLabel(js), { build: '12/5a', label_time: '6:00 PM', label_raw: '12/5a \u00b7 6:00 PM' });
assert.equal(parseLabel(js.replace('\\u00b7', '\u00b7')).label_time, '6:00 PM');
assert.equal(parseLabel('var s=" build 1/1a \\u00b7 1:00 AM"'), null, 'needs ccgver7 context');
assert.equal(parseLabel('d.id="ccgver7";d.textContent="hello"'), null);
console.log('parser ok');

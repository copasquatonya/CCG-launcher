// Disposable DOM/storage checks. Never opens a game or real browser storage.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderSandbox } from './lib-render-sandbox.mjs';

const pub = fileURLToPath(new URL('../public', import.meta.url));
const manifest = fs.readFileSync(pub + '/data/experiments.json', 'utf8');
const key = 'ccg_launcher_lan_v1';
const first = ['10', '0', '0', '5'].join('.');
const next = ['172', '16', '5', '4'].join('.');
const preferences = JSON.stringify({ starred: { ragdoll: true }, archived: {}, played: {}, showArchived: false });
const storage = { [key]: JSON.stringify({ host: first }), ccg_launcher_sandbox_v1: preferences };
let checks = 0;
function equal(actual, expected, message) { assert.equal(actual, expected, message); checks++; }

const existing = await renderSandbox(pub, manifest, { storage, hash: '#lan=' + next });
equal(JSON.parse(existing.store[key]).host, first, 'different setup link must preserve existing host until explicit Update');
equal(existing.store.ccg_launcher_sandbox_v1, preferences, 'setup must preserve launcher preferences');
equal(existing.location.hash, '', 'setup fragment must be removed');
assert.match(JSON.stringify(existing.panelJson()), /Already saved:.*Reset first/); checks++;
const row = existing.panel.children.find(x => x.className === 'lanset-row');
row.children[0].value = next;
existing.fire(row.children[1], 'click');
equal(JSON.parse(existing.store[key]).host, next, 'explicit Update can deliberately replace the saved host');

const same = await renderSandbox(pub, manifest, { storage, hash: '#lan=' + first });
equal(JSON.parse(same.store[key]).host, first, 'same-host setup is idempotent');
const fresh = await renderSandbox(pub, manifest, { hash: '#lan=' + next });
equal(JSON.parse(fresh.store[key]).host, next, 'first-device setup can store its host');
const reopened = await renderSandbox(pub, manifest, { storage: fresh.store });
equal(JSON.parse(reopened.store[key]).host, next, 'saved host is reusable across fixture reopen');
const invalid = await renderSandbox(pub, manifest, { storage, hash: '#lan=203.0.113.7' });
equal(JSON.parse(invalid.store[key]).host, first, 'invalid setup preserves current host');
const resetRow = same.panel.children.find(x => x.className === 'lanset-row');
same.fire(resetRow.children[2], 'click');
equal(same.store[key], undefined, 'explicit Reset removes saved host');
const rebound = await renderSandbox(pub, manifest, { storage: same.store, hash: '#lan=' + next });
equal(JSON.parse(rebound.store[key]).host, next, 'after Reset a new setup link can bind another host');
const disabled = await renderSandbox(pub, manifest, { storageDisabled: true, hash: '#lan=' + next });
equal(disabled.cards.length, 3, 'storage-disabled page still renders');
equal(disabled.store[key], undefined, 'disabled storage never persists the host');
const disabledReopen = await renderSandbox(pub, manifest, { storageDisabled: true });
assert.match(JSON.stringify(disabledReopen.cards), /Not set up on this device/); checks++;
console.log('Storage-disabled limitation: setup is volatile; supplied UI still says Saved although persistence fails.');
console.log('setup preservation ok: ' + checks + ' checks');

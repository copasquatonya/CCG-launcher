// Disposable DOM/storage fixtures only; no real browser state or delivery mutations.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { renderSandbox } from './lib-render-sandbox.mjs';
const pub = fileURLToPath(new URL('../public', import.meta.url));
const manifestText = fs.readFileSync(pub + '/data/experiments.json', 'utf8');
const manifest = JSON.parse(manifestText);
const before = JSON.parse(execFileSync('git', ['show', '3bc40e5697f139e7946acf3634c5dbdab6363a84:public/data/experiments.json'], { encoding: 'utf8' }));
const fence = manifest.experiments.find(e => e.id === 'fence-builder-v006');
assert.equal(fence.path, '/_catalog/');
assert.equal(fence.localPort, 8083);
assert.equal(fence.build_id, 'Local catalog');
assert.deepEqual(fence.versions.map(v => v.path), ['/v007/', '/v006/']);
assert.deepEqual(manifest.experiments.filter(e => e !== fence), before.experiments.filter(e => e.id !== fence.id));
const stored = JSON.stringify({ starred: { [fence.id]: true }, archived: { [fence.id]: false }, played: { [fence.id]: 1234 }, showArchived: true });
const storage = { ccg_launcher_lan_v1: JSON.stringify({ host: '10.0.0.5' }), 'sbx.fence.v007.saved': 'keep', unrelated: 'keep' };
const run = await renderSandbox(pub, manifestText, { stored, storage });
assert.equal(run.store.ccg_launcher_sandbox_v1, stored);
for (const [k,v] of Object.entries(storage)) assert.equal(run.store[k], v);
function walk(n) { return [n, ...(n.children || []).flatMap(walk)]; }
const nodes = run.cards.flatMap(walk);
for (const path of ['/_catalog/', '/v007/', '/v006/']) {
 const a = nodes.find(n => n.props?.href === 'http://10.0.0.5:8083' + path);
 assert.ok(a, 'saved host resolves ' + path);
 assert.equal(a.props.target, '_blank');
 assert.equal(a.props.rel, 'noopener noreferrer');
}
assert.ok(!run.fetches.some(f => /_catalog|:8083/.test(f.url)), 'HTTPS launcher never fetches local catalog or probes LAN');
const missing = await renderSandbox(pub, manifestText);
assert.ok(!missing.cards.flatMap(walk).some(n => /^http:/.test(n.props?.href || '')));
console.log('fence-catalog ok: generic catalog route, both fallbacks, other experiments, saved state, no LAN fetch, missing-host behavior');

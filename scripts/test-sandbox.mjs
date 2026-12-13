// Offline checks: node scripts/test-sandbox.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { SAVE_KEYS, RULES, scanText, check } from './check-experiment.mjs';
const require = createRequire(import.meta.url);
const P = (f) => new URL('../public/' + f, import.meta.url);
const G = require(fileURLToPath(P('guard.js'))), S = require(fileURLToPath(P('sandbox.js')));
const cfg = (() => { const w = {}; new Function('window', readFileSync(P('config.js'), 'utf8'))(w); return w.CCG_LAUNCHER; })();
const SELF = 'https://ccg-launcher-janov.pages.dev';
let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok', name); };

ok('manifest preserves RAGDOLL and includes approved LAN experiments', () => {
  const manifest = JSON.parse(readFileSync(P('data/experiments.json'), 'utf8'));
  assert.equal(manifest.schema, 1);
  assert.deepEqual(manifest.experiments.map(e => e.id), ['ragdoll', 'shoreline-pond3b', 'fence-builder-v006']);
});
ok('empty manifest -> no entries, clean empty state', () => {
  const m = G.normalizeManifest({ schema: 1, experiments: [] }, cfg, SELF);
  assert.equal(m.ok, true); assert.equal(m.entries.length, 0);
  const rows = S.visibleList(m.entries, S.cleanState(null), 'all', false);
  assert.equal(rows.length, 0);
  assert.equal(S.emptyState(0, 0, 'all', false, 0).title, 'No experiments yet');
});
const good = { id: 'ragdoll-1', name: 'Ragdoll', category: 'physics', url: 'https://exp-ragdoll.pages.dev/', updated: '2026-12-06', status: { gameplay: 'verified', link: 'up' }, versions: [{ id: 'v0', url: 'https://exp-ragdoll-v0.pages.dev/', date: '2026-12-05' }] };
const man = { experiments: [good, { id: 'bad', name: 'x', url: 'http://insecure.example/' }, { id: '../x', name: 'x', url: 'https://a.example/' },
  { id: 'qa', name: 'qa clone', url: 'https://ccg-studio-janov.pages.dev/other/' }, { id: 'be', name: 'be', url: 'https://ccg-course-backup.pages.dev/x' },
  { id: 'me', name: 'me', url: SELF + '/x' }, { id: 'cred', name: 'c', url: 'https://u:p@ok.example/' }, { id: 'js', name: 'j', url: 'javascript:alert(1)' }, good] };
ok('guard: only safe https, non-protected, unique entries survive', () => {
  const m = G.normalizeManifest(man, cfg, SELF);
  assert.deepEqual(m.entries.map((e) => e.id), ['ragdoll-1']); assert.equal(m.skipped, 8);
  assert.equal(m.entries[0].gameplay, 'verified'); assert.equal(m.entries[0].versions.length, 1);
});
ok('guard: gameplay defaults to untested; unknown values too; manifest link ignored', () => {
  const e = G.normalizeEntry({ id: 'a', name: 'A', url: 'https://x.example/', status: { gameplay: 'amazing', link: 'up' } }, cfg, SELF);
  assert.equal(e.gameplay, 'untested'); assert.equal('link' in e, false);
  assert.equal(G.normalizeEntry({ id: 'a', name: 'A', url: 'https://x.example/' }, cfg, SELF).gameplay, 'untested');
});
ok('guard: thumbnail only under assets/experiments/', () => {
  const t = (th) => G.normalizeEntry({ id: 'a', name: 'A', url: 'https://x.example/', thumbnail: th }, cfg, SELF).thumbnail;
  assert.equal(t('assets/experiments/a.png'), 'assets/experiments/a.png');
  for (const bad of ['../x.png', 'https://evil/x.png', 'assets/experiments/../../x.png', '//evil/x.png', 'assets/card-dev.png']) assert.equal(t(bad), '');
});
ok('play guard: env keys behave as before', () => {
  for (const k of ['dev', 'qa', 'asset_lab']) { const r = G.resolveTarget('?env=' + k, cfg, null, SELF); assert.equal(r.ok, true); assert.equal(r.url, cfg.envUrls[k]); assert.equal(r.back, './'); }
  for (const bad of ['?env=prod', '?env=__proto__', '?env=constructor', '?env=', '', '?env=https://evil.example/']) assert.equal(G.resolveTarget(bad, cfg, null, SELF).ok, false);
});
ok('play guard: exp must exist in manifest; returns manifest URL; back = sandbox', () => {
  const r = G.resolveTarget('?exp=ragdoll-1', cfg, man, SELF);
  assert.equal(r.ok, true); assert.equal(r.url, good.url); assert.equal(r.back, 'sandbox');
  assert.equal(G.resolveTarget('?exp=ragdoll-1&v=v0', cfg, man, SELF).url, good.versions[0].url);
  assert.equal(G.resolveTarget('?exp=ragdoll-1&v=nope', cfg, man, SELF).ok, false);
});
ok('play guard: rejects arbitrary URLs, missing ids, unsafe manifest entries, mixed params', () => {
  for (const bad of ['?exp=https://evil.example/', '?exp=nope', '?exp=bad', '?exp=qa', '?exp=be', '?exp=me', '?exp=cred', '?exp=js', '?exp=..%2Fx', '?exp=', '?exp=ragdoll-1&env=dev', '?url=https://evil.example/', '?exp=__proto__'])
    assert.equal(G.resolveTarget(bad, cfg, man, SELF).ok, false, bad);
  assert.equal(G.resolveTarget('?exp=ragdoll-1', cfg, null, SELF).ok, false);
  assert.equal(G.resolveTarget('?exp=ragdoll-1', cfg, { experiments: 'x' }, SELF).ok, false);
});
ok('play guard: protected origins include every env, course backup and the launcher', () => {
  const o = G.protectedOrigins(cfg, SELF);
  for (const u of Object.values(cfg.envUrls)) assert.ok(o.includes(new URL(u).origin));
  assert.ok(o.includes('https://ccg-course-backup.pages.dev')); assert.ok(o.includes(SELF));
});
ok('sandbox state: star sorts first, archived hidden unless toggled, manifest defaults overridden locally', () => {
  const es = ['a', 'b', 'c'].map((id, i) => G.normalizeEntry({ id, name: id, category: 'vfx', url: 'https://' + id + '.example/', updated: '2026-12-0' + (i + 1), archived: id === 'c' }, cfg, SELF));
  const st = S.cleanState(null);
  assert.deepEqual(S.visibleList(es, st, 'all', false).map((r) => r.e.id), ['b', 'a']);
  assert.deepEqual(S.visibleList(es, st, 'all', true).map((r) => r.e.id), ['c', 'b', 'a']);
  st.starred.a = true; assert.deepEqual(S.visibleList(es, st, 'all', false).map((r) => r.e.id), ['a', 'b']);
  assert.deepEqual(S.visibleList(es, st, 'starred', false).map((r) => r.e.id), ['a']);
  st.archived.c = false; assert.equal(S.visibleList(es, st, 'all', false).length, 3);
  assert.equal(S.visibleList(es, st, 'physics', false).length, 0);
  assert.deepEqual(S.cleanState('garbage').starred, {});
});
const lc = (f, online = () => true, ms = 30) => S.checkLink('https://x.example/', f, ms, online);
assert.equal(await lc(() => Promise.resolve({ type: 'opaque' })), 'up');
assert.equal(await lc(() => Promise.reject(new TypeError('net'))), 'down');
assert.equal(await lc(() => Promise.reject(new TypeError('net')), () => false), 'unknown');
assert.equal(await lc(() => new Promise(() => {})), 'unknown');
n++; console.log('ok link check: up / down / unknown(timeout) / unknown(offline) come only from the fetch result');
ok('isolation: launcher files never touch game storage keys, cookies or the cloud endpoint', () => {
  const own = ['ccg_shell_home_y', 'ccg_launcher_sandbox_v1'];
  for (const f of ['index.html', 'app.js', 'sandbox.html', 'sandbox.js', 'play.html', 'play.js', 'guard.js']) {
    const t = readFileSync(P(f), 'utf8');
    for (const k of SAVE_KEYS.filter((k) => !own.includes(k))) assert.ok(!t.includes(k), f + ' mentions ' + k);
    assert.ok(!/ccg-course-backup|x-owner-key|document\.cookie|indexedDB|sessionStorage/.test(t.replace(/\/\/.*$/gm, '')), f + ' touches cloud/cookie/idb');
  }
});
const clean = '<html><script src="a.js"></script><script src="https://cdn.example/three.js"></script></html>';
const fake = (map) => async (u) => { if (!(u in map)) throw new Error('404 ' + u); return map[u]; };
const pr = async () => {
  let r = await check('https://exp-new.pages.dev/', fake({ 'https://exp-new.pages.dev/': clean, 'https://exp-new.pages.dev/a.js': 'localStorage.setItem("my_own_key","1");' }));
  assert.equal(r.hits.length, 0); assert.ok(r.notes.some((x) => /cross-origin/.test(x)));
  r = await check('https://exp-new.pages.dev/', fake({ 'https://exp-new.pages.dev/': clean, 'https://exp-new.pages.dev/a.js': 'localStorage.getItem("ccg_coins");fetch("https://ccg-course-backup.pages.dev/api/course",{headers:{"x-owner-key":k}})' }));
  assert.ok(['save-key', 'cloud-endpoint', 'owner-key-header'].every((id) => r.hits.some((h) => h.rule === id)));
  r = await check('https://ccg-studio-janov.pages.dev/x.js', fake({ 'https://ccg-studio-janov.pages.dev/x.js': '1' }));
  assert.ok(r.hits.some((h) => h.rule === 'origin'));
  assert.equal(scanText('x="AKIA' + 'A'.repeat(16) + '"', 'f').some((h) => h.rule === 'credential'), true);
  assert.equal(scanText('b64 AKIAngCKAHEAWwBSAE8A', 'f').length, 0);
};
await pr(); n++; console.log('ok gate: clean passes, game-like code blocked, protected origin blocked, base64 not a false positive');
console.log(n + ' checks passed');

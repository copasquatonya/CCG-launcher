// Offline test for the LAN entries on the Sandbox page (data/experiments.json rendered by the
// existing sandbox.js / guard.js) and the device-only LAN host setup. No browser, no network.
// Run: node scripts/test-sandbox-lan.mjs
// Test addresses: private 10.0.0.5 / 172.16.5.4, public RFC 5737 203.0.113.x. No real host here.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { renderSandbox } from './lib-render-sandbox.mjs';
const require = createRequire(import.meta.url);
const pub = fileURLToPath(new URL('../public', import.meta.url));
const G = require(pub + '/guard.js');
const S = require(pub + '/sandbox.js');
const manifestText = fs.readFileSync(pub + '/data/experiments.json', 'utf8');
const manifest = JSON.parse(manifestText);
const cfg = (() => { const w = {}; new Function('window', fs.readFileSync(pub + '/config.js', 'utf8'))(w); return w.CCG_LAUNCHER; })();
const SELF = 'https://ccg-launcher-janov.pages.dev';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const H = '10.0.0.5', H2 = '172.16.5.4';
const P192 = ['192', '168', '0', '10'].join('.'); // the 192/168 private block, built so no literal sits in the repo

const WANT = {
  'shoreline-pond3b': { name: 'Shoreline pond3b', build: '12/7z4-iso3-pond3b', sha: 'ad32023050db7a7fb029b780679448e3fd285c7b98339d97b122eebd3855bf9e',
    port: 8085, path: '/ccg-friend-v1/?test=par4-v1&studio=1&oregon9=1#h=1' },
  'fence-builder-v006': { name: 'FenceBuilder', build: 'Local catalog', sha: null, port: 8083, path: '/_catalog/' }
};
const link = (w, h) => 'http://' + h + ':' + w.port + w.path;

// ---- public JSON carries no host ----
ok(!/\b(?:10|172|192)\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/.test(manifestText) && !/http:\/\//.test(manifestText), 'no IPv4 address and no http:// URL in experiments.json');
for (const id of Object.keys(WANT)) {
  const raw = manifest.experiments.find((e) => e.id === id);
  ok(raw.lan === true && !('url' in raw) && !('host' in raw), id + ' JSON: lan:true, no url, no host');
  ok(raw.localPort === WANT[id].port && raw.path === WANT[id].path, id + ' JSON: localPort + path');
}
ok(!/https/i.test(manifestText.replace(/"url": "https:\/\/ccg-ragdoll-janov\.pages\.dev\/"/, '')), 'no https/HTTPS placeholder anywhere in the LAN entries');

// ---- guard: normalized entries ----
const m = G.normalizeManifest(manifest, cfg, SELF);
ok(m.ok && m.skipped === 0 && m.entries.length === 3, 'guard accepts RAGDOLL + both LAN entries, none skipped');
for (const [id, w] of Object.entries(WANT)) {
  const e = m.entries.find((x) => x.id === id);
  ok(e && e.lan === true && e.name === w.name && e.build_id === w.build && e.localPort === w.port && e.path === w.path && e.url === '', id + ' fields');
  ok(w.sha ? e.description.includes('SHA-256 ' + w.sha) : e.description.includes('Automatically delivered builds'), id + ' build or catalog text');
  ok(/LAN only, plain HTTP\. Saves are not certified on iPhone\./.test(e.description), id + ' LAN/HTTP/saves note');
  ok(G.resolveTarget('?exp=' + id, cfg, manifest, SELF).ok === false, id + ' is refused by the play iframe shell');
  ok(G.lanLink(e, H) === link(w, H), id + ' lanLink with saved host');
  ok(G.lanLink(e, null) === null && G.lanLink(e, '') === null && G.lanLink(e, '203.0.113.7') === null, id + ' lanLink without / with public host = null');
}
const ent = (o) => G.normalizeEntry(Object.assign({ id: 'x', name: 'X', lan: true, localPort: 8000, path: '/' }, o), cfg, SELF);
ok(ent({}) && ent({}).lan === true, 'generic LAN entry shape accepted (a future tool needs only JSON)');
ok(ent({ localPort: '9000' }).localPort === 9000, 'digit-string port normalized');
for (const p of [0, 65536, -1, 80.5, 'x', '', null, undefined, '080000', true]) ok(ent({ localPort: p }) === null, 'bad localPort rejected: ' + String(p));
for (const p of ['', 'v006/', '//evil.example/', '/a b', '/a"b', '/<x>', '/a\\b', 'javascript:alert(1)', '/' + 'a'.repeat(600)]) ok(ent({ path: p }) === null, 'bad path rejected: ' + p.slice(0, 20));
ok(ent({ lan: 'true' }) === null && ent({ lan: false }) === null, 'lan must be exactly true (else https url rules apply)');
ok(G.normalizeEntry({ id: 'a', name: 'A', url: 'https://x.example/' }, cfg, SELF).lan === undefined, 'non-LAN entries carry no lan flag');

// ---- guard: host validation ----
for (const h of [H, H2, P192, '10.255.255.255', '172.31.0.1']) ok(G.privateIPv4(h) === h, 'private accepted: ' + h);
for (const h of ['203.0.113.7', '8.8.8.8', '172.32.0.1', '172.15.0.1', '10.0.0.256', '010.0.0.5', '10.0.0', '10.0.0.5.6', 'localhost', '10.0.0.5:80', ' ', '', null, '<script>', '10.0.0.5/x', '0x0a.0.0.5'])
  ok(G.privateIPv4(h) === null, 'host rejected: ' + h);
ok(G.lanHttpUrl('http://' + H + ':1/') && !G.lanHttpUrl('https://' + H + '/') && !G.lanHttpUrl('http://u:p@' + H + '/') && !G.lanHttpUrl('http://203.0.113.9/'), 'lanHttpUrl: http + private only');

// ---- guard: setup fragment parsing ----
const F = G.parseLanFragment;
ok(F('') === null && F('#') === null && F('#h=1') === null && F('#lanx=1') === null, 'non-setup hashes are ignored');
ok(JSON.stringify(F('#lan=' + H)) === JSON.stringify({ action: 'set', host: H }), 'good host -> set');
ok(F('#lan=' + P192).host === P192 && F('#lan=' + H2).host === H2, 'all private blocks -> set');
ok(F('#lan=clear').action === 'clear', '#lan=clear -> clear');
for (const bad of ['#lan=203.0.113.7', '#lan=8.8.8.8', '#lan=example.com', '#lan=' + H + '&x=1', '#lan=' + H + ':9000', '#lan=', '#lan=%E0%A4%A', '#lan=%3Cimg%20src%3Dx%3E', '#lan=CLEAR'])
  ok(F(bad).action === 'invalid', 'invalid fragment: ' + bad);
ok(G.cleanLanConfig(JSON.stringify({ host: H })).host === H, 'saved config read');
for (const raw of [null, '', '{', '[]', '{"host":"203.0.113.7"}', '{"host":1}', '"' + H + '"']) ok(G.cleanLanConfig(raw) === null, 'bad saved config ignored: ' + raw);
ok(S.LAN_KEY === 'ccg_launcher_lan_v1' && S.KEY === 'ccg_launcher_sandbox_v1', 'storage keys');

// ---- rendered cards (existing renderer, fake DOM) ----
const text = (x) => (x.text || '') + (x.children || []).map(text).join('|');
const find = (x, cls, tag) => { let r = []; if ((x.class || '').split(' ').includes(cls) && (!tag || x.tag === tag)) r.push(x); (x.children || []).forEach((c) => { r = r.concat(find(c, cls, tag)); }); return r; };
const card = (cards, w) => cards.find((x) => text(x).includes(w.name));
function commonCard(c, w, id, configured) {
  ok(c && c.class === 'xcard', id + ' uses the xcard class');
  const hit = find(c, 'xhit')[0];
  const body = find(hit, 'xbody')[0];
  ok(body.children[0].class === 'head' && body.children[0].children[0].tag === 'h2' && body.children[0].children[0].text === w.name, id + ' name first');
  ok(body.children[1].class === 'head' && body.children[1].children[0].class === 'pill s-untested' && body.children[1].children[0].text === 'LAN \u2014 Home Wi-Fi required', id + ' badge second');
  const dl = body.children[2]; ok(dl.class === 'meta' && dl.children[0].children[0].text === 'Build ID' && dl.children[0].children[1].text === w.build, id + ' build ID third');
  const desc = body.children[3]; ok(desc.class === 'xdesc' && desc.text.includes(w.sha || 'Automatically delivered builds'), id + ' build or catalog description in secondary text');
  ok(find(c, 'xold').length === (id === 'fence-builder-v006' ? 1 : 0), id + ' expected version history');
  if (id === 'fence-builder-v006') {
    const versions = find(c, 'xold')[0].children[1].children;
    ok(versions.length === 2, 'both fallback versions retained');
    versions.forEach((v, i) => {
      const older = v.children[0], version = ['v007', 'v006'][i];
      ok(configured ? older.props.href === 'http://' + H + ':8083/' + version + '/' : !older.props.href && older.props['attr:aria-disabled'] === 'true', version + ' remains a direct device-local link only when configured');
    });
  }
  const acts = find(c, 'xacts')[0];
  ok(acts && !find(acts, 'xlink').length && !text(acts).includes('Link:'), id + ' has no Link status');
  ok(acts.children[0].tag === 'button' && acts.children[1].tag === 'button' && acts.children.length === (configured ? 2 : 3), id + ' keeps Star and Archive' + (configured ? '' : ' + Set up'));
  return { hit, body, acts };
}

// not configured
const out0 = await renderSandbox(pub, manifestText);
ok(out0.cards.length === 3, 'three cards rendered');
for (const [id, w] of Object.entries(WANT)) {
  const c = card(out0.cards, w), { hit, body, acts } = commonCard(c, w, id, false);
  ok(hit.tag === 'a' && !(hit.props && 'href' in hit.props) && hit.props['attr:aria-disabled'] === 'true' && !(hit.on || []).length, id + ' not set up: no href, no click');
  ok(body.children[4].class === 'xsetup' && body.children[4].text === 'Not set up on this device', id + ' shows "Not set up on this device"');
  ok(acts.children[2].text === 'Set up' && (acts.children[2].on || []).includes('click'), id + ' has a Set up button');
}
ok(out0.panel && !out0.panel.hidden && out0.panel.open === true, 'Connection settings panel visible, open when nothing is saved');
ok(out0.main.children[0] === out0.panel && out0.main.children[1] === out0.list, 'panel sits just above the card list');
ok(text(out0.panelJson()).includes('Connection settings') && text(out0.panelJson()).includes('Not set'), 'panel shows "Not set"');
ok(!out0.fetches.some((f) => /^http:/.test(f.url)), 'no link probe is sent to LAN URLs from the https page');
ok(out0.fetches.some((f) => f.url === 'https://ccg-ragdoll-janov.pages.dev/' && f.method === 'HEAD'), 'RAGDOLL link check still runs');
const rag0 = card(out0.cards, { name: 'RAGDOLL' });
ok(find(rag0, 'xhit')[0].props.href === 'play?exp=ragdoll' && find(rag0, 'xsub').length === 1, 'RAGDOLL card unchanged: play link and xsub');
ok(find(find(rag0, 'xacts')[0], 'xlink').length === 1 && text(find(rag0, 'xacts')[0]).includes('Link:'), 'RAGDOLL keeps its Link status');
// Set up button opens the panel
out0.panel.open = false;
const su = out0.list.children.find((li) => text(JSON.parse(JSON.stringify(li))).includes('FenceBuilder'));
const suBtn = su.children.find((x) => x.className === 'xacts').children[2];
out0.fire(suBtn, 'click'); ok(out0.panel.open === true && out0.panel.hidden === false, 'Set up button opens the settings panel');

// configured from storage
const out1 = await renderSandbox(pub, manifestText, { storage: { ccg_launcher_lan_v1: JSON.stringify({ host: H }) } });
for (const [id, w] of Object.entries(WANT)) {
  const c = card(out1.cards, w), { hit, body } = commonCard(c, w, id, true);
  ok(hit.props.href === link(w, H) && hit.props.target === '_blank' && hit.props.rel === 'noopener noreferrer' && !/play\?/.test(hit.props.href), id + ' configured: http://<host>:<localPort><path>, top-level, new tab');
  ok(!find(body, 'xsetup').length && (hit.on || []).includes('click'), id + ' configured: no setup note, click records last played');
}
ok(text(out1.panelJson()).includes(H) && out1.panel.open === false, 'panel shows the saved host, collapsed');
// bad stored config is ignored
const outBad = await renderSandbox(pub, manifestText, { storage: { ccg_launcher_lan_v1: '{"host":"203.0.113.5"}' } });
ok(text(card(outBad.cards, WANT['shoreline-pond3b'])).includes('Not set up on this device'), 'public host in storage is ignored');

// setup link: save, strip, confirm
const outF = await renderSandbox(pub, manifestText, { hash: '#lan=' + H2 });
ok(JSON.parse(outF.store.ccg_launcher_lan_v1).host === H2 && Object.keys(JSON.parse(outF.store.ccg_launcher_lan_v1)).join() === 'host', 'setup link saves {host} only');
ok(outF.replaced.length === 1 && outF.replaced[0] === '/sandbox' && outF.location.hash === '', 'fragment stripped with history.replaceState');
ok(text(outF.panelJson()).includes('Saved from setup link: ' + H2), 'confirmation shown');
ok(find(card(outF.cards, WANT['fence-builder-v006']), 'xhit')[0].props.href === link(WANT['fence-builder-v006'], H2), 'cards use the host from the setup link');
// invalid setup link: nothing saved, still stripped, no injection
const xss = '#lan=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E';
const outX = await renderSandbox(pub, manifestText, { hash: xss, storage: { ccg_launcher_lan_v1: JSON.stringify({ host: H }) } });
ok(JSON.parse(outX.store.ccg_launcher_lan_v1).host === H && outX.replaced.length === 1, 'invalid setup link: nothing changed, fragment stripped');
ok(text(outX.panelJson()).includes('Setup link not valid') && !text(outX.panelJson()).includes('<img') && !JSON.stringify(outX.panelJson()).includes('onerror') && !JSON.stringify(outX.liveCards()).includes('<img'), 'invalid input never rendered');
for (const h of ['#lan=203.0.113.7', '#lan=' + H + '&shoreline-pond3b=1']) {
  const o = await renderSandbox(pub, manifestText, { hash: h });
  ok(!('ccg_launcher_lan_v1' in o.store) && o.replaced.length === 1, 'rejected setup link saves nothing: ' + h);
}
// clear link
const outC = await renderSandbox(pub, manifestText, { hash: '#lan=clear', storage: { ccg_launcher_lan_v1: JSON.stringify({ host: H }) } });
ok(!('ccg_launcher_lan_v1' in outC.store) && outC.replaced.length === 1 && text(outC.panelJson()).includes('cleared'), '#lan=clear removes the saved host');
ok(text(card(outC.cards, WANT['shoreline-pond3b'])).includes('Not set up on this device'), 'after clear the cards are not set up');
// non-setup hash untouched
const outN = await renderSandbox(pub, manifestText, { hash: '#top' });
ok(outN.replaced.length === 0 && outN.location.hash === '#top', 'other hashes are left alone');

// panel Update / Reset
const P = await renderSandbox(pub, manifestText);
const row = P.panel.children.find((x) => x.className === 'lanset-row');
const [inp, upd, rst] = row.children;
inp.value = '203.0.113.20'; P.fire(upd, 'click');
ok(!('ccg_launcher_lan_v1' in P.store) && text(P.panelJson()).includes('Not a private IPv4 address'), 'Update rejects a public IP');
inp.value = '<b>x</b>'; P.fire(upd, 'click');
ok(!('ccg_launcher_lan_v1' in P.store) && !text(P.panelJson()).includes('<b>') && P.panel.children.every((x) => !x.innerHTML), 'Update rejects markup, never echoes it (text only, no innerHTML)');
inp.value = ' ' + H + ' '; P.fire(upd, 'click');
ok(JSON.parse(P.store.ccg_launcher_lan_v1).host === H && inp.value === '' && text(P.panelJson()).includes('Saved: ' + H), 'Update saves a private host');
ok(find(card(P.liveCards(), WANT['shoreline-pond3b']), 'xhit')[0].props.href === link(WANT['shoreline-pond3b'], H), 'cards re-render with the new host');
inp.value = H2; P.fire(inp, 'keydown', { key: 'Enter' });
ok(JSON.parse(P.store.ccg_launcher_lan_v1).host === H2, 'Enter in the field also updates');
P.fire(rst, 'click');
ok(!('ccg_launcher_lan_v1' in P.store) && text(P.panelJson()).includes('Reset.') && text(card(P.liveCards(), WANT['fence-builder-v006'])).includes('Not set up on this device'), 'Reset clears the host and the links');
ok(P.store.ccg_launcher_sandbox_v1 === undefined || !P.store.ccg_launcher_sandbox_v1.includes(H), 'host never written into the sandbox state key');

// no LAN entries -> no panel (existing pages look exactly as before)
const ragOnly = JSON.stringify({ schema: 1, experiments: [manifest.experiments[0]] });
const R = await renderSandbox(pub, ragOnly);
ok(R.panel.hidden === true && R.cards.length === 1, 'manifest without LAN entries: settings panel stays hidden');
ok(JSON.stringify(R.cards[0]) === JSON.stringify(rag0), 'RAGDOLL card identical with or without LAN entries');
ok(JSON.stringify(manifest.experiments.find((e) => e.id === 'shoreline-pond3b').updated) === '"2026-12-12"', 'pond3b Updated is the delivery date 2026-12-12');
console.log('sandbox-lan ok: ' + n + ' checks');

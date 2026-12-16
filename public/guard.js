// Shared, pure validation for the Sandbox library and the fullscreen shell.
// Loaded by sandbox.html and play.html; also required from node by tests and
// scripts/check-experiment.mjs. No DOM, no network, no storage access here.
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CCG_GUARD = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
  var CATEGORIES = ['physics', 'building', 'vfx'];
  var GAMEPLAY = ['untested', 'testing', 'verified', 'failed', 'planned'];
  var THUMB_RE = /^assets\/experiments\/[A-Za-z0-9._-]+\.(png|jpe?g|webp|gif|svg)$/i;

  // https only, no embedded credentials. Returns the origin, or null.
  function httpsOrigin(u) {
    try {
      var x = new URL(String(u));
      if (x.protocol !== 'https:' || x.username || x.password) return null;
      return x.origin;
    } catch (e) { return null; }
  }
  // LAN build entries (lan:true). The public manifest carries NO host: only
  // localPort and path. The private host is saved on the device (sandbox.js) and
  // the link http://<host>:<localPort><path> is built at render time.
  // privateIPv4: strict dotted decimal (no leading zeros) in 10/8, 172.16/12 or
  // the 192/168 private block. Returns the normalized address, or null.
  function privateIPv4(h) {
    var m = /^(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/.exec(String(h == null ? '' : h).trim());
    if (!m) return null;
    var o = m.slice(1).map(Number);
    if (o.some(function (n) { return n > 255; })) return null;
    var priv = o[0] === 10 || (o[0] === 192 && o[1] === 168) || (o[0] === 172 && o[1] >= 16 && o[1] <= 31);
    return priv ? o.join('.') : null;
  }
  // Integer 1-65535 (number, or a string of digits). Returns the number, or null.
  function lanPort(p) {
    if (typeof p === 'string' && /^[0-9]{1,5}$/.test(p)) p = Number(p);
    return (typeof p === 'number' && p % 1 === 0 && p >= 1 && p <= 65535) ? p : null;
  }
  // Absolute path (+ optional query/hash) with URL-safe characters only. Returns it, or null.
  function lanPath(p) {
    return (typeof p === 'string' && p.length <= 512 && /^\/(?!\/)[A-Za-z0-9\-._~!$&'()*+,;=:@\/?%#]*$/.test(p)) ? p : null;
  }
  // Plain http on a private IPv4 address, no embedded credentials. Returns the origin, or null.
  function lanHttpUrl(u) {
    try {
      var x = new URL(String(u));
      if (x.protocol !== 'http:' || x.username || x.password) return null;
      return privateIPv4(x.hostname) ? x.origin : null;
    } catch (e) { return null; }
  }
  // The real link for a normalized LAN entry and a saved host, or null if not set up / invalid.
  function lanLink(e, host) {
    var h = privateIPv4(host);
    if (!e || e.lan !== true || !h || !lanPort(e.localPort) || !lanPath(e.path)) return null;
    var u = 'http://' + h + ':' + e.localPort + e.path;
    return lanHttpUrl(u) ? u : null;
  }
  // Setup link fragment: '#lan=<host>' saves, '#lan=clear' clears. Anything else after
  // '#lan=' is {action:'invalid'}; a hash without '#lan=' is null (not a setup link).
  function parseLanFragment(hash) {
    var s = String(hash == null ? '' : hash);
    if (s.indexOf('#lan=') !== 0) return null;
    var v = s.slice(5);
    try { v = decodeURIComponent(v); } catch (e) { return { action: 'invalid' }; }
    if (v === 'clear') return { action: 'clear' };
    var h = privateIPv4(v);
    return h ? { action: 'set', host: h } : { action: 'invalid' };
  }
  // Saved device config (JSON text) -> {host}, or null if missing or invalid.
  function cleanLanConfig(raw) {
    var o = null;
    try { o = JSON.parse(raw); } catch (e) { return null; }
    var h = (o && typeof o === 'object') ? privateIPv4(o.host) : null;
    return h ? { host: h } : null;
  }
  // Every origin an experiment must NOT share: each game environment, the
  // course backup service, anything listed in config.protectedOrigins, and the
  // launcher itself. Same origin would mean shared localStorage / cookies / keys.
  function protectedOrigins(cfg, selfOrigin) {
    var out = [];
    function add(u) { var o = httpsOrigin(u); if (o && out.indexOf(o) < 0) out.push(o); }
    var env = (cfg && cfg.envUrls) || {};
    Object.keys(env).forEach(function (k) { add(env[k]); });
    ((cfg && cfg.protectedOrigins) || []).forEach(add);
    if (selfOrigin) add(selfOrigin);
    return out;
  }
  // Returns {ok:true,origin} or {ok:false,reason}.
  function checkExperimentUrl(u, cfg, selfOrigin) {
    var o = httpsOrigin(u);
    if (!o) return { ok: false, reason: 'not an https URL' };
    if (protectedOrigins(cfg, selfOrigin).indexOf(o) >= 0) return { ok: false, reason: 'same origin as a game environment, the course backup or the launcher' };
    return { ok: true, origin: o };
  }
  function str(v, max) { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }
  function normalizeVersions(list, cfg, selfOrigin, lan) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (v) {
      if (!v || typeof v !== 'object' || !ID_RE.test(str(v.id, 64))) return;
      if (lan) {
        if (v.lan !== true || !lanPort(v.localPort) || !lanPath(v.path)) return;
        out.push({ id: v.id, lan: true, localPort: lanPort(v.localPort), path: v.path, build_id: str(v.build_id, 64), date: str(v.date, 32) });
        return;
      }
      if (!checkExperimentUrl(v.url, cfg, selfOrigin).ok) return;
      out.push({ id: v.id, url: v.url, build_id: str(v.build_id, 64), date: str(v.date, 32) });
    });
    return out;
  }
  // Returns a clean entry, or null if the entry is unusable. The manifest's
  // status.link is deliberately ignored: link status is always a live check.
  function normalizeEntry(e, cfg, selfOrigin) {
    if (!e || typeof e !== 'object') return null;
    var id = str(e.id, 64), name = str(e.name, 80);
    if (!ID_RE.test(id) || !name) return null;
    var lan = e.lan === true;
    var fencePreview = !lan && id === 'fence-builder-v006' &&
      e.url === 'https://workshop-r06-fence-input.ccg-private-builds-janov.pages.dev/?test=par4-v1&tetherowFront9Test&studio=1&oregon9=1#h=1';
    if (!lan && id === 'fence-builder-v006' && !fencePreview) return null;
    if (lan ? (!lanPort(e.localPort) || !lanPath(e.path)) : !checkExperimentUrl(e.url, cfg, selfOrigin).ok) return null;
    var cat = str(e.category, 16).toLowerCase();
    var st = (e.status && typeof e.status === 'object') ? e.status : {};
    var gp = str(st.gameplay, 16).toLowerCase();
    var out = {
      id: id, name: name,
      category: CATEGORIES.indexOf(cat) >= 0 ? cat : '',
      thumbnail: THUMB_RE.test(str(e.thumbnail, 120)) ? str(e.thumbnail, 120) : '',
      description: str(e.description, 240),
      url: lan ? '' : e.url, build_id: str(e.build_id, 64), updated: str(e.updated, 32),
      gameplay: GAMEPLAY.indexOf(gp) >= 0 ? gp : 'untested',
      starred: e.starred === true, archived: e.archived === true,
      versions: normalizeVersions(e.versions, cfg, selfOrigin, lan || fencePreview)
    };
    if (fencePreview) out.fencePreview = true;
    if (lan) { out.lan = true; out.localPort = lanPort(e.localPort); out.path = e.path; }
    return out;
  }
  function normalizeManifest(m, cfg, selfOrigin) {
    var list = (m && typeof m === 'object' && Array.isArray(m.experiments)) ? m.experiments : null;
    if (!list) return { ok: false, entries: [], skipped: 0 };
    var seen = {}, entries = [], skipped = 0;
    list.forEach(function (e) {
      var n = normalizeEntry(e, cfg, selfOrigin);
      if (!n || seen[n.id]) { skipped++; return; }
      seen[n.id] = 1; entries.push(n);
    });
    return { ok: true, entries: entries, skipped: skipped };
  }
  // What the fullscreen shell may frame. ONLY an env key from config, or an
  // experiment id (optionally one of its listed versions) that exists in the
  // manifest with a safe https URL. Never a URL taken from the query string.
  function resolveTarget(search, cfg, manifest, selfOrigin) {
    var p = new URLSearchParams(search || '');
    var env = p.get('env'), exp = p.get('exp'), ver = p.get('v');
    if (env !== null && exp !== null) return { ok: false, error: 'Unknown target.' };
    if (env !== null) {
      var urls = (cfg && cfg.envUrls) || {};
      if (!Object.prototype.hasOwnProperty.call(urls, env)) return { ok: false, error: 'Unknown environment.', back: './' };
      return { ok: true, kind: 'env', url: urls[env], title: 'CCG ' + env.toUpperCase().replace('_', ' '), back: './' };
    }
    if (exp === null || !ID_RE.test(exp) || (ver !== null && !ID_RE.test(ver))) return { ok: false, error: 'Unknown target.', back: './' };
    var m = normalizeManifest(manifest, cfg, selfOrigin);
    var hit = null;
    m.entries.forEach(function (e) { if (e.id === exp) hit = e; });
    if (!hit) return { ok: false, error: 'Unknown experiment.', back: 'sandbox' };
    if (hit.fencePreview) return { ok: false, error: 'Open the protected FenceBuilder preview from its Sandbox card.', back: 'sandbox' };
    if (hit.lan) return { ok: false, error: 'LAN builds open directly from the Sandbox list.', back: 'sandbox' };
    var url = hit.url;
    if (ver !== null) {
      var v = null;
      hit.versions.forEach(function (x) { if (x.id === ver) v = x; });
      if (!v) return { ok: false, error: 'Unknown version.', back: 'sandbox' };
      url = v.url;
    }
    return { ok: true, kind: 'exp', url: url, title: hit.name, back: 'sandbox', id: hit.id };
  }
  return { ID_RE: ID_RE, CATEGORIES: CATEGORIES, httpsOrigin: httpsOrigin, lanHttpUrl: lanHttpUrl, privateIPv4: privateIPv4, lanPort: lanPort, lanPath: lanPath, lanLink: lanLink,
    parseLanFragment: parseLanFragment, cleanLanConfig: cleanLanConfig, protectedOrigins: protectedOrigins,
    checkExperimentUrl: checkExperimentUrl, normalizeEntry: normalizeEntry, normalizeManifest: normalizeManifest, resolveTarget: resolveTarget };
});

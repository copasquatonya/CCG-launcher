// CCG launcher. Reads status from the configured URL (raw GitHub once the
// owner is set) or same-origin /data/status.json. Never treats a failed
// fetch as fresh, and never invents a last-checked time.
(function () {
  'use strict';
  var ENVS = ['dev', 'qa', 'asset_lab'];
  var OK = { passed: 1, failed: 1, testing: 1 };
  var FALLBACK_STATUS = 'data/status.json';
  var FALLBACK_VERIFICATION = 'data/verification.json';
  var cfg = window.CCG_LAUNCHER || {};
  var staleAfterMs = typeof cfg.staleAfterMs === 'number' ? cfg.staleAfterMs : 45 * 60 * 1000;

  function isConfigured(url) {
    return !!(url && !/YOUR_GITHUB_OWNER|PLACEHOLDER/i.test(url));
  }
  function resolveUrl(url, fallback) {
    return isConfigured(url) ? url : fallback;
  }
  // Simple GET. No custom headers (raw.githubusercontent.com 403s on preflight).
  // Do not cache-bust the raw URL: its CDN already has a 5-minute max-age.
  function get(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      var ct = r.headers.get('content-type') || '';
      if (!r.ok) throw new Error('HTTP ' + r.status);
      if (/text\/html/i.test(ct)) throw new Error('not json');
      return r.text().then(function (t) {
        try { return JSON.parse(t); }
        catch (e) { throw new Error('not json'); }
      });
    });
  }
  function set(card, field, text, kind) {
    var el = card.querySelector('[data-f="' + field + '"]');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('unk', kind === 'unk');
    el.classList.toggle('dash', kind === 'dash');
  }
  function fmt(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return null;
    return d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function minutesAgo(iso, now) {
    var d = new Date(iso);
    if (isNaN(d)) return null;
    return Math.max(0, Math.round((now - d.getTime()) / 60000));
  }
  function agoLabel(iso, now) {
    var m = minutesAgo(iso, now);
    if (m === null) return null;
    if (m < 1) return 'just now';
    if (m === 1) return '1 min ago';
    if (m < 24 * 60) return m + ' min ago';
    return fmt(iso);
  }
  function str(v) { return typeof v === 'string' && v.trim() ? v.trim() : null; }

  // A verification entry counts only if keyed by the live build AND its own
  // `build` field equals the live build. Otherwise the card is UNTESTED.
  function statusFor(build, ver) {
    if (!build || !ver || typeof ver !== 'object') return 'untested';
    var e = ver[build];
    if (!e || e.build !== build) return 'untested';
    var s = String(e.status || '').toLowerCase();
    return OK[s] ? s : 'untested';
  }

  function render(env, st, ver) {
    var card = document.getElementById('card-' + env);
    if (!card) return;
    var e = st && st.envs && st.envs[env];
    var ok = !!(e && !e.error);
    var build = ok ? str(e.build) : null;
    var lt = ok ? str(e.label_time) : null;
    var fs = ok ? fmt(e.first_seen) : null;
    var note = card.querySelector('[data-f="lab_note"]');
    if (env === 'asset_lab' && ok && !build) {
      set(card, 'build', '—', 'dash');
      set(card, 'label_time', '—', 'dash');
      if (note) { note.hidden = false; note.textContent = 'Not labeled'; }
    } else {
      // dev/qa: the build field is owned by the live-identity reader below
      // (Mike, Dec 9: identity comes from the deployment, not the feed).
      if (env !== 'dev' && env !== 'qa') set(card, 'build', build || 'unknown', build ? '' : 'unk');
      set(card, 'label_time', lt || 'unknown', lt ? '' : 'unk');
      if (note) { note.hidden = true; note.textContent = ''; }
    }
    set(card, 'first_seen', fs || 'unknown', fs ? '' : 'unk');
    var s = statusFor(build, ver);
    var pill = card.querySelector('[data-f="status"]');
    pill.textContent = s.toUpperCase();
    pill.className = 'pill s-' + s;
    if (e && e.error) card.title = 'Could not read this environment: ' + e.error;
    else card.removeAttribute('title');
    var ariaBuild = (env === 'dev' || env === 'qa')
      ? (card.querySelector('[data-f="build"]') || {}).textContent
      : (build || (env === 'asset_lab' && ok ? 'not labeled' : 'unknown'));
    card.setAttribute('aria-label', card.querySelector('h2').textContent + ', build ' +
      (ariaBuild || 'unknown') + ', ' + s);
  }

  function wipeUnknown(reason) {
    document.body.classList.remove('is-stale');
    var note = document.getElementById('feed-note');
    note.hidden = false;
    note.classList.remove('stale');
    note.textContent = reason;
    document.getElementById('checked').textContent = 'Last checked: unknown';
    ENVS.forEach(function (env) { render(env, null, {}); });
  }

  function applyHeartbeat(st, now) {
    var note = document.getElementById('feed-note');
    var checked = document.getElementById('checked');
    var iso = st && str(st.last_checked);
    var ago = iso ? agoLabel(iso, now) : null;
    var age = iso ? (now - new Date(iso).getTime()) : null;
    if (!iso || age === null || isNaN(age)) {
      wipeUnknown('Status feed has no last-checked time, showing unknown.');
      return false;
    }
    checked.textContent = 'Last checked: ' + ago;
    if (age > staleAfterMs) {
      document.body.classList.add('is-stale');
      note.hidden = false;
      note.classList.add('stale');
      var mins = minutesAgo(iso, now);
      note.textContent = 'Data stale, last checked ' + ago + '.';
    } else {
      document.body.classList.remove('is-stale');
      note.hidden = true;
      note.classList.remove('stale');
      note.textContent = '';
    }
    return true;
  }

  var statusUrl = resolveUrl(cfg.statusUrl, FALLBACK_STATUS);
  var verificationUrl = resolveUrl(cfg.verificationUrl, FALLBACK_VERIFICATION);

  Promise.all([
    get(statusUrl).then(function (v) { return { ok: v }; }, function () { return { ok: null }; }),
    get(verificationUrl).then(function (v) { return v && typeof v === 'object' ? v : {}; }, function () { return {}; })
  ]).then(function (r) {
    var st = r[0].ok;
    var ver = r[1];
    var now = Date.now();
    if (!st) {
      wipeUnknown('Status feed unavailable, showing unknown.');
      return;
    }
    if (!applyHeartbeat(st, now)) return;
    ENVS.forEach(function (env) { render(env, st, ver); });
  });
})();
// LIVE BUILD IDENTITY (Mike, Dec 9): the DEV and QA cards read their build
// identity straight from the serving deployment at open, never from the
// heartbeat feed. Prefer build-id.json (arrives free at the next stamped
// promotion); fall back to the __ccgPageBuild marker stamped into each
// deployment's index.html - a 3 KB read, not the 3 MB game.js. If the
// deployment cannot be reached or names no build, the card says Unavailable
// rather than anything misleading. The feed keeps the verification pill,
// label time and first-seen: verification status stays separate from build
// identity. Game builds are untouched; this is launcher-side only.
(function () {
  'use strict';
  var cfg3 = window.CCG_LAUNCHER || {};
  if (!cfg3.envUrls) return;
  function baseOf(env) {
    var u = cfg3.envUrls[env];
    if (!u) return null;
    var i = u.indexOf('/ccg-friend-v1/');
    if (i >= 0) return u.slice(0, i) + '/ccg-friend-v1/';
    try { return new URL(u).origin + '/ccg-friend-v1/'; } catch (e) { return null; }
  }
  function setBuild(card, text, kind) {
    var el = card.querySelector('[data-f="build"]');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('unk', kind === 'unk');
    el.classList.remove('dash');
  }
  function unavailable(card, why) {
    setBuild(card, 'Unavailable', 'unk');
    card.title = 'Could not read the live build from this deployment: ' + why;
  }
  ['dev', 'qa', 'moneyshot'].forEach(function (env) {
    var card = document.getElementById('card-' + env);
    var base = baseOf(env);
    if (!card || !base) return;
    setBuild(card, 'checking…', 'unk');
    fetch(base + 'build-id.json', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) return null;
      return r.json().then(function (m) { return (m && m.id) || null; }, function () { return null; });
    }, function () { return null; }).then(function (id) {
      if (id) return id;
      return fetch(base, { cache: 'no-store' }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      }).then(function (html) {
        var m = /__ccgPageBuild\s*=\s*'([^']+)'/.exec(html);
        return m && m[1] ? m[1] : null;
      });
    }).then(function (id) {
      if (id) {
        setBuild(card, id, '');
        card.title = 'Build read live from the serving deployment.';
        var pill = card.querySelector('[data-f="status"]');
        card.setAttribute('aria-label', card.querySelector('h2').textContent + ', build ' + id +
          ', ' + (pill ? pill.textContent : 'untested'));
      } else {
        unavailable(card, 'no build metadata found');
      }
    }, function (e) {
      unavailable(card, e && e.message || String(e));
    });
  });
})();
// STAGE card: independent of the heartbeat feed. Reads the stable STAGE alias's
// build-id.json live (stamped by tooling/asset-gate/stamp-build.py), so the card
// always names the candidate, its purpose and the exact build being served.
// Repointing = deploying a candidate to the 'stage' branch; nothing to edit here.
// PURPOSES is launcher-side candidate documentation (purpose is not yet in the
// stamp); add a line when a new candidate ships. Unknown candidates show the name.
(function () {
  'use strict';
  var PURPOSES = {
    'Startup Diagnostics': 'Startup crash diagnostics: boot ledger, previous-start report card, start history via the footer, hidden owner card.'
  };
  var cfg2 = window.CCG_LAUNCHER || {};
  var card = document.getElementById('card-stage');
  if (!card || !cfg2.envUrls || !cfg2.envUrls.stage) return;
  var base = cfg2.envUrls.stage.split('/ccg-friend-v1/')[0] + '/ccg-friend-v1/';
  fetch(base + 'build-id.json', { cache: 'no-store' }).then(function (r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(function (m) {
    var q = function (f) { return card.querySelector('[data-f="' + f + '"]'); };
    var cand = q('candidate'), build = q('build'), purp = q('purpose'), pill = q('status');
    if (cand) { cand.textContent = m.candidate || 'unnamed'; cand.classList.remove('unk'); }
    if (build) { build.textContent = m.id || 'unknown'; build.classList.remove('unk'); }
    if (purp) { purp.textContent = PURPOSES[m.candidate] || 'STAGE candidate under test.'; purp.hidden = false; }
    if (pill) { pill.textContent = 'TESTING'; pill.className = 'pill s-testing'; }
    card.setAttribute('aria-label', 'STAGE, candidate ' + (m.candidate || 'unnamed') + ', build ' + (m.id || 'unknown'));
    card.title = '';
  }, function (e) {
    // Rejection path must say Unavailable, never stay 'unknown' (Dot
    // CCG-QA-LAUNCHER-2026-12-09 FAIL; fix approved by Mike Dec 9).
    var q = function (f) { return card.querySelector('[data-f="' + f + '"]'); };
    var cand = q('candidate'), build = q('build');
    if (cand) { cand.textContent = 'Unavailable'; cand.classList.add('unk'); }
    if (build) { build.textContent = 'Unavailable'; build.classList.add('unk'); }
    card.title = 'Could not read the STAGE build metadata: ' + (e && e.message || e);
  });
})();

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
      set(card, 'build', build || 'unknown', build ? '' : 'unk');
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
    card.setAttribute('aria-label', card.querySelector('h2').textContent + ', build ' +
      (build || (env === 'asset_lab' && ok ? 'not labeled' : 'unknown')) + ', ' + s);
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

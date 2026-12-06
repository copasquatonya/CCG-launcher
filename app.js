// CCG launcher: reads ONLY its own same-origin data files. No cross-origin requests.
(function () {
  'use strict';
  var ENVS = ['dev', 'qa', 'asset_lab'];
  var OK = { passed: 1, failed: 1, testing: 1 };

  function get(url) {
    return fetch(url + '?_=' + Date.now(), { cache: 'no-store' }).then(function (r) {
      var ct = r.headers.get('content-type') || '';
      if (!r.ok) throw new Error('HTTP ' + r.status);
      if (/text\/html/i.test(ct)) throw new Error('not json');
      return r.json();
    });
  }
  function set(card, field, text, unknown) {
    var el = card.querySelector('[data-f="' + field + '"]');
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('unk', !!unknown);
  }
  function fmt(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return null;
    return d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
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
    var build = e && !e.error ? str(e.build) : null;
    var lt = e && !e.error ? str(e.label_time) : null;
    var fs = e && !e.error ? fmt(e.first_seen) : null;
    if (env === 'asset_lab') {
      set(card, 'build', build || 'no label', true);
    } else {
      set(card, 'build', build || 'unknown', !build);
    }
    set(card, 'label_time', lt || 'unknown', !lt);
    set(card, 'first_seen', fs || 'unknown', !fs);
    var s = statusFor(build, ver);
    var pill = card.querySelector('[data-f="status"]');
    pill.textContent = s.toUpperCase();
    pill.className = 'pill s-' + s;
    if (e && e.error) card.title = 'Could not read this environment: ' + e.error;
    card.setAttribute('aria-label', card.querySelector('h2').textContent + ', build ' +
      (build || 'unknown') + ', ' + s);
  }

  var note = document.getElementById('feed-note');
  Promise.all([
    get('data/status.json').catch(function () { return null; }),
    get('data/verification.json').catch(function () { return {}; })
  ]).then(function (r) {
    if (!r[0]) { note.hidden = false; note.textContent = 'Status feed unavailable, showing unknown.'; }
    ENVS.forEach(function (env) { render(env, r[0], r[1]); });
  });
})();

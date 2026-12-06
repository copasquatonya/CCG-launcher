// Fullscreen shell: shows one environment (or one Sandbox experiment) in a full-viewport iframe inside the
// launcher's own scope, so iOS keeps standalone mode (no Safari bars).
// The environment keeps its own origin, so its cloud API sees the same Origin as today.
(function () {
  'use strict';
  var cfg = window.CCG_LAUNCHER || {};
  var f = document.getElementById('f'), home = document.getElementById('home'), err = document.getElementById('err');
  var backHref = './';
  function fail(r) {
    backHref = r.back || './';
    err.style.display = 'block';
    err.textContent = '';
    err.appendChild(document.createTextNode((r.error || 'Unknown target.') + ' '));
    var a = document.createElement('a'); a.href = backHref;
    a.textContent = backHref === 'sandbox' ? 'Back to Sandbox' : 'Back to launcher';
    err.appendChild(a);
    f.remove();
  }
  function start(r) {
    if (!r.ok) { fail(r); return; }
    backHref = r.back;
    document.title = r.title;
    f.src = r.url;
  }
  // Only an env key from config, or an experiment id present in the manifest
  // (data/experiments.json, same origin). Never a URL from the query string.
  var q = new URLSearchParams(location.search);
  if (q.get('exp') !== null && q.get('env') === null) {
    fetch('data/experiments.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (m) { start(CCG_GUARD.resolveTarget(location.search, cfg, m, location.origin)); })
      .catch(function () { fail({ error: 'Could not load the experiment list.', back: 'sandbox' }); });
  } else {
    start(CCG_GUARD.resolveTarget(location.search, cfg, null, location.origin));
  }

  // Back handle: tap once to arm ("‹ Launcher"), tap again within 3 s to leave.
  // Drag vertically to move it out of the game's way; position is remembered.
  var KEY = 'ccg_shell_home_y', armed = 0, startY = 0, startTop = 0, moved = false;
  try { var y = parseFloat(localStorage.getItem(KEY)); if (y >= 0 && y <= 1) home.style.top = (y * 100) + '%'; } catch (e) {}
  function disarm() { armed = 0; home.classList.remove('arm'); home.textContent = '‹'; }
  function leave() {
    f.src = 'about:blank'; // stop the game, free memory and audio before navigating
    location.replace(backHref);
  }
  home.addEventListener('pointerdown', function (e) {
    moved = false; startY = e.clientY; startTop = home.getBoundingClientRect().top + 26;
    home.setPointerCapture(e.pointerId);
  });
  home.addEventListener('pointermove', function (e) {
    if (!home.hasPointerCapture(e.pointerId)) return;
    var dy = e.clientY - startY;
    if (Math.abs(dy) > 8) moved = true;
    if (moved) {
      var t = Math.min(Math.max(startTop + dy, 60), innerHeight - 60);
      home.style.top = t + 'px';
    }
  });
  home.addEventListener('pointerup', function () {
    if (moved) {
      try { localStorage.setItem(KEY, String((home.getBoundingClientRect().top + 26) / innerHeight)); } catch (e) {}
      return;
    }
    if (armed) { leave(); return; }
    armed = setTimeout(disarm, 3000);
    home.classList.add('arm'); home.textContent = '‹ Launcher';
  });
})();

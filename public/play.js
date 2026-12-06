// Fullscreen shell: shows one environment in a full-viewport iframe inside the
// launcher's own scope, so iOS keeps standalone mode (no Safari bars).
// The environment keeps its own origin, so its cloud API sees the same Origin as today.
(function () {
  'use strict';
  var env = new URLSearchParams(location.search).get('env');
  var urls = (window.CCG_LAUNCHER && window.CCG_LAUNCHER.envUrls) || {};
  var f = document.getElementById('f'), home = document.getElementById('home'), err = document.getElementById('err');
  if (!Object.prototype.hasOwnProperty.call(urls, env)) {
    err.style.display = 'block';
    err.innerHTML = 'Unknown environment. <a href="./">Back to launcher</a>';
    f.remove();
    return;
  }
  document.title = 'CCG ' + env.toUpperCase().replace('_', ' ');
  f.src = urls[env];

  // Back handle: tap once to arm ("‹ Launcher"), tap again within 3 s to leave.
  // Drag vertically to move it out of the game's way; position is remembered.
  var KEY = 'ccg_shell_home_y', armed = 0, startY = 0, startTop = 0, moved = false;
  try { var y = parseFloat(localStorage.getItem(KEY)); if (y >= 0 && y <= 1) home.style.top = (y * 100) + '%'; } catch (e) {}
  function disarm() { armed = 0; home.classList.remove('arm'); home.textContent = '‹'; }
  function leave() {
    f.src = 'about:blank'; // stop the game, free memory and audio before navigating
    location.replace('./');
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

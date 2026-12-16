// Sandbox experiment library. Reads data/experiments.json (same origin).
// Per-phone state (star, archive, last played) lives in localStorage under
// ONE namespaced key, 'ccg_launcher_sandbox_v1'. It never reads or writes any
// game key. Link status is a live no-cors check; anything unclear is 'unknown'.
(function (root, factory) {
  var api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else api.boot();
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';
  var KEY = 'ccg_launcher_sandbox_v1';
  var LAN_BADGE = 'LAN \u2014 Home Wi-Fi required';
  // LAN host for lan:true cards, saved on this device only as {host}. Never in the public files.
  var LAN_KEY = 'ccg_launcher_lan_v1';
  var LABEL = { physics: 'Physics', building: 'Building', vfx: 'VFX' };
  var GP_LABEL = { untested: 'UNTESTED', testing: 'TESTING', verified: 'VERIFIED', failed: 'FAILED', planned: 'PLANNED' };
  var GP_CLASS = { untested: 's-untested', testing: 's-testing', verified: 's-passed', failed: 's-failed', planned: 's-planned' };

  // ---- pure helpers (tested in node) ----
  function parseDate(s) {
    if (!s) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    var d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }
  function fmtDay(s, now) {
    var d = parseDate(s); if (!d) return 'unknown';
    var o = { month: 'short', day: 'numeric' };
    if (d.getFullYear() !== (now || new Date()).getFullYear()) o.year = 'numeric';
    return d.toLocaleDateString('en-US', o);
  }
  function fmtPlayed(ts) {
    if (!ts || !isFinite(ts)) return 'never';
    return new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }
  function effective(e, st) {
    var s = st.starred, a = st.archived;
    return {
      starred: Object.prototype.hasOwnProperty.call(s, e.id) ? !!s[e.id] : e.starred,
      archived: Object.prototype.hasOwnProperty.call(a, e.id) ? !!a[e.id] : e.archived,
      played: st.played[e.id] || 0
    };
  }
  // Visible list: filter, hide archived unless asked, starred first, then newest update.
  function visibleList(entries, st, filter, showArchived) {
    var rows = entries.map(function (e, i) { var x = effective(e, st); return { e: e, i: i, x: x, t: (parseDate(e.updated) || 0) }; });
    rows = rows.filter(function (r) {
      if (r.x.archived && !showArchived) return false;
      if (filter === 'starred') return r.x.starred;
      if (filter !== 'all') return r.e.category === filter;
      return true;
    });
    rows.sort(function (a, b) {
      if (a.x.starred !== b.x.starred) return a.x.starred ? -1 : 1;
      if (a.t !== b.t) return b.t - a.t;
      return a.i - b.i;
    });
    return rows;
  }
  function emptyState(total, shown, filter, showArchived, hiddenArchived) {
    if (shown > 0) return null;
    if (total === 0) return { title: 'No experiments yet', sub: 'Studio sandbox builds will show up here once they are published.' };
    var t = filter === 'starred' ? 'No starred experiments' : filter === 'all' ? 'Nothing to show' : 'No ' + LABEL[filter] + ' experiments';
    return { title: t, sub: (!showArchived && hiddenArchived) ? hiddenArchived + ' archived hidden. Turn on Archived to see them.' : 'Try another filter.' };
  }
  function cleanState(raw) {
    var o = {};
    try { o = JSON.parse(raw) || {}; } catch (e) {}
    function map(v) { return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {}; }
    return { starred: map(o.starred), archived: map(o.archived), played: map(o.played), showArchived: o.showArchived === true };
  }
  // Opaque (no-cors) answer = the server responded: up. Network error while the
  // device is online = down. Timeout, offline, or anything else = unknown.
  // A no-cors fetch cannot read HTTP status, so 'up' means "reachable", not "page is healthy".
  function checkLink(url, fetchFn, timeoutMs, onlineFn) {
    return new Promise(function (resolve) {
      var done = false, ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      function fin(v) { if (!done) { done = true; clearTimeout(t); resolve(v); } }
      var t = setTimeout(function () { if (ctl) ctl.abort(); fin('unknown'); }, timeoutMs || 8000);
      try {
        fetchFn(url, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl ? ctl.signal : undefined })
          .then(function () { fin('up'); }, function () { fin((onlineFn ? onlineFn() : true) ? 'down' : 'unknown'); });
      } catch (e) { fin('unknown'); }
    });
  }

  // ---- UI ----
  var SVG = {
    physics: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="40" cy="22" r="11" fill="#fff" stroke="#9fb3cc" stroke-width="2"/><path d="M6 52c8-24 16-30 26-30" fill="none" stroke="#ffd23f" stroke-width="4" stroke-linecap="round" stroke-dasharray="2 8"/><path d="M8 56h48" stroke="#59d36b" stroke-width="5" stroke-linecap="round"/></svg>',
    building: '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="8" y="38" width="48" height="8" rx="2" fill="#b0763a"/><rect x="14" y="28" width="8" height="26" rx="2" fill="#c98a45"/><rect x="42" y="28" width="8" height="26" rx="2" fill="#c98a45"/><rect x="26" y="8" width="8" height="22" rx="3" transform="rotate(35 30 19)" fill="#8a5a2b"/><rect x="34" y="8" width="20" height="10" rx="3" transform="rotate(35 44 13)" fill="#c9d3df"/></svg>',
    vfx: '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 6l6 18 18 6-18 6-6 18-6-18-18-6 18-6z" fill="#ffd23f" stroke="#ff8a1f" stroke-width="2"/><path d="M50 40l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#7fd0ff"/><circle cx="12" cy="14" r="3" fill="#fff"/></svg>'
  };
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  function boot() {
    var cfg = root.CCG_LAUNCHER || {}, G = root.CCG_GUARD;
    var list = document.getElementById('list'), empty = document.getElementById('empty');
    var arch = document.getElementById('arch'), chips = document.querySelectorAll('.chip');
    var st = { starred: {}, archived: {}, played: {}, showArchived: false };
    try { st = cleanState(localStorage.getItem(KEY)); } catch (e) {}
    function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
    var filter = 'all', entries = [], loadFailed = false, skipped = 0, links = {};
    // ---- LAN connection settings (host only; each card brings its own localPort + path) ----
    var lan = null, lanTouched = false, panel, panelCur, panelIn, panelMsg;
    try { lan = G.cleanLanConfig(localStorage.getItem(LAN_KEY)); } catch (e) {}
    function lanSave(h) { lan = { host: h }; try { localStorage.setItem(LAN_KEY, JSON.stringify(lan)); } catch (e) {} }
    function lanClear() { lan = null; try { localStorage.removeItem(LAN_KEY); } catch (e) {} }
    function say(t) { panelMsg.textContent = t; }
    function lanUpdate() {
      var h = G.privateIPv4(panelIn.value);
      if (!h) { say('Not a private IPv4 address. Nothing changed.'); return; }
      lanSave(h); panelIn.value = ''; say('Saved: ' + h); render();
    }
    function openPanel() {
      panel.hidden = false; panel.open = true;
      if (panel.scrollIntoView) panel.scrollIntoView();
      if (panelIn.focus) panelIn.focus();
    }
    (function buildPanel() {
      panel = el('details', 'lanset'); panel.id = 'lanset'; panel.hidden = true; panel.open = !lan;
      panel.appendChild(el('summary', null, 'Connection settings'));
      var cur = el('p', 'lanset-cur'); cur.appendChild(el('span', null, 'Home LAN host: ')); panelCur = el('b'); cur.appendChild(panelCur); panel.appendChild(cur);
      panelIn = el('input', 'lanset-in'); panelIn.type = 'text'; panelIn.inputMode = 'decimal'; panelIn.autocomplete = 'off';
      panelIn.spellcheck = false; panelIn.placeholder = 'Home PC private IPv4 address'; panelIn.setAttribute('aria-label', 'Home PC private IPv4 address');
      var up = el('button', 'xbtn', 'Update'), rs = el('button', 'xbtn', 'Reset'); up.type = 'button'; rs.type = 'button';
      var row = el('div', 'lanset-row'); row.appendChild(panelIn); row.appendChild(up); row.appendChild(rs); panel.appendChild(row);
      panelMsg = el('p', 'lanset-msg'); panelMsg.setAttribute('role', 'status'); panel.appendChild(panelMsg);
      panel.appendChild(el('p', 'lanset-note', 'Saved on this phone only. LAN cards need your home Wi-Fi.'));
      up.addEventListener('click', lanUpdate);
      panelIn.addEventListener('keydown', function (ev) { if (ev && ev.key === 'Enter') lanUpdate(); });
      rs.addEventListener('click', function () { lanClear(); panelIn.value = ''; say('Reset. LAN cards are not set up on this device.'); render(); });
      list.parentNode.insertBefore(panel, list);
    })();
    // One-time setup link: #lan=<host> saves, #lan=clear clears. The fragment is removed right away.
    (function setupLink() {
      var f = G.parseLanFragment(location.hash);
      if (!f) return;
      if (f.action === 'set') { if (lan && lan.host) { say('Already saved: ' + lan.host + '. Reset first to change it.'); } else { lanSave(f.host); say('Saved from setup link: ' + f.host); } }
      else if (f.action === 'clear') { lanClear(); say('LAN setup cleared on this device.'); }
      else say('Setup link not valid. Nothing changed.');
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
      lanTouched = true; panel.open = true;
    })();

    function showEmpty(title, sub, icon) {
      empty.hidden = false; empty.textContent = '';
      if (icon) { var d = el('div'); d.innerHTML = SVG.vfx; empty.appendChild(d.firstChild); }
      empty.appendChild(el('div', null, title)); empty.appendChild(el('small', null, sub));
    }
    function linkEl(e) {
      var s = el('span', 'xlink ' + (links[e.id] || ''));
      s.appendChild(el('i')); s.appendChild(document.createTextNode('Link: ' + (links[e.id] || 'unknown')));
      s.dataset.id = e.id; return s;
    }
    function card(r) {
      var e = r.e, li = el('li', 'xcard' + (r.x.starred ? ' is-starred' : '') + (r.x.archived ? ' is-archived' : ''));
      var a = el('a', 'xhit');
      // LAN builds are plain-HTTP pages: a normal top-level link (never the play iframe),
      // built from the host saved on this device. Not set up = no link.
      var lanHref = e.lan ? G.lanLink(e, lan && lan.host) : null;
      if (e.lan) { if (lanHref) { a.href = lanHref; a.target = '_blank'; a.rel = 'noopener noreferrer'; } else a.setAttribute('aria-disabled', 'true'); }
      else if (e.fencePreview) { a.href = e.url; a.referrerPolicy = 'no-referrer'; }
      else a.href = 'play?exp=' + encodeURIComponent(e.id);
      if (!e.lan || lanHref) a.addEventListener('click', function () { st.played[e.id] = Date.now(); save(); });
      var art;
      function icon() {
        art = el('div', 'xart');
        if (e.category) art.innerHTML = SVG[e.category];
        else { var im = el('img'); im.src = 'assets/card-sandbox.png'; im.alt = ''; im.width = 76; im.height = 76; art.appendChild(im); }
        return art;
      }
      if (e.thumbnail) {
        var img = el('img', 'xart thumb'); img.src = e.thumbnail; img.alt = ''; img.loading = 'lazy';
        img.addEventListener('error', function () { if (img.parentNode) img.parentNode.replaceChild(icon(), img); });
        a.appendChild(img);
      } else a.appendChild(icon());
      var b = el('div', 'xbody'), h = el('div', 'head');
      h.appendChild(el('h2', null, e.name));
      if (!e.lan) h.appendChild(el('span', 'pill ' + GP_CLASS[e.gameplay], GP_LABEL[e.gameplay]));
      b.appendChild(h);
      if (e.lan) { var bh = el('div', 'head'); bh.appendChild(el('span', 'pill s-untested', LAN_BADGE)); b.appendChild(bh); }
      else b.appendChild(el('p', 'xsub', (LABEL[e.category] || 'Experiment') + (e.build_id ? ' \u00b7 ' + e.build_id : '')));
      var dl = el('dl', 'meta');
      var rows = [['Updated', fmtDay(e.updated)], ['Last played', fmtPlayed(r.x.played)]];
      if (e.lan) rows.unshift(['Build ID', e.build_id || 'unknown']);
      rows.forEach(function (p) {
        var d = el('div'); d.appendChild(el('dt', null, p[0])); var dd = el('dd', null, p[1]); if (p[1] === 'unknown' || p[1] === 'never') dd.className = 'unk'; d.appendChild(dd); dl.appendChild(d);
      });
      b.appendChild(dl);
      if (e.description) b.appendChild(el('p', 'xdesc', e.description));
      if (e.lan && !lanHref) b.appendChild(el('p', 'xsetup', 'Not set up on this device'));
      a.appendChild(b); a.appendChild(el('span', 'chev', '\u203a'));
      li.appendChild(a);
      var acts = el('div', 'xacts');
      var star = el('button', 'xbtn' + (r.x.starred ? ' on' : ''), r.x.starred ? '\u2605 Starred' : '\u2606 Star');
      star.addEventListener('click', function () { st.starred[e.id] = !r.x.starred; save(); render(); });
      var ar = el('button', 'xbtn', r.x.archived ? 'Unarchive' : 'Archive');
      ar.addEventListener('click', function () { st.archived[e.id] = !r.x.archived; save(); render(); });
      acts.appendChild(star); acts.appendChild(ar);
      // LAN cards: no "Link: unknown" status; the LAN badge already says what is needed.
      if (!e.lan && !e.fencePreview) acts.appendChild(linkEl(e));
      if ((e.lan && !lanHref) || (e.fencePreview && !lan)) { var su = el('button', 'xbtn', 'Set up'); su.addEventListener('click', openPanel); acts.appendChild(su); }
      li.appendChild(acts);
      if (e.versions.length) {
        var d = el('details', 'xold'); d.appendChild(el('summary', null, 'Older versions (' + e.versions.length + ')'));
        var ul = el('ul');
        e.versions.forEach(function (v) {
          var vl = el('li'), va = el('a');
          var versionHref = (e.lan || e.fencePreview) ? G.lanLink(v, lan && lan.host) : 'play?exp=' + encodeURIComponent(e.id) + '&v=' + encodeURIComponent(v.id);
          if (versionHref) { va.href = versionHref; if (e.lan || e.fencePreview) { va.target = '_blank'; va.rel = 'noopener noreferrer'; } }
          else va.setAttribute('aria-disabled', 'true');
          va.appendChild(el('span', null, v.build_id || v.id)); va.appendChild(el('span', null, fmtDay(v.date)));
          if (versionHref) va.addEventListener('click', function () { st.played[e.id] = Date.now(); save(); });
          vl.appendChild(va); ul.appendChild(vl);
        });
        d.appendChild(ul); li.appendChild(d);
      }
      return li;
    }
    function checkAll(rows) {
      rows.forEach(function (r) {
        if (links[r.e.id] || r.e.lan || r.e.fencePreview) return; // LAN http pages cannot be probed from this https page
        links[r.e.id] = 'checking';
        checkLink(r.e.url, root.fetch.bind(root), 8000, function () { return navigator.onLine !== false; }).then(function (v) {
          links[r.e.id] = v;
          var n = list.querySelector('.xlink[data-id="' + r.e.id + '"]');
          if (n) n.replaceWith(linkEl(r.e));
        });
      });
    }
    function render() {
      list.textContent = ''; empty.hidden = true;
      panel.hidden = !(lanTouched || entries.some(function (e) { return e.lan || e.fencePreview; }));
      panelCur.textContent = lan ? lan.host : 'Not set'; panelCur.className = lan ? '' : 'unk';
      arch.setAttribute('aria-checked', st.showArchived ? 'true' : 'false');
      chips.forEach(function (c) { c.setAttribute('aria-pressed', c.dataset.f === filter ? 'true' : 'false'); });
      if (loadFailed) { showEmpty('Could not load the experiment list', 'Check your connection and reopen Sandbox.'); return; }
      var rows = visibleList(entries, st, filter, st.showArchived);
      var hiddenArch = entries.filter(function (e) { return effective(e, st).archived; }).length;
      var es = emptyState(entries.length, rows.length, filter, st.showArchived, hiddenArch);
      if (es) showEmpty(es.title, es.sub, entries.length === 0);
      rows.forEach(function (r) { list.appendChild(card(r)); });
      if (skipped && entries.length) { var n = el('li', 'sb-note', skipped + ' manifest entr' + (skipped === 1 ? 'y' : 'ies') + ' hidden (invalid or unsafe).'); list.appendChild(n); }
      checkAll(rows);
    }
    chips.forEach(function (c) { c.addEventListener('click', function () { filter = c.dataset.f; render(); }); });
    arch.addEventListener('click', function () { st.showArchived = !st.showArchived; save(); render(); });
    fetch('data/experiments.json', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (m) {
        var n = G.normalizeManifest(m, cfg, location.origin);
        if (!n.ok) throw new Error('bad manifest');
        entries = n.entries; skipped = n.skipped; render();
      })
      .catch(function () { loadFailed = true; render(); });
  }
  return { boot: boot, parseDate: parseDate, fmtDay: fmtDay, effective: effective, visibleList: visibleList, emptyState: emptyState, cleanState: cleanState, checkLink: checkLink, KEY: KEY, LAN_KEY: LAN_KEY };
});

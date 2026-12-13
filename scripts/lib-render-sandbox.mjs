// Test helper: runs public/config.js + guard.js + sandbox.js in a vm with a tiny fake DOM
// and returns the rendered card list as plain objects. No browser, no network.
import fs from 'node:fs';
import vm from 'node:vm';

class El {
  constructor(tag) { this.tag = tag; this.className = ''; this.children = []; this.props = {}; this.parent = null; this._text = ''; this._html = ''; this.dataset = {}; this.hidden = false; this.listeners = []; this.handlers = []; }
  set textContent(v) { this._text = String(v); this.children.forEach((c) => { c.parent = null; }); this.children = []; }
  get textContent() { return this._text; }
  set innerHTML(v) { this._html = String(v); }
  get innerHTML() { return this._html; }
  get parentNode() { return this.parent; }
  appendChild(c) { c.parent = this; this.children.push(c); return c; }
  insertBefore(c, ref) { c.parent = this; const i = this.children.indexOf(ref); if (i >= 0) this.children.splice(i, 0, c); else this.children.push(c); return c; }
  replaceWith(n) { if (!this.parent) return; const i = this.parent.children.indexOf(this); if (i >= 0) this.parent.children[i] = n; }
  remove() {}
  focus() { this.props.focused = true; }
  scrollIntoView() {}
  addEventListener(t, fn) { this.listeners.push(t); this.handlers.push([t, fn]); }
  setAttribute(k, v) { this.props['attr:' + k] = String(v); }
  getAttribute(k) { return this.props['attr:' + k] ?? null; }
  querySelector() { return null; }
  get firstChild() { return this.children[0] || null; }
  toJSON() {
    const o = { tag: this.tag, class: this.className };
    if (this._text) o.text = this._text;
    if (this._html) o.html = this._html;
    if (Object.keys(this.props).length) o.props = this.props;
    if (Object.keys(this.dataset).length) o.data = this.dataset;
    if (this.hidden) o.hidden = true;
    if (this.listeners.length) o.on = this.listeners;
    if (this.children.length) o.children = this.children.map((c) => c.toJSON());
    return o;
  }
}
const KNOWN = new Set(Object.getOwnPropertyNames(new El('x')).concat(['textContent', 'innerHTML', 'firstChild', 'parentNode']));
const wrap = (tag) => new Proxy(new El(tag), {
  set(t, k, v) { if (typeof k === 'string' && !KNOWN.has(k) && !(k in El.prototype)) t.props[k] = v; else t[k] = v; return true; },
  get(t, k) { const v = t[k]; if (typeof v === 'function') return v.bind(t); if (typeof k === 'string' && k in t.props) return t.props[k]; return v; }
});
const json = (n) => JSON.parse(JSON.stringify(n));
const tick = (ms = 60) => new Promise((r) => setTimeout(r, ms));

// options: stored (sandbox state JSON), storage (initial localStorage map), hash, pathname.
// Returns the rendered cards (plain JSON) plus live handles for interaction tests.
export async function renderSandbox(publicDir, manifestText, { stored = null, storage = {}, hash = '', pathname = '/sandbox', storageDisabled = false } = {}) {
  const main = wrap('main'), list = wrap('ul'), empty = wrap('div'), arch = wrap('button');
  main.appendChild(list); main.appendChild(empty);
  const chips = ['all', 'physics', 'building', 'vfx', 'starred'].map((f) => { const c = wrap('button'); c.dataset.f = f; return c; });
  const fetches = [], replaced = [];
  const store = Object.assign({}, storage);
  if (stored !== null && !('ccg_launcher_sandbox_v1' in store)) store.ccg_launcher_sandbox_v1 = stored;
  const location = { origin: 'https://ccg-launcher-janov.pages.dev', pathname, search: '', hash };
  const ctx = {
    document: { getElementById: (id) => ({ list, empty, arch }[id] || null), querySelectorAll: () => chips, createElement: (t) => wrap(t), createTextNode: (s) => { const t = wrap('#text'); t.textContent = s; return t; } },
    localStorage: {
      getItem: (k) => { if (storageDisabled) throw new Error('Storage unavailable'); return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: (k, v) => { if (storageDisabled) throw new Error('Storage unavailable'); store[k] = String(v); },
      removeItem: (k) => { if (storageDisabled) throw new Error('Storage unavailable'); delete store[k]; }
    },
    history: { replaceState: (s, t, u) => { replaced.push(String(u)); location.hash = ''; } },
    navigator: { onLine: true },
    location,
    fetch: (u, o) => {
      fetches.push({ url: String(u), method: (o && o.method) || 'GET' });
      if (String(u) === 'data/experiments.json') return Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(manifestText)) });
      return Promise.resolve({ type: 'opaque' });
    },
    URL, URLSearchParams, setTimeout, clearTimeout, Promise, Date, JSON, Object, Array, String, Number, Math, isFinite, isNaN, encodeURIComponent, decodeURIComponent,
    AbortController
  };
  vm.createContext(ctx);
  vm.runInContext('var self = this; var window = this;', ctx);
  for (const f of ['config.js', 'guard.js', 'sandbox.js']) vm.runInContext(fs.readFileSync(publicDir + '/' + f, 'utf8'), ctx, { filename: f });
  await tick();
  const panel = main.children.find((c) => c.className === 'lanset') || null;
  const fire = (node, type, ev) => { node.handlers.filter((h) => h[0] === type).forEach((h) => h[1](ev || {})); };
  return {
    cards: list.children.map(json), empty: json(empty), fetches,
    // live handles
    main, list, panel, store, replaced, location, fire, tick,
    liveCards: () => list.children.map(json),
    panelJson: () => (panel ? json(panel) : null)
  };
}

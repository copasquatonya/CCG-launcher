#!/usr/bin/env node
// Gate for Sandbox experiments. Usage: node scripts/check-experiment.mjs <experiment-page-url | .js url>
// Plain GETs only (no headers, no cookies, no credentials). Fetches the page and its
// same-origin scripts (script tags, modulepreload, static imports, up to 40 files), then scans
// for the CCG game's save keys, cloud endpoints and credential patterns, and checks the
// origin is not a protected one. Prints every hit. Exit 1 = BLOCKED, 0 = clean, 2 = usage/fetch error.
// Never prints a matched credential VALUE: only the rule name, file and line number.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const guard = require(path.join(here, '../public/guard.js'));
const cfg = (() => { const w = {}; new Function('window', readFileSync(path.join(here, '../public/config.js'), 'utf8'))(w); return w.CCG_LAUNCHER; })();

// Save keys of the game (QA + DEV game.js, isolation-entry.js, verified 2026-12-06).
export const SAVE_KEYS = ['ccg_owner_key_v1', 'ccg_cloud_pub_cache_v1', 'ccg_editor_saved', 'ccg_editor_recovery133', 'ccg_bare140',
  'ccg_course205', 'ccg_ll73', 'ccg_ll73_on', 'ccg_intro_cfg', 'ccg_lt70u_prev', 'ccg_coins', 'ccg_cars', 'ccg_hats', 'ccg_card',
  'ccg_ball_style', 'ccg_hints', 'ccg_tune', 'ccg_swing', 'ccg_round2', 'ccg_round', 'ccg_night', 'ccg_music_on', 'ccg_mus_v3',
  'ccg_audio2', 'ccg_audio_on_v90', 'ccg_lvfly217', 'ccg_progress_test', 'ccg_progress_stage', 'ccg_nocloud', 'ccg_mute',
  'ccg_par5_stress_separate_v1', 'ccgPlayer', 'ccgRide', 'ccgFreshLS', 'ccg_studio129', 'ccg_autostart', 'ccg_decided375', 'ccg_gt189',
  'ccg_fps', 'ccg_pd', 'ccg_lastload', 'ccg_shell_home_y', 'ccg_launcher_sandbox_v1'];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const RULES = [
  { id: 'save-key', re: new RegExp(`(['"\`])(${SAVE_KEYS.map(esc).join('|')})\\1`), note: 'a CCG game / launcher save key' },
  { id: 'save-key-prefix', re: /(['"`])ccg_?[A-Za-z0-9_:]*\1\s*[,)]/, note: 'a ccg-prefixed storage-style key (review: may be an unknown game key)' },
  { id: 'cloud-endpoint', re: /ccg-course-backup|\/api\/course\b/, note: 'course backup / cloud save endpoint' },
  { id: 'owner-key-header', re: /x-owner-key|owner[_-]?key/i, note: 'owner-key credential handling' },
  { id: 'ok-token', re: /[#&?]ok=|\[#&\]ok=|ok=\(\[A-Za-z0-9/i, note: 'ok= owner-token URL parameter' },
  { id: 'cloud-sync-flag', re: /\boregon9=1|\bnosync\b|oregon9/, note: 'CCG cloud-sync switch' },
  { id: 'game-origin', re: /ccg-studio-janov|ccg-lookdev-janov|ccg-launcher-janov/, note: 'references a CCG environment origin' },
  { id: 'credential', re: /\bBearer\s+[A-Za-z0-9._-]{16,}|gh[pousr]_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:api|secret|access)[_-]?(?:key|token)["']?\s*[:=]\s*["'][A-Za-z0-9_\-]{16,}["']/i, note: 'credential-like string' },
  { id: 'credential', re: /(?<![A-Za-z0-9+/])AKIA[0-9A-Z]{16}(?![A-Za-z0-9+/=])/, note: 'AWS access key id' },
  { id: 'cross-store-write', re: /document\.cookie\s*=\s*['"`]ccg_/, note: 'writes a ccg_ cookie' },
];

export function scanText(text, file) {
  const hits = [];
  const lines = text.split('\n');
  // Minified files are one huge line: scan each rule against the whole text and
  // report the line number only (never the matched text).
  for (const r of RULES) {
    const g = new RegExp(r.re.source, r.re.flags.includes('g') ? r.re.flags : r.re.flags + 'g');
    let m, n = 0;
    while ((m = g.exec(text)) && n < 5) {
      const line = text.slice(0, m.index).split('\n').length;
      hits.push({ rule: r.id, note: r.note, file, line });
      n++; if (m.index === g.lastIndex) g.lastIndex++;
    }
  }
  return hits;
}

const SRC_RE = /<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"']+)["'][^>]*>/gi;
const IMPORT_RE = /(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{0,2}\/[^"']+\.m?js[^"']*)["']/g;
async function get(url) {
  const r = await fetch(url, { redirect: 'follow' });
  if (!r.ok) throw new Error(`GET ${url} -> HTTP ${r.status}`);
  return r.text();
}

export async function check(target, fetchText = get) {
  const u = new URL(target);
  const hits = [], notes = [], seen = new Set();
  const o = guard.checkExperimentUrl(u.href, cfg, '');
  if (!o.ok) hits.push({ rule: 'origin', note: `origin not allowed: ${o.reason}`, file: u.origin, line: 0 });
  const queue = [u.href]; let files = 0;
  while (queue.length && files < 40) {
    const url = queue.shift();
    if (seen.has(url)) continue; seen.add(url); files++;
    let text;
    try { text = await fetchText(url); } catch (e) { if (url === u.href) throw e; notes.push(`could not fetch ${url}: ${e.message}`); continue; }
    const isJs0 = /\.m?js(\?|$)/.test(new URL(url).pathname);
    if (isJs0 && /^\s*<(!doctype|html)/i.test(text)) { notes.push(`skipped (host served an HTML fallback instead of JS): ${url}`); continue; }
    hits.push(...scanText(text, url));
    const isJs = /\.m?js(\?|$)/.test(new URL(url).pathname + new URL(url).search);
    const refs = [];
    if (!isJs) for (const m of text.matchAll(SRC_RE)) if (/\.m?js(\?|$)/.test(m[1])) refs.push(m[1]);
    for (const m of text.matchAll(IMPORT_RE)) refs.push(m[1]);
    for (const ref of refs) {
      let abs; try { abs = new URL(ref, url); } catch { continue; }
      if (abs.origin !== u.origin) { notes.push(`not scanned (cross-origin script): ${abs.href}`); continue; }
      queue.push(abs.href);
    }
  }
  if (queue.length) notes.push(`stopped after 40 files; ${queue.length} not scanned`);
  return { hits, notes, files };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const target = process.argv[2];
  if (!target) { console.error('usage: node scripts/check-experiment.mjs <experiment-page-url | js-url>'); process.exit(2); }
  try {
    const { hits, notes, files } = await check(target);
    console.log(`scanned ${files} file(s) from ${new URL(target).origin}`);
    notes.forEach((n) => console.log('note:', n));
    if (hits.length) {
      console.log(`BLOCKED: ${hits.length} hit(s)`);
      const by = {}; hits.forEach((h) => { (by[h.rule + '|' + h.file] ||= []).push(h); });
      for (const k of Object.keys(by)) { const h = by[k]; console.log(`  [${h[0].rule}] ${h[0].note}\n     ${h[0].file} line(s) ${h.map((x) => x.line).join(', ')}`); }
      process.exit(1);
    }
    console.log('PASS: no CCG save keys, cloud endpoints or credential patterns found.');
  } catch (e) { console.error('ERROR:', e.message); process.exit(2); }
}

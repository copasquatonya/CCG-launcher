#!/usr/bin/env node
// Reads the build label of each environment with plain, read-only HTTP GETs
// and writes data/status.json. No tokens, no cookies, no writes to any env.
//
//  - DEV / QA: label is plain text in game.js, e.g.
//      d.id="ccgver7";d.textContent=(...)+" build 12/5a \u00b7 6:00 PM"
//  - ASSET LAB (Lookdev): no build label exists in its code. build stays null
//    ("unknown"); we only record a content fingerprint (sha256 of index.html +
//    stage.js) and when this script first saw that fingerprint.
//
// Never invents values: anything unreadable becomes null + an `error` string.
// The file is only rewritten when something changed (no timestamps that tick).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'data/status.json');
const UA = 'ccg-launcher-status-reader/1 (read-only GET)';
const TIMEOUT_MS = 60_000;

export const SOURCES = {
  dev: { kind: 'label', url: 'https://stage.ccg-studio-janov.pages.dev/ccg-friend-v1/game.js' },
  qa: { kind: 'label', url: 'https://ccg-studio-janov.pages.dev/ccg-friend-v1/game.js' },
  asset_lab: {
    kind: 'fingerprint',
    urls: [
      'https://ccg-lookdev-janov-8646934a.surge.sh/ccg-lookdev/stage/',
      'https://ccg-lookdev-janov-8646934a.surge.sh/ccg-lookdev/stage/stage.js',
    ],
  },
};

// Find `... ccgver7 ... " build <ID> \u00b7 <time>"` in JS source text.
export function parseLabel(text) {
  let from = 0;
  for (;;) {
    const i = text.indexOf('ccgver7', from);
    if (i < 0) return null;
    from = i + 7;
    const win = text.slice(i, i + 500);
    const m = win.match(/"\s*build\s+([A-Za-z0-9][A-Za-z0-9\/._-]*)\s*(?:\\u00b7|\u00b7)\s*([^"\\]+?)\s*"/i);
    if (m) {
      return { build: m[1], label_time: m[2], label_raw: `${m[1]} \u00b7 ${m[2]}` };
    }
  }
}

async function get(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctl.signal, redirect: 'follow', headers: { 'user-agent': UA } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { res, ctl };
  } catch (e) {
    clearTimeout(t);
    throw e;
  }
}

// Stream the body and stop as soon as the label has been seen.
async function readLabel(url) {
  const { res, ctl } = await get(url);
  const ct = res.headers.get('content-type') || '';
  if (/text\/html/i.test(ct)) throw new Error('unexpected content-type ' + ct);
  const dec = new TextDecoder();
  let text = '';
  let scanned = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (value) text += dec.decode(value, { stream: !done });
    const hit = parseLabel(text.slice(Math.max(0, scanned - 600)));
    scanned = text.length;
    if (hit) { ctl.abort(); return hit; }
    if (done) break;
  }
  throw new Error('build label not found in ' + url);
}

async function readFingerprint(urls) {
  const h = createHash('sha256');
  for (const u of urls) {
    const { res } = await get(u);
    h.update(u + '\n');
    h.update(Buffer.from(await res.arrayBuffer()));
  }
  return h.digest('hex').slice(0, 16);
}

async function readEnv(src) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      if (src.kind === 'label') return { ok: await readLabel(src.url) };
      return { ok: { fingerprint: await readFingerprint(src.urls) } };
    } catch (e) {
      lastErr = e?.name === 'AbortError' ? new Error('timeout') : e;
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  return { error: String(lastErr?.message || lastErr).slice(0, 200) };
}

async function main() {
  let prev = {};
  try { prev = JSON.parse(await readFile(OUT, 'utf8')); } catch { /* first run */ }
  const prevEnvs = prev.envs || {};
  const now = new Date().toISOString();
  const envs = {};

  for (const [key, src] of Object.entries(SOURCES)) {
    const old = prevEnvs[key] || {};
    const sourceUrl = src.url || src.urls[0];
    const r = await readEnv(src);
    const lastOk = old.last_ok || (old.error ? null : (old.build || old.fingerprint) ? old : null);
    const idOf = (o) => o && (src.kind === 'label' ? o.build : o.fingerprint);
    if (r.error) {
      envs[key] = {
        build: null, label_time: null, label_raw: null, first_seen: null,
        ...(src.kind === 'fingerprint' ? { fingerprint: null } : {}),
        error: r.error, source_url: sourceUrl,
        last_ok: lastOk && { build: lastOk.build ?? null, label_time: lastOk.label_time ?? null,
          fingerprint: lastOk.fingerprint ?? null, first_seen: lastOk.first_seen ?? null },
      };
      continue;
    }
    const cur = r.ok;
    const same = lastOk && idOf(lastOk) === idOf(cur);
    envs[key] = {
      build: src.kind === 'label' ? cur.build : null,
      label_time: src.kind === 'label' ? cur.label_time : null,
      label_raw: src.kind === 'label' ? cur.label_raw : null,
      ...(src.kind === 'fingerprint' ? { fingerprint: cur.fingerprint } : {}),
      first_seen: same && lastOk.first_seen ? lastOk.first_seen : now,
      error: null,
      source_url: sourceUrl,
    };
  }

  const next = { schema: 1, envs };
  // Only touch the file (and its updated_at) when something actually changed.
  const strip = (o) => JSON.stringify({ ...o, updated_at: undefined });
  if (prev.envs && strip(prev) === strip(next)) {
    console.log('no change');
  } else {
    await mkdir(dirname(OUT), { recursive: true });
    await writeFile(OUT, JSON.stringify({ ...next, updated_at: now }, null, 2) + '\n');
    console.log('wrote data/status.json');
  }
  for (const [k, v] of Object.entries(envs)) {
    console.log(k.padEnd(10), v.error ? 'ERROR ' + v.error : `build=${v.build ?? 'unknown'} label_time=${v.label_time ?? 'unknown'} fp=${v.fingerprint ?? '-'} first_seen=${v.first_seen}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
}

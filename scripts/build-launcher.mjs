// Cloudflare Pages: `node scripts/build-launcher.mjs`, output `launcher-release`.
// The Git heartbeat and its raw-GitHub feed stay unchanged.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'launcher-release');
const pinned = readFileSync(join(root, 'release-inputs', 'launcher-fallback-status.json'));
const expected = '05523d40e3d8d6aa6ebb6ae84c28bb40a80acf09bcb6b3abbfa81879cef6a229';
if (createHash('sha256').update(pinned).digest('hex') !== expected) {
  throw new Error('Pinned Launcher fallback status SHA-256 mismatch; refusing to build');
}
if (existsSync(output)) throw new Error('Launcher release output must not already exist');

const temp = mkdtempSync(join(root, '.launcher-build-'));
try {
  const staging = join(temp, 'output');
  cpSync(join(root, 'public'), staging, { recursive: true, force: false, errorOnExist: true });
  writeFileSync(join(staging, 'data', 'status.json'), pinned);
  renameSync(staging, output);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
console.log(`Launcher release ready; pinned status SHA-256 ${expected}`);

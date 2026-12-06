# ccg-launcher

iPhone home-screen launcher for the Crazy Cart Golf studio environments.
Static site, no framework, no build step. Target: GitHub repo `ccg-launcher`,
Cloudflare Pages project `ccg-launcher-janov`, URL `https://ccg-launcher-janov.pages.dev`.

Home screen: four cards. **DEV**, **QA**, **ASSET LAB** open their environment in a new tab
(`target="_blank" rel="noopener"`). **SANDBOX** is "Coming soon" and not tappable.
Each live card shows: build ID, label time, first seen, verification status.

## Hard rules
* The launcher and its workflow only do plain read-only GETs of public pages. No `ok=` tokens, no owner keys, no cookies.
* It never writes to DEV, QA, PLAY, Lookdev or any Instinct project. PLAY is not linked.
* A value that can't be read shows `unknown`. Nothing is guessed or defaulted.

## Data flow
```
GitHub Actions cron (15 min) -> scripts/update-status.mjs -> data/status.json (committed only on change)
Dr. Forebotnik / Mike         -> data/verification.json (by hand, keyed by build ID)
Cloudflare Pages (Git integration) redeploys on each push
Browser -> index.html + app.js read only same-origin data/*.json
```

### data/status.json (written by the workflow only)
Per env (`dev`, `qa`, `asset_lab`): `build`, `label_time`, `label_raw` (exactly as typed, no year, no zone),
`first_seen` (ISO UTC, when this workflow first saw that build), `error` (null or reason), `source_url`.
On a read error the values are `null` (card shows unknown) and `last_ok` keeps the previous good read so
`first_seen` survives a blip.

* **DEV / QA**: the label is plain text in each `game.js`, e.g. `"DEV" + " build 12/5a \u00b7 6:00 PM"` (element `#ccgver7`).
  The script streams the file and stops once the label is found (about 1.4 MB of 2.9 MB). It looks for the label near `ccgver7`;
  if Instinct renames that element or changes the format the card shows `unknown` until `scripts/update-status.mjs` is updated.
  `window.__ccgBuild` is stale and intentionally not used.
* **ASSET LAB (Lookdev)**: its code has no build label, so `build` is `null` ("no label"). The script records a `fingerprint`
  (sha256 prefix of `index.html` + `stage.js`) and `first_seen` for that fingerprint, so the card shows when this launcher
  first saw the current content. Verification can never apply to it (no build ID) until Lookdev gets a label.
* "First seen" is not a deploy time, it is when the poller first noticed. The label time is Instinct's hand-typed label, not a deploy time either.
* `updated_at` only changes when something else in the file changed, so there are no noise commits. The page therefore cannot show "last checked".

Run locally: `node scripts/update-status.mjs` (Node 20+, no dependencies). Parser test: `node scripts/test-parser.mjs`.

### data/verification.json (written only by Dr. Forebotnik or Mike)
Starts as `{}`. Keyed by build ID:
```json
{
  "12/5a": { "build": "12/5a", "status": "passed", "checkedBy": "Dr. Forebotnik", "checkedAt": "2026-12-05T20:10:00-08:00", "note": "optional" }
}
```
`status` is `passed`, `failed` or `testing`. The card shows it only if the entry's key **and** its `build` equal the live build ID;
otherwise it shows UNTESTED. So a new build automatically reverts to UNTESTED. Colors: passed green, untested yellow, failed red, testing blue.
Note the key is the build ID alone, so if DEV and QA carry the same label, one entry applies to both.

## Deploy: Cloudflare Pages native Git integration (no wrangler, no deploy workflow)
1. Create the GitHub repo `ccg-launcher` and push this repo (`git remote add origin ...; git push -u origin main`).
2. Cloudflare dashboard -> Workers & Pages -> Create -> Pages -> Connect to Git -> pick `ccg-launcher`.
3. Project name `ccg-launcher-janov`, production branch `main`, framework preset **None**, build command **empty**,
   build output directory `/` (the repo root). Deploy.
4. Every push to `main` (including the bot's `status:` commits) redeploys. `_headers` sets no-cache on pages and `no-store` on `/data/*`.
5. GitHub repo Settings -> Actions -> General -> Workflow permissions: **Read and write** (the workflow commits `data/status.json`).
   Run it once from the Actions tab (workflow_dispatch) to confirm.
Caveats: GitHub cron can run late; scheduled workflows in a public repo are paused after 60 days with no repo activity (re-enable in the Actions tab).
The repo root is the site root, so README and scripts are also served (nothing secret is in them).

## iPhone
Safari -> open the URL -> Share -> Add to Home Screen. Standalone mode, portrait, safe-area aware, 180x180 apple-touch-icon.
Not yet tested on a real iPhone: how iOS opens a new tab out of a standalone web app (it normally hands cross-origin links to Safari).

## Files
```
index.html  style.css  app.js  manifest.json  _headers
assets/     background.jpg (860x1864), logo.png, card-{dev,qa,asset-lab,sandbox}.png (300px),
            apple-touch-icon.png (180), icon-192.png, icon-512.png, favicon-32.png
data/       status.json (bot), verification.json (humans)
scripts/    update-status.mjs, test-parser.mjs, icon-preview.html
.github/workflows/update-status.yml
```
Artwork supplied by Mike (logo, background, card art), downsized for mobile. Fonts: system stack, nothing bundled.
Mapping: DEV = cart, QA = flag, ASSET LAB = spotlight (assumed, not yet confirmed), SANDBOX = cone.
Icon: the logo over a crop of the supplied background.

## Local preview
`python3 -m http.server 8765` then open http://127.0.0.1:8765/

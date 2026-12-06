# CCG-launcher

iPhone home-screen launcher for the Crazy Cart Golf studio environments.
Static site, no framework, no build step. Target: public GitHub repo `copasquatonya/CCG-launcher`,
Cloudflare Pages project `ccg-launcher-janov`, URL `https://ccg-launcher-janov.pages.dev`.

Home screen: four cards. **DEV**, **QA**, **ASSET LAB** open their environment in a new tab
(`target="_blank" rel="noopener"`). **SANDBOX** is "Coming soon" and not tappable.
Each live card shows: build ID, label time, first seen, verification status.
The page always shows **Last checked**. If that check is older than 45 minutes, a banner
reads "Data stale, last checked X min ago" and the cards' status area is greyed.
A stalled poller is never made to look fresh.

## Hard rules
* The launcher and its workflow only do plain read-only GETs of public pages. No `ok=` tokens, no owner keys, no cookies.
* It never writes to DEV, QA, PLAY, Lookdev or any Instinct project. PLAY is not linked.
* A value that can't be read shows `unknown`. Nothing is guessed or defaulted.
* ASSET LAB has no build label today: the card shows "—" and "Not labeled", not an error. A real read failure still shows `unknown`.

## Chosen data design (A): public repo, heartbeat commits, no Pages deploy per tick
Cloudflare Pages free allows about **500 builds/month**. A 15-minute heartbeat that
redeployed the site would burn that cap in days.

GitHub Actions: standard runners are **free and unlimited on public repos**. Private
repos draw from the plan's included compute (GitHub Free ≈ **$12 / 2,000 standard
Linux minutes** per month as of late 2026). Each **job** is rounded up to a whole
minute. A 15-minute cron is 96 runs/day ≈ **2,976 jobs/month**, so even a 20-second
job bills 1 minute and **exceeds 2,000** on a private repo. A 30-minute cron on a
private repo (option B, ≈ 1,488 minutes) would fit but leaves little headroom and
is a tighter fit against the 45-minute stale rule once you add cron delay plus the
raw-GitHub 5-minute cache.

**This repo is designed to be public**, with a 15-minute cron:

1. The workflow always writes `public/data/status.json` with a fresh `last_checked`
   and commits it to `main`, even when the labels did not change.
2. The commit message is prefixed with **`[CI Skip]`**, which Cloudflare Pages
   honors (official, case-insensitive prefixes: `[CI Skip]`, `[CI-Skip]`,
   `[Skip CI]`, `[Skip-CI]`, `[CF-Pages-Skip]`, documented as a prefix).
   Heartbeats therefore do **not** consume Pages builds.
   Docs: https://developers.cloudflare.com/pages/configuration/git-integration/github-integration/#skipping-a-build-via-a-commit-message
3. The live page reads status (and verification) from
   `https://raw.githubusercontent.com/copasquatonya/CCG-launcher/main/public/data/status.json`.
   Measured Dec 5, 2026: `Access-Control-Allow-Origin: *` and `Cache-Control: max-age=300`
   (5 minutes). 15-minute polls + a 5-minute CDN cache + typical cron delay stay inside
   the 45-minute stale threshold. The page does not cache-bust that URL (and does not
   send custom headers, which would trip a CORS preflight that GitHub raw 403s).
4. The raw GitHub URLs live in **one file**, `public/config.js`. The app uses those URLs
   when they are set and do not contain a `YOUR_GITHUB_OWNER` or `PLACEHOLDER` marker;
   otherwise it falls back to same-origin `/data/status.json` (useful for local preview
   before the repo exists). If a configured raw URL fails, the page shows **unknown**,
   not an older same-origin copy as if it were fresh. The URLs already point at
   `copasquatonya/CCG-launcher`.

Option (C), a Cloudflare Worker cron, is a different product. WRENCH is limited to
the Pages project `ccg-launcher-janov` and this repo, so it is not used.

DEV and QA URLs contain no tokens; a public repo is acceptable. Scheduled workflows
on a public repo pause after 60 days with no repository activity; heartbeat commits
count as activity.

```
GitHub Actions cron (15 min)
  -> scripts/update-status.mjs
  -> commit public/data/status.json to main, message prefixed [CI Skip]
  -> Cloudflare Pages skips the deploy
Browser on Pages -> public/config.js -> raw.githubusercontent.com (or local /data/*.json)
Dr. Forebotnik / Mike -> public/data/verification.json (by hand, also readable from raw;
  prefix [CI Skip] on verification-only commits so they don't spend a Pages build)
```

### public/data/status.json (written by the workflow on every successful run)
Top-level: `schema`, `last_checked` (ISO UTC, the time this poller ran).
Per env (`dev`, `qa`, `asset_lab`): `build`, `label_time`, `label_raw` (exactly as typed, no year, no zone),
`first_seen` (ISO UTC, when this poller first saw that build), `error` (null or reason), `source_url`.
On a read error the env values are `null` (card shows unknown) and `last_ok` keeps the previous good read so
`first_seen` survives a blip. `last_checked` is still updated: the check happened, the values were unreadable.

* **DEV / QA**: the label is plain text in each `game.js`, e.g. `"DEV" + " build 12/5a \u00b7 6:00 PM"` (element `#ccgver7`).
  The script streams the file and stops once the label is found (about 1.4 MB of 2.9 MB). It looks for the label near `ccgver7`;
  if Instinct renames that element or changes the format the card shows `unknown` until `scripts/update-status.mjs` is updated.
  `window.__ccgBuild` is stale and intentionally not used.
* **ASSET LAB (Lookdev)**: its code has no build label, so `build` is `null`. The card shows "—" and "Not labeled",
  not an error. The script records a `fingerprint` (sha256 prefix of `index.html` + `stage.js`) and `first_seen` for that
  fingerprint. Verification cannot apply until Lookdev gets a label.
* "First seen" is not a deploy time. The label time is Instinct's hand-typed label, also not a deploy time.
* "Last checked" is the poller's `last_checked`. It is the only freshness signal.

Run locally: `node scripts/update-status.mjs` (Node 20+, no dependencies). Parser test: `node scripts/test-parser.mjs`.

### public/data/verification.json (written only by Dr. Forebotnik or Mike)
Starts as `{}`. Keyed by build ID:
```json
{
  "12/5a": { "build": "12/5a", "status": "passed", "checkedBy": "Dr. Forebotnik", "checkedAt": "2026-12-05T20:10:00-08:00", "note": "optional" }
}
```
`status` is `passed`, `failed` or `testing`. The card shows it only if the entry's key **and** its `build` equal the live build ID;
otherwise it shows UNTESTED. Colors: passed green, untested yellow, failed red, testing blue.
The key is the build ID alone, so if DEV and QA carry the same label, one entry applies to both.

## Deploy: Cloudflare Pages native Git integration (no wrangler, no deploy workflow)
What Mike must set:

1. The **public** GitHub repo `copasquatonya/CCG-launcher` already exists. Push (or force-push) this repo's `main` to it.
2. The workflow already declares top-level `permissions: contents: write`, so the default `GITHUB_TOKEN` can commit
   `public/data/status.json` without changing the repo's Actions Workflow permissions setting.
   Run the workflow once from the Actions tab (`workflow_dispatch`) and confirm a `[CI Skip] status: heartbeat` commit lands.
3. Cloudflare dashboard -> Workers & Pages -> Create -> Pages -> Connect to Git -> pick `CCG-launcher`.
4. Project name `ccg-launcher-janov`, production branch **`main`**, framework preset **None**, build command **empty**,
   build output directory **`public`**. Deploy. Optional: set Preview branches to **None** so other branches never spend the 500-build cap
   (not required for heartbeats, which already use `[CI Skip]` on `main`).
5. `public/config.js` already points at
   `https://raw.githubusercontent.com/copasquatonya/CCG-launcher/main/public/data/status.json`
   (and the matching `verification.json`). The first push that includes this file should **not** use `[CI Skip]`,
   so Cloudflare deploys it. After that, heartbeats use `[CI Skip]` and the live page reads status from raw GitHub.

`_headers` still sets no-cache on pages and `no-store` on `/data/*` for the fallback copy.

Caveats: GitHub cron can run late; if it stalls past 45 minutes the page shows STALE on purpose.
The 5-minute raw.githubusercontent.com cache means a just-landed heartbeat may take up to five minutes to appear.

## iPhone
Safari -> open the URL -> Share -> Add to Home Screen. Standalone mode, portrait, safe-area aware, 180x180 apple-touch-icon.
Not yet tested on a real iPhone: how iOS opens a new tab out of a standalone web app (it normally hands cross-origin links to Safari).

## Files
```
public/         site root (Cloudflare output directory)
  index.html style.css app.js config.js manifest.json _headers
  assets/     background.jpg, logo.png, card-{dev,qa,asset-lab,sandbox}.png,
              apple-touch-icon.png (180), icon-192.png, icon-512.png, favicon-32.png
  data/       status.json (bot heartbeat), verification.json (humans)
scripts/      update-status.mjs, test-parser.mjs, icon-preview.html
.github/workflows/update-status.yml
README.md
```
Artwork supplied by Mike (logo, background, card art), downsized for mobile. Fonts: system stack, nothing bundled.
Mapping: DEV = cart, QA = flag, ASSET LAB = spotlight (confirmed), SANDBOX = cone (confirmed).
Icon: the logo at about 86% of the canvas, over a crop of the supplied background, so the F in GOLF
clears the iOS rounded mask.

## Local preview
```
node scripts/update-status.mjs          # refresh public/data/status.json from live pages
python3 -m http.server 8765 --directory public
# then open http://127.0.0.1:8765/
```
`public/config.js` already points at the raw GitHub URLs, so a local preview also reads
`https://raw.githubusercontent.com/copasquatonya/CCG-launcher/main/public/data/status.json`
once that file exists on `main`. To force the local copies instead, temporarily clear those URLs
(or put `PLACEHOLDER` in them) so the app falls back to `/data/status.json`.

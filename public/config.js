// The only place that needs the GitHub owner name once the repo exists.
// Leave the YOUR_GITHUB_OWNER placeholder until then: the page falls back
// to same-origin /data/status.json (local preview, and Pages until this is set).
// After the public repo is up, replace YOUR_GITHUB_OWNER (and the repo name
// if it differs) so the live page reads the heartbeat file from raw GitHub
// without waiting for a Cloudflare deploy.
window.CCG_LAUNCHER = {
  statusUrl: 'https://raw.githubusercontent.com/YOUR_GITHUB_OWNER/ccg-launcher/main/public/data/status.json',
  verificationUrl: 'https://raw.githubusercontent.com/YOUR_GITHUB_OWNER/ccg-launcher/main/public/data/verification.json',
  staleAfterMs: 45 * 60 * 1000
};

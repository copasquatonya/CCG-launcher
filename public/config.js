// The only place that names the GitHub repo. The live page reads the
// heartbeat files from raw GitHub (owner copasquatonya), so status updates
// show without waiting for a Cloudflare deploy.
window.CCG_LAUNCHER = {
  statusUrl: 'https://raw.githubusercontent.com/copasquatonya/ccg-launcher/main/public/data/status.json',
  verificationUrl: 'https://raw.githubusercontent.com/copasquatonya/ccg-launcher/main/public/data/verification.json',
  staleAfterMs: 45 * 60 * 1000
};

// The only place that names the GitHub repo. The live page reads the
// heartbeat files from raw GitHub (owner copasquatonya, repo CCG-launcher),
// so status updates show without waiting for a Cloudflare deploy.
window.CCG_LAUNCHER = {
  statusUrl: 'https://raw.githubusercontent.com/copasquatonya/CCG-launcher/main/public/data/status.json',
  verificationUrl: 'https://raw.githubusercontent.com/copasquatonya/CCG-launcher/main/public/data/verification.json',
  // Origins an experiment may never be served from (shared storage / keys). Game
  // environment origins are added automatically from envUrls below.
  protectedOrigins: ['https://ccg-course-backup.pages.dev'],
  staleAfterMs: 45 * 60 * 1000,
  // Fullscreen shell (play.html) targets. Same URLs the cards opened before.
  envUrls: {
    dev: 'https://stage.ccg-studio-janov.pages.dev/ccg-friend-v1/?test=par4-v1&tetherowFront9Test&studio=1&oregon9=1#h=1',
    qa: 'https://ccg-studio-janov.pages.dev/',
    asset_lab: 'https://ccg-lookdev-janov-8646934a.surge.sh/ccg-lookdev/stage/'
  }
};

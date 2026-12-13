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
    dev: 'https://dev.ccg-studio-janov.pages.dev/ccg-friend-v1/?test=par4-v1&tetherowFront9Test&studio=1&oregon9=1#h=1',
    qa: 'https://ccg-studio-janov.pages.dev/',
    asset_lab: 'https://ccg-lookdev-janov-8646934a.surge.sh/ccg-lookdev/stage/',
    // STAGE card: stable alias repointed by deploying the current candidate to the
    // 'stage' branch of ccg-studio-janov. The card reads build-id.json live, so the
    // label never needs editing here when the candidate changes.
    stage: 'https://stage.ccg-studio-janov.pages.dev/ccg-friend-v1/?test=par4-v1&tetherowFront9Test&studio=1&oregon9=1#h=1',
    // MONEY SHOT card: direct link to the isolated Director tool (Mike, Dec 9).
    // Isolated from DEV and QA: launcher accessibility only, not production
    // integration. The card reads its build identity live from this deployment.
    moneyshot: 'https://director-v1.ccg-studio-janov.pages.dev/ccg-friend-v1/?director=1'
  }
};

import { spawnSync } from 'node:child_process';

const result = spawnSync('gh', ['api', 'repos/mafia-play/mafia-play.github.io/pages'], {
  encoding: 'utf8',
  windowsHide: true,
});
let pages;
try {
  pages = JSON.parse(result.stdout);
} catch {
  throw new Error('Cannot verify Pages settings. Check GitHub CLI access before pushing.');
}
if (result.status !== 0 && pages.status !== '404')
  throw new Error('Cannot verify Pages settings. No push is authorized by this check.');
if (result.status === 0 && pages.build_type !== 'workflow')
  throw new Error('Pages publishes a branch directly. Switch its source to GitHub Actions before pushing.');
process.stdout.write('Pages has no direct branch publishing source. No deployment was requested.\n');

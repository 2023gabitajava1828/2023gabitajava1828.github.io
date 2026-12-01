# Static build and eventual GitHub Pages release

## Current permission boundary

This checkout is development code in the public repository `mafia-play/mafia-play.github.io`. `quality/release-manifest.json` has `publicReleaseAllowed: false`. GitHub automatically deployed the initial source push from `main`; that deployment was unpublished, and the source was changed to GitHub Actions. The incident and recovery are recorded in `quality/continuation-2026-12-01.md`. A successful build or a locally viewable application does not satisfy the public-release conditions.

Before every push, run `npm run check:pages-source` and inspect the remote workflows. The user requires local verification only, with no GitHub CI budget. No workflow is committed. Do not restore direct branch publishing while the release gate is incomplete. A 404 before a repository's first push did not prevent automatic organization-site publication, so verify settings again after each push.

## Build contract

Run `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, `npm run check:assets` and `npm run check:themes` from the project root. The pinned lockfile is part of the source deliverable. All runtime JS, fonts, icons, notices, bundled research and help are local files in `dist/`. Node and npm are development tools, not requirements on a player's device.

`vite.config.ts` uses relative asset URLs. Navigation uses hash routes, so a game route does not require a backend rewrite rule. The manifest, service-worker scope and storage database name derive from the project path. Workspaces in two projects on the same origin remain a logical separation; they are not independent security principals.

`public/.nojekyll` is a deployment control file. It is carried to the static output but excluded from the required offline asset list. Third-party notices are copied unmodified from the installed packages before the build; the font does not call an online provider.

The offline manifest pins each required file by SHA-256. A partial or corrupt install does not receive a readiness marker. A prepared update waits instead of forcing activation during a game. The user is instructed to save, back up, close all app tabs and reopen when an update is waiting. Older completed asset caches are retained for documents still referring to their hashed chunks. This policy needs the release update-matrix tests before public distribution.

## Required pre-publication verification

1. Complete every essential feature and close the exact scenario/version commitments.
2. Run the automated and human/device acceptance matrix against the frozen source and built output. Record actual evidence, not only commands intended to run.
3. Check a project subdirectory such as `/mafia/`: load the entry point, reload a hash game route, activate the scoped worker, enter offline mode, load every lazily split page and the rules Worker, and restore a backup. Passing only the domain root does not close `github-pages-path`.
4. Verify that the final archive contains no synthetic browser workspace, passphrase, development credential or test-only responsive harness.
5. Run `npm run check:release`. Every pre-publication gate must pass; this command never publishes.
6. Only then add a Pages deployment job that depends on the real release gate. The selected repository is `mafia-play/mafia-play.github.io`, and its publication path is the root of `https://mafia-play.github.io/`. Keep the separate subdirectory acceptance test.
7. On the actual HTTPS URL, perform the final installation, base-path, update and offline checks. Record `github-pages-url`, then run `npm run check:release -- --post-publish`.

Do not publish the internal static checkpoint to satisfy a failed gate. The public release must include all approved essentials. Browser storage deletion, future browser changes and the continued availability of the external host remain real limitations; a downloadable source/build archive and independent backups support recovery without claiming indefinite hosting guarantees.

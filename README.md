# Mafia Play

I am building Mafia Play (مافیابازی) to run an in-person Mafia game from role allocation to the final result. I want the moderator to keep games, rules and backups on their own device. The application uses React, TypeScript and IndexedDB, with Persian and English interfaces and a static build for offline use after preparation.

Development continues in [mafia-play/mafia-play.github.io](https://github.com/mafia-play/mafia-play.github.io). The intended site is [mafia-play.github.io](https://mafia-play.github.io/), but Pages is disabled until the release checks pass. A public code commit does not mean the application is ready for public play. Required engine behavior, scenario editions and device acceptance still have open work in `handoff/REMAINING_WORK.fa.md` and `docs/open-issues.md`.

The archive was imported as a new history because the destination repository had no refs. Its original recorded commit remains in `handoff/ORIGIN.json` as provenance. Start with `START_HERE.fa.md` and `CODEX_CONTINUE_PROMPT.fa.md`; current work is recorded in `docs/progress.md` and `quality/continuation-2026-12-01.md`.

## Run locally

Use Node 24 LTS for local development and verification. GitHub CI is not used. The folder containing this file and `package.json` is the repository root.

GitHub Actions is disabled for this repository, and no build or deployment workflow is installed. Before pushing, run `npm run check:pages-source` and verify that Actions remains disabled. The final hosting address is the domain root, not a project subdirectory. It stays unavailable until the release conditions pass.

```sh
npm ci
npm run dev
```

For verification and a preview of the static output:

```sh
npm run typecheck
npm test
npm run build
npm run check:assets
npm run check:themes
npm run preview
```

`dist/` is the site artifact. Users of that build do not need Node, an account or a server process. Local testing needs HTTP; opening an HTML file directly does not test the PWA. Fonts, icons, workers and required assets are bundled locally. `npm run check:release` checks the release evidence and does not publish anything. It is expected to refuse an incomplete release.

## Games and rules

Games, groups, favorite compositions, scenario versions and history stay in the selected browser profile. Existing games keep their own ruleset snapshot when the catalog changes. Imported scenario files contain bounded data, never executable rules or scripts.

The descriptive research catalog has 30 scenario records and 202 role/version records. These records are research, not 30 certified automatic scenarios. Unresolved rules stay unresolved, and the current built-in playable catalog is empty. Personal definitions and explicitly manual games remain available. Scenario sources and stable question numbers are in `research/`; engine, storage, worker and statistics contracts are in `docs/`.

## Keep a backup

Export an independent backup before moving browsers, devices or hosts. Data belongs to the browser origin, and the operational database name also depends on the base path. Games from localhost or an older host do not appear automatically on the final domain. Import first stages and validates a backup, then restores it into a new workspace.

Optional workspace encryption keeps the key in active memory. A plain workspace is a way to organize games, not a separate user account. Browser eviction, profile deletion and a forgotten encryption passphrase cannot be repaired by a server backup. No central server copy exists.

The visible brand does not change `mafia-platform:` database names, `mafia-platform-local` encryption identifiers, existing preference keys, backup contracts or the installed PWA identity. A compatibility change needs an explicit migration and recovery tests.

The encrypted fixture in `tests/fixtures/` contains synthetic test data. Its documented passphrase is a test constant. It is not part of the site build.

Original artwork and local fonts are documented in `docs/asset-provenance.md`. The build generates the original dependency notices into `public/licenses/`; those generated files are not committed. No license for the project code has been selected, and public visibility does not choose one.

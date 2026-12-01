# Loading recovery and concise catalog review

Date: 2026-11-23. Internal checkout; no public deployment.

## Observed incident and changes

- `sites-preview status` reported that the managed preview was stopped. It was restarted at `http://127.0.0.1:4173/` using the supported preview launcher. A stopped temporary preview is not evidence of a production application exception.
- The initial HTML previously had an empty root. A small static loading message, reload link and JavaScript-disabled explanation now remain visible until React starts. There is no new timeout, dependency or automatic storage cleanup.
- A failed lazy route now offers a direct full reload and a return to the games dashboard. This avoids depending on a second lazy-loaded page to recover from a missing chunk. The route-error change was code-reviewed and built; a separate route-error injection was not performed.
- Scenario cards show the number of documented role types, with a short message when that count is unavailable. Detailed compositions, sources and disagreements remain in the rule view. The questions panel has shorter helper text. No support level or rule was changed.

## Current-build browser observations

The prepared desktop Chromium profile loaded entry `./assets/index-DEEnXbOw.js`, corresponding to offline build `8035aeacb27fffb761cf`.

1. The dashboard rendered and the New game action opened the setup heading and form.
2. The scenarios route rendered its simpler cards. The initial cards no longer displayed raw composition/source strings.
3. Searching for Dadestan opened its complete details, nine role types, source boundaries and twenty unresolved questions. The retired standalone Panahban record was not reintroduced.
4. A temporary copy of the built HTML intentionally referenced a nonexistent module. The loading explanation and reload link remained visible. Activating the link reloaded the same explanation. This verifies the static fallback, not recovery from every network failure. The temporary page was closed and removed from `dist/` before packaging.
5. A normal reload of the current dashboard retained the newly created empty collection and rendered the current entry again. No synthetic game, player group or custom scenario was created. The useful dashboard tab was left available for review.

## Unresolved prepared-profile observation

An older tab was still running `index-BinK95KP.js`, showed a missing brand image and reported `DATABASE_CLOSED`. Its existing reload control loaded the current entry. The previously displayed collection was then absent, and the first-collection screen appeared. The cause of that absence has not been established.

Read-only code review found no database deletion in build, startup or service-worker updates. The worker manages static CacheStorage; the database version remains 2. Closing a database connection clears in-memory sessions, not stored rows. Explicit reset requires the Settings reset flow. Vitest runs in Node with synthetic IndexedDB or storage mocks and cannot erase the live browser database. A historical manual cleanup of synthetic QA data is documented separately, but does not prove the cause of this observation.

No browser storage reset, cache purge, schema migration or speculative storage rewrite was used here. A default empty collection was created through the normal UI and survived the subsequent reload. The user's exact URL, browser/device, error appearance and whether existing games are still visible are requested in question 178. This remains a data-continuity uncertainty, not a claimed fix or certification.

## Automated evidence

- `npm run build`: passed, including TypeScript. See `quality/test-runs/recovery-build.log`.
- `npm test -- --reporter=default --reporter=json --outputFile=quality/test-runs/recovery-vitest.json`: 446 tests passed, 0 failed, in 43 files. See the JSON and adjacent log.
- `npm run check:assets`: passed after the temporary browser fault page was removed. See `quality/test-runs/recovery-assets.log`.
- Offline manifest: 40 essential local assets, 2,727,212 bytes. Existing chunk-size warning remains.
- Research data and frozen baseline were not edited. The numbered questionnaire preserves all 169 unresolved IDs, adds eight shared gap prompts and one loading-incident prompt. Its companion JSON retains the exact answer-number mapping.

## Limits

This pass verifies the requested loading paths and concise copy changes in one prepared desktop browser. It does not repeat the earlier offline matrix, certify physical mobile devices or WCAG conformance, settle unknown scenario rules, or complete the public release gate. Existing release blockers remain explicit. The temporary preview is not the final GitHub Pages deployment.

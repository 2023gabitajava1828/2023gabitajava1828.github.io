# Continuation checks, 2026-12-01

The source archive had no Git directory. The existing destination was checked through Git and the authenticated GitHub API: no refs, zero repository size, no branch rulesets, no Actions workflows and no configured Pages site (Pages API returned 404). The account had push and administration access. Initial source commit `7f1b148` was pushed to `main`; the archived origin SHA remains provenance, not reconstructed history.

Before the initial commit, source was scanned for credential patterns, personal contacts and password assignments. Matches outside generated dependency notices were synthetic test values with documented provenance. Generated license notices remain unmodified build outputs in ignored `public/licenses/`; the build recreates them from pinned dependencies. No user games, private backups or credentials were added.

The fresh baseline passed `npm ci` (zero audit vulnerabilities), 446 tests in 43 files, the TypeScript/production build, 40 local asset/hash checks and 300 theme-token contrast checks. Build ID: `8035aeacb27fffb761cf`. Node 25.9.0 produced a Vitest engine-range warning; supported Node 24.23.0 is available for subsequent local validation. The bundle-size warning remains open.

The visible brand now uses مافیابازی in Persian and Mafia Play in English, including the startup page, document title, app shell, workspace gate, public view, guide and manifest. Existing database names, AAD, backup format, preference keys, PWA ID, scope and cache namespace are unchanged.

After the first push GitHub automatically configured a legacy Pages source on `main` and deployed commit `7f1b148`. This was discovered before the brand push, but that push was mistakenly allowed to continue. Run `46727714215` for the second push was cancelled. Deleting Pages returned 422 for this organization-site repository. The source was changed to `workflow`, and the published deployment was removed using the signed-in browser's Unpublish site control. The settings page showed “GitHub Pages unpublished.” A fresh HTTPS HEAD request returned 404. Disabling GitHub's dynamic Pages workflow also returned 422; it is no longer the configured publishing source.

The initial CI workflow had read permissions only and passed before the user clarified that GitHub CI must not be used because of budget. That workflow is now removed; all subsequent verification runs locally. `npm run check:pages-source` refuses a direct branch source; run it and inspect remote workflows before every push. The build continues to generate unmodified license notices from the lockfile.

Baseline tests do not establish physical-device acceptance, source-rule correctness, cold offline behavior or the cause of the historical missing-workspace observation. Public release remains blocked.

## Final result correction

The finished-game view now offers a reasoned final-result correction. The append-only event preserves the prior outcome, updates the public winner allowlist and statistics, and seals Undo after publication. Its reason and prior private result stay out of the public projection. Archived games require unarchiving first. Old snapshots and event serialization remain compatible.

On Node 24.23.0, all 467 tests in 45 files and TypeScript passed after integration. Independent tests cover replay tampering, invalid references/lifecycle, failed saves, correction reason retention, winner/cancellation changes and unchanged original finish duration. `check:release` still exits 1 with the actual incomplete feature and acceptance gates. GitHub CI run `46728567602` passed for the preceding CI commit. Browser acceptance of the new form remains open.

## Favorite compositions

Groups now opens the selected favorite in its own persisted setup draft. Setup retains the exact scenario version, counts and source revision, and offers updating that same favorite or saving a new copy. Missing versions block game creation. A newer/deleted source preserves local edits and prevents an old-revision overwrite; replacing the draft with the stored version requires an explicit action. Failed durable saves keep the text and revision.

The 25 targeted setup/navigation tests passed on Node 24.23.0, including four new cases for selected-favorite routing, revision conflicts, failed saves and missing scenario versions. This is hook/adapter coverage, not a real-browser multi-tab acceptance claim.

## Notice language

Existing notices retain their bilingual text or engine codes and render in the current language. Late storage callbacks also use the current language. Switching language leaves the session and database connection intact. All 15 provider integration tests and TypeScript passed on Node 24.23.0; the two new tests cover retained notices and a late closed-connection callback without exposing the original private exception text.

## Source review and offline answers

Both review ledgers cover all 178 original numbers and stable question IDs. Their current states are 17 verified within an explicit source profile, 110 partial, 30 unresolved and 21 version-dependent. These states do not certify complete scenarios. The ledgers contain 90 source records, including repeated publishers, overlapping sources and inaccessible leads; that is not a count of independent verified sources. Actual caption text was reviewed for 11 videos in the first group and relevant excerpts from six in the second group. No continuous full-video viewing is claimed. Twelve pages of primary Looney and Bezier PDFs were visually inspected outside the repository; the ledgers retain their hashes and source locators.

The offline question cards now show the fresh scoped answer, profile, remaining issue and evidence links/locators. Historical text stays in a separate disclosure. The complete export includes all 178 reviews, including shared questions and the unresolved historical loading report. Scenario exports include only related review evidence. No baseline record, scenario support level or release commitment was promoted.

On Node 24.23.0, 23 catalog review tests passed, including independent numbering/source closure checks, escaped markup and collapsed-content checks. The combined catalog/guard/legacy compatibility selection passed 68 tests. TypeScript also passed. Failed caption access and unidentified personal sources remain explicit in the ledgers.

## Local data diagnostics

Workspace entry and storage settings now offer read-only recovery details: current origin/base path, unchanged database name and the storage version configured by this build. Query parameters and hash-route content are excluded. The helper reproduces the original `new URL('.', href).pathname` database naming, including encoded subdirectories. It does not move, delete or reset data.

The 38 relevant location/provider/migration/repository tests and TypeScript passed on Node 24.23.0. Root routes, subdirectories, encoded paths and distinct localhost ports have explicit compatibility expectations. These checks do not establish the cause of the historical `DATABASE_CLOSED` observation or prove that the user's old workspace was deleted. That incident remains open pending its original URL/profile/device evidence or a matching reproduction.

## Phase protection and blocking

The engine and Builder now support explicit `phase-protection.v1` and `phase-block.v1`. Protection declares effect kinds, one-effect/all-effects capacity, phase duration and queued stacking. Blocking declares all or named abilities. Both apply only to later steps in the declared sequential order; resource spending and source death have explicit contract semantics. The Builder writes the required capability when the user edits these effects. No named scenario was promoted to automatic support.

Independent review found two invalid-snapshot acceptances: relabelling a blocked act as a pass, and moving a later shield ahead of an earlier attack. Both were fixed and retained as regressions. Canonical intent/effect/recipient ordering and guard proof links are now checked. The independent retest passed 97 existing/probe tests. The integration run on Node 24.23.0 passed 199 tests in 14 files, including domain, Builder, legacy fixture, repository and domain-storage cases; TypeScript passed. Validators were regenerated explicitly.

Redirects, deferred effects, transfers, simultaneous resolution, shared-ability actor ordering and source-pinned scenario acceptance remain open. This feature is a declared custom-engine operation, not a claim that every Mafia protection or blocking variant behaves this way.

## Browser favorite conflict recovery

Real Chromium tabs on `http://127.0.0.1:5173/` used a newly created synthetic collection. A favorite created in Setup appeared in Groups and opened its exact saved selection. Switching language translated the still-visible success notice without losing the collection. A second tab saved a newer favorite while the first retained its edited name and disabled the stale update button.

The first recovery attempt exposed an actual bug: selecting the stored favorite did not refresh the draft's own CAS revision. The fix explicitly reloads that revision before applying the chosen stored favorite and offers a separate stored-draft recovery action. Repeating the two-tab sequence retained the first edit, blocked the stale save, and then restored an editable form after explicit replacement. A browser refresh retained the recovered name and allowed game creation. The 20 setup/draft tests passed; the later complete local run passed 571 tests in 50 files. Base manual-scenario names also render correctly in Groups.

## Optional compressed backups

Backup version 2 adds local gzip before optional AES-GCM. Compression metadata is bound to checksum or AAD. The default writer remains version 1, its independent fixture still reads, and database identifiers and record encryption are unchanged. Version 2 keeps the 64 MiB file/uncompressed budget, bounded ratio, deadline and cancellation. It uses native streams without a network decoder. The producer emits one stream; bounded concatenated streams may be accepted by some native decoders. The contract records that portability limit explicitly.

The storage selection passed 88 tests, including a roughly 55 MB single-game journal that exceeds the encrypted version 1 envelope budget but round-trips in both version 2 modes. Coverage includes incorrect passwords, metadata authentication, malformed gzip and JSON, bounds, reset, abort and quota rollback. Three interface tests cover explicit compression, unmount cancellation and temporary-session disposal without locking other tabs. An independent reviewer passed 43 retained/probe tests for late downloads, late tokens and temporary unlock cleanup. The later combined backup/voting/protocol selection passed 79 tests in six files on Node 24.23.0. These are local tests; real-browser restore, offline decoding and target-device memory remain release checks.

## Backup retry feedback

The real browser file flow exposed stale feedback: a wrong-passphrase alert stayed visible beside a later successful file check. Starting a new backup operation now clears that earlier notice. A fourth interface test retries a rejected stage and confirms successful staging without another error report. Restored collection labels also include a separated localized suffix. The four backup interface tests passed locally. No source collection was overwritten.

## Versioned voting review

Capability `phase-voting.v1` adds explicit staged single-target ballots, selector timing, denominator and rational threshold choices, bounded ties, inherited candidates and an optional final elimination. Commands remain append-only and use repository CAS. The public board receives only declared public candidates and a closed aggregate, never individual choices or private eligibility filters. Legacy phases retain their original manual tally behavior. Action and voting phases remain separate.

The moderator interface supports opening, editing/removing ballots and closing each stage. The Builder exposes every policy field and only declares the capability after an explicit edit. Reordering retains authored data. Independent review found incremental-repair traps in mixed imported definitions and a real DraftQueue conflict on incomplete voting edits; both were corrected with regressions. The draft validator checks a bounded temporary shape without changing the stored values, while scenario publication and package import/export still validate the original strict definition.

Independent domain/protocol probes also checked stopped games, all twenty permitted rounds, exhausted ties and closing eligibility with no candidates left. Reported stale public-view and round/status wording failures were corrected. No named scenario was promoted, and this review does not complete F08 or the release gate.

The final independent Builder selection passed 72 retained/probe tests, and the complete local suite passed 643 tests in 55 files on Node 24.23.0. A browser-discovered stale incomplete-vote notice now clears when a new command starts. Its provider regression uses real command evaluation, verifies a successful retry and confirms that a new storage conflict still appears. Production build `877fca2b86aa5ea9ae99` passed TypeScript, 42 asset/hash checks and 300 theme-token contrast checks. Its essential files total 3,143,273 bytes. The large catalog chunk warning remains.

## Browser restore and offline checks

All browser data in this check was synthetic and created for local verification. No user collection was deleted or reset. On the earlier frozen build, an encrypted compressed file was downloaded, rejected with the wrong passphrase, staged with the correct passphrase and restored into a new encrypted collection. The restored manual game retained its corrected draw, all five events and a verified replay. Statistics counted one result and the original 2 min 50 s duration. The updated build then confirmed that retrying the file check removes the old error. Restored labels now separate the translated suffix.

The imported synthetic voting package was edited through the real Builder. Empty explicit team filters, a blank stage ID and round limit 21 prevented publishing, remained editable, and survived refresh exactly. Repairing the fields allowed saving version 1.0.1. A four-player game pinned that version. Closing before every required ballot was refused. A 2:2 first-round tie offered only the tied candidates for round two. The public page showed candidate names and aggregate counts with no private role markers, reasons or ballot selectors in its DOM.

For the final offline run, the browser reported a prepared waiting update. Every app/public tab was closed. The preview process was stopped; an independent HTTP request to port 5173 failed before the run and again after it. A fresh tab reopened the paused game from the prepared shell, with entry script `index-Bn5eaewj.js`, matching the final build. Offline resume, ballot removal/re-entry and second-round closure succeeded. The final 2:2 tie exhausted the two-round limit, showed round two without offering a third, and replay verified all 19 game events.

An unencrypted version 1 file staged and restored offline without overwriting its source. A new encrypted version 2 export then contained three workspaces, four games, 16 saved records and 34 events. Its envelope was 17,052 bytes (gzip 12,498 bytes, decoded 229,637 bytes); SHA-256 `1d760be763228741ddab241da5b0ff8ad6c1a59f4dfd588a1b9de54d16d63da5`. Leaving the panel during an in-flight restore cancelled it; after refresh, only the three original collections remained. A retry completed into three new encrypted collections. The recovered voting game kept its round-two result and verified 19-event replay.

The actual downloaded version 2 file was also decrypted and decoded in Node 24. All four complete journals replayed successfully, including the voting game's exact scenario version 1.0.1 and round two. The offline research download contained all 178 current reviews; its separate historical question array retains the original 177-record catalog ledger.

With the host still stopped, the main Games, Scenarios, Roles, Builder, Groups, Statistics, Learn and Settings sections opened. The complete 178-question research export downloaded locally. The public board also opened in a fresh offline tab. Persian RTL at an emulated 390 by 844 viewport had no horizontal document overflow; the viewport override was reset afterward. The final offline check still reported all 42 essential files ready. Screenshots were inspected during the run. The local preview was restarted after verification.

These checks cover a prepared Chromium browser in the same running browser process and small real UI files. They do not certify Android/iOS hardware, a cold operating-system/browser process, cache eviction, interrupted installation in a real browser, a subdirectory deployment, large-file mobile memory, screen readers or human moderator studies. Source-link and video playback still require connectivity. Those release checks remain pending.

## Hosting and CI

GitHub Actions repository permissions were explicitly set to `enabled: false`. No workflow file was added or run. Pages remains on the non-branch `workflow` source with no publishing workflow. The intended root URL remains `https://mafia-play.github.io/`; its live HTTP response was 404 while unpublished. `check:release` correctly refused this build: the catalog commitment and required feature/device/human gates are incomplete. No public deployment was requested by the verification commands.

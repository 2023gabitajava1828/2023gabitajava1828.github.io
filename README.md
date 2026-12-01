# Mafia Platform

## Portable handoff, 2026-12-01

Start with `START_HERE.fa.md`. The full continuation brief is `CODEX_CONTINUE_PROMPT.fa.md`; the complete F01-F30 implementation and acceptance backlog is `handoff/REMAINING_WORK.fa.md`. Fresh installation, build, all 446 tests and asset/theme checks passed during packaging; see `handoff/VERIFICATION.md`. Public release remains blocked. `npm run dev` now starts the actual Vite development server; `npm run preview` serves the built output. The archive includes source and `dist/`, with the original research documents beside the code folder. It does not contain Git history or a configured remote.

The selected organization is `mafia-play`. The existing public destination repository is [mafia-play/mafia-play.github.io](https://github.com/mafia-play/mafia-play.github.io), verified on 2026-12-01. Its intended Pages root is `https://mafia-play.github.io/`, conditional on the release gates. The English brand is **Mafia Play**, with **مافیابازی** proposed for Persian. This documentation revision does not implement the visible rebrand or publish the app. Preserve database names, encryption AAD, storage keys and stable data identifiers when implementing that rebrand. See `handoff/NAMING.fa.md`.

Implementation of the approved offline, browser-local Mafia moderator platform. Persian and English UI. Static GitHub Pages is the final hosting target. No backend, central database, account, paid API, CDN or required external runtime service.

## Status

Architecture decisions were approved on 2026-11-23. This checkpoint contains the working application, modular domain and storage layers, import schemas, local assets, research records and reproducible tests. Release preparation continues; `quality/release-manifest.json` still blocks public publication because required functionality, scenario commitments and acceptance evidence remain incomplete. Removing development labels from the interface does not change those criteria.

The current checkpoint continues the research register and refines the shipped interface. The standalone Panahban discovery record has been retired in favor of Dadestan following the user's clarification, while Dadestan's Guardian role is preserved. Each catalog entry can show its reviewed questions, source disagreements and incomplete fields. Users can download the complete register or a single scenario's references without a network connection. These exports are descriptive research, not executable scenario packages.

The role-art collection contains **128 original local SVG illustrations**. Twenty-five existing drawings were refined, including every Dadestan identity. Exact mapping covers all **202 research role/version records** without a generic-card fallback. Twenty-nine scenario/family records now use relevant original cover symbols; the unresolved Coolly identity retains a search symbol. A searchable artwork chooser remains available in the scenario builder. Artwork is mounted only in permitted role views; concealed seats and public views retain their existing privacy contract. Illustration coverage does not certify scenario rules or automatic execution.

The final automated checkpoint passed **446 tests in 43 files**. Type checking and the production build passed. Build `8035aeacb27fffb761cf` contains **40 essential local files totaling 2,727,212 bytes**. Asset/hash validation passed. All 300 theme-token contrast checks passed, with a lowest text-token ratio of 5.041:1. The build retains its chunk-size warning. The descriptive catalog is a deferred route and does not introduce an external runtime dependency.

The latest build, full-suite and asset records use the `quality/test-runs/recovery-` prefix. The loading review is in `quality/loading-recovery-review-2026-11-23.md`. The managed preview was stopped and was restarted. The latest build loaded its dashboard, setup and scenario details; a missing-entry fault check retained a visible reload link. One prepared-profile collection was absent after an old connection closed; that cause remains unverified. No database reset or schema change was added. Earlier research records use the `quality/test-runs/research-` prefix. Current browser, data and build evidence is in `quality/scenario-research-review-2026-11-23.md` and `quality/scenario-research-evidence-2026-11-23.json`. The preceding research build was reloaded and its rule exports used with the preview server stopped. The narrow-layout check used a 390-pixel iframe on the preceding build, which differs only in export-source filtering. These are prepared-profile desktop observations, not physical-device, full offline-matrix or WCAG conformance certification. Earlier evidence retains its original scope.

The descriptive catalog contains **30 scenario records, 202 role/version records and 199 source records**. The source count includes user statements, project-owned art evidence and search logs, not 199 independent publishers. The current review has **177 explicit questions: 8 resolved within a stated source, 127 open, 23 conflicting and 19 requiring an edition choice**. All 169 unresolved questions remain visible. An additional field inventory identifies 616 missing and 221 partial locations; these are data locations, not independent rules or extra questions. Twenty-four search-log entries document the search scope and limits.

Dadestan remains based on the user's transcription of 11 CLUB LAHIJAN slides, with nine role types for ten players. A secondary Dadestan guide and a publisher-video identity lead have been recorded separately. Their relationship to the slide edition is unverified. In particular, the Destroyer's delayed exit differs between accounts and was not silently reconciled. The original slide images, publication URL and official edition/date remain unavailable. No research record has been promoted to automatic execution, and no final release commitment has been added.

## Documents

- `docs/approved-decisions.md`: authorization and approved constraints.
- `docs/implementation-plan.md`: phases, dependencies and acceptance criteria.
- `docs/engine-contract.md`: pure domain/state and rules semantics.
- `docs/storage-contract.md`: local transactions, workspaces and backup security.
- `docs/worker-contract.md`: bounded background computation and context cancellation.
- `docs/statistics-contract.md`: event-derived duration, identity and outcome semantics.
- `docs/open-issues.md`: unresolved implementation and release blockers.
- `docs/github-pages-release.md`: build contract and conditional future release procedure.
- `docs/asset-provenance.md`: local art/font provenance and bundled notices.
- `docs/icon-system.md`: original role-art inventory, exact mapping, chooser and disclosure rules.
- `research/baseline/provenance.json`: exact prior report/register identity and hashes.
- `research/scenario-questions.generated.md`: all reviewed questions, remaining field gaps, source register and search log.
- `research/updates/`: validated, source-attributed revisions applied without altering the frozen baseline.
- `research/user-questionnaire-2026-11-23.md`: every unresolved question in numbered Persian for user answers, with a stable companion mapping.

## Development

Requires Node 24 or a compatible newer LTS release only for building/testing.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run check:assets
npm run check:themes
npm run preview
```

The deployable artifact is `dist/`, not a Node server. Use a secure HTTP origin for PWA tests. Direct `file://` opening is not an equivalent PWA test. No deployment workflow is enabled while release gates are pending.

The build regenerates the descriptive research catalog and question report from the unchanged `research/baseline/`, versioned `research/additions/` and `research/updates/`. The merger validates IDs, sources, field indices and support boundaries, and preserves a sourced retirement alias. Research additions are not executable scenario imports and never populate the project's playable built-ins. Display copies avoid U+2014 punctuation; frozen source evidence is preserved.

`npm run check:release` remains blocked for this checkpoint. It checks the required feature, validation and scenario commitments; it does not deploy. A local preview or a static ZIP is not authorization to publish before those gates pass.

The encrypted browser-export fixture under `tests/fixtures/` contains synthetic QA data only. Its documented passphrase is a test constant, not a user credential. It is not included in the static application output.

## Privacy

Game data belongs to the browser profile/origin. Plain workspaces are organizational boundaries. Optional encryption protects locked data, not a compromised active device. Export an independent backup: browser persistence is not guaranteed.

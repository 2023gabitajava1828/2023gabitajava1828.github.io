# Mafia Platform engineering instructions

Read docs/approved-decisions.md and docs/implementation-plan.md before changes.

For the 2026-12-01 handoff, read START_HERE.fa.md and handoff/REMAINING_WORK.fa.md first. Use CODEX_CONTINUE_PROMPT.fa.md for the complete continuation brief. Historical evidence keeps its original date and scope; do not treat an old count or limitation as current without checking the code.

The selected destination is the existing public repository mafia-play/mafia-play.github.io, with https://mafia-play.github.io/ as the intended release URL. Do not create another organization or repository. Inspect current refs and access before integrating the snapshot. The English brand is Mafia Play; the proposed Persian brand is مافیابازی. Rebranding must preserve database names, encryption AAD, backup contracts, storage keys and stable identifiers. This handoff documentation revision did not change application branding or perform a push or deployment.

- This is an internal development checkout. Do not deploy or create public hosting while the release gate is incomplete.
- Run verification locally. The user has no GitHub CI budget; do not add, enable or run CI workflows. Keep the Pages source from publishing pushes directly.
- Runtime is static HTML/CSS/JavaScript only. No backend, cloud database, account, paid API, analytics, CDN, remote font or mandatory network dependency.
- All game state is browser-local. Never add real player data, dealt roles, keys, tokens or secrets to source or fixtures.
- Domain rules are pure TypeScript and versioned data. Never infer missing scenario rules or claim automation for untested content.
- Read the engine and storage contracts before their implementations. Change a contract deliberately and keep tests/adapters in agreement.
- Imported files are untrusted bounded data. No executable script, eval, dynamic module, remote schema or active markup from an import.
- Save complete accepted commands atomically with expected revisions. Storage failure is visible; tab notifications are not a concurrency guarantee.
- Maintain Persian RTL and English LTR, keyboard use, non-color status cues and reduced-motion behavior.
- Keep tests meaningful: independent rule expectations, corruption recovery, adversarial import, stale writer and privacy projection tests.
- Record actual test evidence and unresolved work in quality/ and docs/progress.md. A successful build is not an offline, security or human usability certification.
- Root owns integration/package files/UI. Domain and storage owners keep changes in their assigned directories until coordinated.
- Preserve the research baseline and provenance. Source metadata alone never proves an entire rulebook was read.

User approval on 2026-11-23 authorizes specification completion and implementation. Reapproval is only needed for a change to product scope, cost, primary architecture or final commitments.

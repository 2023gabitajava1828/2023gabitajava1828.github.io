# Local statistics and group drafts

Status: internal implementation contract, 2026-11-23. Statistics describe recorded local sessions. They do not certify scenario balance, player skill, source rules, or human presence.

## Journal-derived time

`deriveTimeline(game, events, asOf)` is pure. The caller supplies the complete ordered journal, the expected snapshot, and an explicit ISO timestamp. The creation event supplies its initial state; subsequent events supply `payload.position`. Command names, `phase.number`, `createdAt → updatedAt`, and current role names are not substitutes for recorded positions.

For consecutive journal timestamps `a` and `b`, the interval contributes `b-a` only when the position after the event at `a` has `lifecycle: active`. Setup, pause, finished, and archived intervals contribute nothing. Undo/Redo changes the position from its own event timestamp onward; it does not erase time already spent. For a final active position, the explicit `asOf` closes the open interval. The UI labels this an estimate through its displayed read time.

Closing or suspending the browser without a recorded Pause leaves the lifecycle active, so that interval counts. This is elapsed wall-clock time recorded by the device, not proof that people were playing continuously. Rename, category changes, archive, and unarchive after a finished result do not lengthen active time. Invalid timestamps, a backwards clock, missing positions, an incomplete/gapped journal, or a journal/snapshot head mismatch produce an unknown result, not zero.

## Observed phase identifiers

Counts are **unique phase instance IDs observed anywhere in the accepted journal**. They are neither a count of transitions nor the number of phases remaining on the current Undo branch. Undo does not remove an observed ID; revisit or Redo of the same ID adds nothing. A later new ID counts once even if its phase definition has the same name.

The current engine may reuse `phase:N` after Undo. If one ID was observed under different phase kinds, its day/night/other attribution is ambiguous. The total distinct ID count remains available, while the day/night/other breakdown is unknown and the affected IDs are reported. No first-seen or last-seen kind silently wins. Identical display names never identify phases.

## Results and identities

Only journals whose final position has a non-cancelled outcome and a finished lifecycle (including archived-from-finished) enter result aggregates. Cancelled sessions can still have an observed timeline, but are excluded from win/loss, composition-result and player-result totals.

Team participation is the union of initial teams, final teams, and explicitly declared winning teams. Each team is scoped to scenario ID, version and game mode. A team is a winner only if its ID is in `winnerTeamIds`. In a team result, another participating team is a loser. Multiple declared winning teams each receive one win; shared outcomes are counted separately, not divided into fractions. Draw, no-winner and individual-only results are separate categories, not losses invented for teams. Manual results remain included and counted explicitly.

Player records are keyed by player ID, never name. Two equal names stay separate; the most recently started observed session supplies the display name for a reused ID. `winnerPlayerIds` records **explicit individual wins**. Membership in a final winning team is a separate statistic and does not establish individual eligibility for every scenario. No universal rule is inferred for eliminated players. A player with both markers contributes to both labelled columns, not two invented wins.

## Composition comparisons

The key is scenario ID + exact version + mode + sorted multiset of final journal players' `initialRoleId` values. Player names, seats, current roles and current teams do not determine the initial deck. Unassigned or invalid initial roles make the composition unknown; they are not replaced by current roles. Role/team labels are display metadata only.

Result comparisons show sample count, manual results, active-time total/average, and explicit team-result counts. Games with rule overrides are counted separately as such. Same-key comparisons are descriptive local records; a sample size or win ratio does not establish balance or imply controlled experiments. No balance threshold, significance claim, causal ranking or recommendation is generated.

## Reading and cancellation

Stats reads one game's journal with `readAllGameEvents`, derives a small summary, then releases that journal before reading the next. It does not retain all event arrays in React state. The visible scope includes store, workspace session, snapshot list and reload request. A changed scope or unmount stops further reads and ignores late results/errors. The current storage read cannot necessarily be interrupted, but its result cannot appear in a different workspace. Failures are recorded against the affected game. Aggregates report their successfully read sample and unknown count.

The export contains derived history/aggregate statistics, not private observations, moderator notes, complete event logs or per-player role assignments. It is a statistics document, not a game backup or executable scenario file.

## Durable group form

The active editor selection and each group draft use `useDraft` in the current workspace. Drafts may contain blank names while typing, but final Save still uses the existing group validation and expected revision/CAS. Editing an existing group preserves player IDs. A recovered clean draft can follow a newer saved group; a dirty stale draft must be reviewed and cannot silently overwrite it.

Save disables the form while flushing the draft, saving the final document and settling its updated draft. A successful new-group Save replaces the `new` draft with a fresh group ID. A crash after final Save but before draft reset is detected by the existing group ID: an exact already-saved draft can be reset safely; differing text is retained for explicit review or a new copy. A draft reset failure does not misreport the final group as unsaved. Context/unmount guards prevent late callbacks from clearing or alerting in a new workspace.

## Meaningful checks

Tests cover paused and active intervals, browser-closed active time, finished rename/archive, undo/revisited phase IDs, ambiguous reused IDs, history gaps and invalid clocks, initial-deck grouping despite role changes, duplicate names, manual outcomes, shared team wins, and separation of explicit individual wins from winning-team membership. These are statistics-contract tests, not scenario Golden Tests or usability certification.

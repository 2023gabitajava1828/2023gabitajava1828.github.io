# Rules engine contract

Status: **approved-for-internal-implementation**, 2026-11-23. Root accepted the integration decisions and initial scope. This document does not certify any named real-world scenario or promise automatic support for incomplete rules.

Source requirements: approved research report, sections G/K; privacy and recovery constraints in F/H/J. Owner: rules-engine agent. Implementation ownership after agreement: `src/domain/` and `tests/domain/`. Storage, Web Locks, IndexedDB, UI, graphics, package configuration, deployment and external repositories are outside this ownership.

## 1. Non-negotiable boundaries

The domain is pure TypeScript. It never reads or writes IndexedDB, DOM, network, files, browser globals, system time or random numbers. It accepts a complete state and an explicit command envelope and returns a new state plus an ordered event batch, or a structured refusal. It never mutates input values.

Application adapters supply IDs, timestamps, cryptographic allocation results, persistence and presentation. A successful engine result is **not a durable save**. The storage adapter atomically commits the whole event batch, new snapshot, revision and command receipt before the UI announces success or discloses a new role/result.

There is one meaning of a rule across Beginner, Expert, Distributor, Builder and Public Display. Display preferences and themes do not enter game-rule evaluation.

The engine never uses `eval`, dynamic function construction, runtime module imports, remote schema resolution or imported JavaScript/WASM. Imported rules are bounded data interpreted by a fixed allowlist.

## 2. Identity and version model

Identifiers are opaque stable strings. Labels are display text, never lookup keys. All IDs are unique in their namespace. Object-path strings and user-provided property access expressions are prohibited.

| Entity               | Purpose                                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------- |
| `ScenarioDefinition` | A complete immutable ruleset version, including phases, roles, teams, effects, win checkpoints and provenance. |
| `RoleDefinition`     | Rules for one role version in its owning ruleset. Same-name roles may be distinct.                             |
| `RoleInstance`       | A role assigned to a player, with its ability resources and per-game history.                                  |
| `PlayerState`        | Person identity, initial/current role and team, life status, rights, and conditions.                           |
| `Seat`               | Position and ordering, independent from player identity.                                                       |
| `CardState`          | Physical/logical card identity and current holder, when a scenario uses cards.                                 |
| `Observation`        | What a player learned at a particular moment; not an alias for the current underlying state.                   |
| `PhaseDefinition`    | Named phase with legal transitions, wake/collection steps and resolution semantics.                            |
| `ActionIntent`       | Declared action and targets before resolution.                                                                 |
| `ResolvedEffect`     | An effect result, reasons, rule references and disclosure policy.                                              |
| `GameEvent`          | Authoritative append-only record emitted by a successful command.                                              |
| `GameState`          | Snapshot with all effective rules and current domain state, excluding the external event log.                  |

`ScenarioDefinition` contains `schemaVersion`, `familyId`, `id`, `version`, `engineContract`, `requiredCapabilities`, and an immutable content identifier supplied/verified by the import/build adapter. `GameState` embeds the effective scenario, its exact role definitions, custom overrides and contract version. Updating or deleting a catalogue entry cannot change an existing game.

Three versions stay separate: file schema version, scenario-rule version and engine-semantics contract version. A compatible JSON schema alone does not prove compatible execution semantics. Unknown contracts are refused for automatic execution.

The product has no assumption that all scenarios alternate day/night, that every game has only two teams, or that role, team, card, life status, voting rights and winning eligibility are the same thing.

## 3. State and lifecycle

Lifecycle: `setup`, `active`, `paused`, `finished`, `archived`. The phase is a separately identified instance of a scenario phase; it is not a lifecycle status. Pausing stores the prior active lifecycle and does not alter the phase or consume abilities.

`GameState` includes:

- `id`, `schemaVersion`, `engineContract`, `revision`, `lastSequence`, `createdAt`, `updatedAt`;
- frozen `scenario`, selected `mode: standard | custom | distributor`, explicit `overrides`;
- players, seats, cards where applicable, role instances and team definitions;
- `lifecycle`, current phase instance, round/cycle counter where defined;
- pending action intents, resolved/announced phase results, active conditions, consumable resources and observations;
- a disclosure ledger, unresolved rulings, explicit outcome, moderator notes with visibility;
- undo/redo eligibility metadata referencing persisted command/checkpoint identifiers.

Life status is explicit (`alive`, `eliminated`, or additional allowlisted scenario states); rights such as `maySpeak`, `mayVote`, `mayAct`, and `mayBeTargeted` are separate. Current team and personal win affiliation may differ. Validation refuses a preset whose declared mechanics cannot be represented by the current contract.

No global numerical player maximum is treated as a game rule. UI/reference performance is tested through 100 players, while import/processing resource ceilings are separately documented safety limits. Standard mode enforces the exact selected preset; Custom mode requires explicit versions and overrides and does not inherit an unearned official label.

## 4. Command envelope, event batch and revision

Every command envelope contains:

- `gameId`, `commandId`, `expectedRevision`;
- `at`: a caller-supplied timestamp recorded as data, never implicitly sampled by the domain;
- `actor`: local moderator/system action attribution, not authentication;
- a discriminated `command` payload.

One accepted command advances the revision exactly once. It may emit multiple events. Each event records the command ID, game ID, new command revision, zero-based index within the batch, event type, payload, visibility and relevant rule references. The batch is ordered and all-or-nothing. Event identifiers are deterministic from command ID and index or are explicitly supplied. No partial result from a refused command mutates state.

Revision mismatch yields `STALE_REVISION` and no events. Storage is responsible for global command-ID uniqueness and durable idempotency receipts. A retry of a previously committed command must return its receipt instead of re-executing. Domain validation remains useful but is not a replacement for the storage adapter's revision compare-and-swap **inside the write transaction**. Workspace identity is a storage namespace, not part of the game payload, so a backup can be restored into a new workspace without rewriting domain state. Events carry a contiguous global `sequence`, shared command `revision` and zero-based batch `index`; the snapshot records `lastSequence`. Domain creation uses base revision 0; the adapter maps creation to storage `expectedRevision: null`, and existing commits use the actual positive revision. `commitId` is the command ID.

The event log is stored alongside snapshots, not recursively inside `GameState`. This avoids unbounded snapshot nesting. Storage may group/index events differently, but cannot reorder an accepted batch.

## 5. Proposed public TypeScript API

These are signatures for agreement, not a claim that the implementation already exists.

```ts
export type GameId = string;
export type PlayerId = string;
export type ScenarioId = string;
export type Revision = number;

export interface EngineIssue {
  readonly code: string;
  readonly severity: 'error' | 'warning' | 'needs-ruling';
  readonly messageKey: string;
  readonly params?: Readonly<Record<string, string | number | boolean>>;
  readonly path?: readonly (string | number)[];
  readonly ruleRefs?: readonly string[];
}

export type EngineResult =
  | {
      readonly status: 'accepted';
      readonly baseRevision: Revision;
      readonly nextRevision: Revision;
      readonly nextState: GameState;
      readonly events: readonly GameEvent[];
      readonly warnings: readonly EngineIssue[];
    }
  | {
      readonly status: 'rejected';
      readonly issues: readonly EngineIssue[];
    }
  | {
      readonly status: 'needs-ruling';
      readonly issues: readonly EngineIssue[];
      readonly preview?: ResolutionPreview;
    };

export interface CommandEnvelope {
  readonly gameId: GameId;
  readonly commandId: string;
  readonly expectedRevision: Revision;
  readonly at: string;
  readonly actor: { readonly kind: 'moderator' | 'system'; readonly id?: string };
  readonly command: GameCommand;
}

export function createGame(input: CreateGameInput): EngineResult;
export function executeCommand(state: GameState, envelope: CommandEnvelope): EngineResult;
export function validateScenario(input: unknown): ScenarioValidationResult;
export function validateSetup(scenario: ScenarioDefinition, input: unknown): ValidationResult;
export function validateGameState(input: unknown): ValidationResult;
export function validateTarget(
  state: GameState,
  intent: ActionIntent,
  stage: 'submission' | 'resolution',
): ValidationResult;
export function resolvePhasePreview(state: GameState): ResolutionPreview;
export function evaluateWin(state: GameState, checkpoint: WinCheckpoint): WinEvaluation;
export function replayGame(base: GameState | null, events: readonly GameEvent[]): ReplayResult;
export function projectPublicGame(state: GameState): PublicGameView;
export function projectPrivateRole(state: GameState, playerId: PlayerId): PrivateRoleView | null;
```

Creation is an explicit first command batch: base revision 0, resulting revision 1, event `game.created`. Its event contains sufficient initial immutable data for replay. `CreateGameInput` includes IDs, timestamp, validated scenario, players/seats and selected mode. It does not silently assign or reveal roles. The base snapshot used for subsequent `replayGame` calls may be the creation result or a later verified snapshot.

Suggested command payloads for the initial contract:

`set-players`, `set-seating`, `set-allocation`, `start-game`, `pause-game`, `resume-game`, `record-intent`, `remove-intent`, `resolve-phase`, `announce-phase-result`, `advance-phase`, `record-vote`, `close-vote`, `record-manual-ruling`, `override-player-state`, `record-role-disclosure`, `set-note`, `finish-game`, `archive-game`, `undo-command`, `redo-command`.

Each command has an explicit payload type; there is no generic unbounded `set(path, value)` command. Standard presets may prohibit certain setup edits or require switching to Custom. Manual commands require a nonempty reason when they alter effective rules/state or override a computed result.

Allocation is supplied as a complete player-to-role/card mapping, with allocation method recorded. It must match the validated multiset of cards, contain no missing/duplicate player, and meet preset constraints. Cryptographic unbiased shuffle belongs to an application utility; the domain persists its actual output and never re-randomizes on refresh/replay.

## 6. Phases and transitions

A phase definition contains an ID, purpose, wake order, choice-collection steps, resolution policy, legal next-phase IDs, and explicit transition guards. Phase instances have stable IDs and a sequence/cycle marker. Only a declared outgoing transition may be taken. There is no inference that `night` always leads to `day`.

Wake order is instructional. Collection order governs which intents may be submitted at a particular step. Resolution order governs effects. These are three independent fields and cannot be copied into one another as a fallback.

Transition checks include pending unresolved intents/rulings, mandatory public announcement where required, eligibility and lifecycle. The host may choose a manual transition only if the scenario allows it or records an explicit override. A paused game rejects ordinary gameplay commands; a defined allowlist permits resume, safe notes, correction and export-related reads.

## 7. Target validation and consumption

Target constraints are declared per ability: minimum/maximum target count, uniqueness, self-target policy, allowed player statuses/teams, necessary relations, repeat restrictions, and referenced rule IDs. Ability availability checks role/ability ownership, phase, rights, conditions and remaining uses.

Submission validates the declared intent against the state at that point. Resolution revalidates the applicable constraints against the correct scenario-defined moment. An ability must explicitly declare whether eligibility is frozen at submission or re-evaluated at resolution. When this matters and is missing, the result is `needs-ruling`, not an invented default.

Keep declared target and effective/redirected target separate. An invalid target produces an issue with a reason and affected rule. Repeated targets are checked by player ID and the rule-defined time window, not names or current seating.

Consumption policy is explicit: on accepted submission, attempt, successful resolution or manual adjudication. Removing an intent or undoing an undisclosed draft refunds only if that policy allows it. A blocked action does not universally refund or consume; the selected rule decides.

## 8. Resolution and bounded expression language

### Effect pipeline

1. Validate lifecycle and phase completeness.
2. Freeze the resolution input revision and phase instance.
3. Validate capabilities and unresolved critical rules.
4. Build the ruleset-defined effect graph/order.
5. Resolve using explicit precedence and conflict semantics.
6. Produce effects, observations, consumption changes and reasons in a deterministic order.
7. Evaluate win rules only at declared checkpoints.
8. Return an uncommitted preview.
9. A command commits the exact resolution batch against its input revision.
10. A separate disclosure/announcement command records what became public.

Explicitly distinguish sequential and simultaneous batches. Simultaneous effects read their declared common input state, then merge under the scenario's conflict policy. Never use role name, locale, object insertion order or player ID as a hidden game-rule tiebreaker. IDs may order outputs for reproducibility only when this does not alter game semantics.

Unspecified mutual blocking, redirect loops, incompatible simultaneous effects or unsupported cascades produce `needs-ruling`. Automatic resolution may not silently drop them. Work limits return a controlled error with zero partial commit.

### Initial primitive vocabulary

`observe`, `damage`, `protect`, `block`, `redirect`, `eliminate`, `revive`, `change-role`, `change-team`, `transfer-card`, `transfer-item`, `consume`, `set-right`, `defer-effect`, `transition-phase`, `declare-outcome`, `manual-effect`.

This is a proposed vocabulary, not a supported-capabilities claim. Implementation publishes an explicit registry of implemented contract-versioned primitives. Unknown or not-yet-implemented primitives force manual handling or refusal. The first internal implementation should start with lifecycle/setup/intent/manual record primitives, then add the smallest fully specified and independently tested rulesets. An incomplete commercial/television scenario must not acquire an automatic badge because its role names happen to match existing primitives.

### Bounded AST

Allowed predicates are explicit tagged nodes: boolean literal, `all`, `any`, `not`, `compare`, `count-players`, `player-has-status`, `player-team-is`, `ability-uses-remaining`, and declared win/phase fields. Operands refer to typed fields/enums or IDs through allowlisted nodes, never arbitrary property strings.

No general loops, recursion functions, user regular expressions, source code, property-path evaluation or arbitrary host callbacks. Evaluation has configurable but hard upper bounds for depth, node count, visited players, effect count and chained reactions. Deterministic budget exhaustion is an issue, not a partial result.

Possible initial safety budgets for integration agreement, **not scenario rules**: 24 AST levels; 2,000 AST nodes per definition; 10,000 evaluated nodes per command; 2,000 generated effects per resolution; 32 reaction rounds; 1 MiB text-only scenario definition before parse. These numbers need measurement on target devices and may be revised before freezing schema v1. Import adapter separately limits aggregate package size and count. A package declaring larger limits cannot raise engine limits.

## 9. Win evaluation and manual fallback

Win rules declare predicate, eligible team/player beneficiaries, checkpoint, priority/conflict policy and whether winners may coexist. Outcomes may include winning teams and individual winners independently. `draw`, `cancelled`, `no-winner`, `undetermined` and `manual` are explicit, not inferred from an empty winner list.

`evaluateWin` returns one of `ongoing`, `resolved`, or `needs-ruling`, with rule references and reasons. It does not mutate state. It cannot declare a winner while relevant unsupported mechanics, pending required reactions or unresolved rulings can change that result. A manual/unsupported scenario does not automatically inherit generic mafia parity or village-elimination rules.

A manual ruling supplies the affected issue/phase, precise permitted effects or outcome, reason, attribution and optional source reference. It creates an auditable event. It does not claim the ruleset has been source-validated, and does not promote future rounds to automatic support. Manual execution remains available even when automatic execution is unsupported, provided the state is structurally safe and the host explicitly chooses it.

## 10. Disclosure, undo/redo and privacy projections

Disclosure is a domain event because it changes which reversals are honest. Record role shown, observation delivered and public announcement separately, identifying audience and the disclosed fact reference without leaking unrelated facts into public projections.

Before any affected fact is disclosed, undo may restore a prior valid checkpoint using a recorded reversal event, subject to dependency checks. Undo is limited to an eligible command suffix; arbitrary past-command removal is not supported. Redo is invalidated by any divergent accepted command. Replaying a redo uses recorded effects/allocation, not new randomness.

After disclosure, a normal rewind is rejected with `DISCLOSURE_BARRIER`. The moderator may use a corrective override with a reason. The ledger retains the original disclosure and correction. The engine never pretends people have forgotten what they saw.

Public and private views are new allowlisted DTOs. They are not spread/cloned versions of `GameState` with selected fields removed. `PublicGameView` contains only allowed names/seats/status/timer/phase/results. `PrivateRoleView` contains only the requested player's permitted role/ability/known-team information under explicit scenario rules. It never includes the whole allocation, master seed, hidden event log, other players' cards, private notes or raw state.

The presentation adapter must additionally mount only the current private card, clear display on navigation/visibility changes and prevent accidental disclosure through title, URL, accessibility live regions and notifications. Domain projection is defense against accidental application leakage, not a security boundary against an owner controlling the same-origin browser.

## 11. Replay and snapshot validation

Replay accepts a verified base snapshot and contiguous event batches after its revision. It verifies game ID, engine contract, revision monotonicity, complete event indexes, batch metadata and schema. It applies events through the same deterministic reducer used for accepted commands, not by re-running command decisions against current catalogue content.

An incomplete batch, missing revision, conflicting repeated event, wrong game ID or unsupported event version is rejected without exposing a partially advanced state as valid. Exact duplicate committed batches may be handled by the storage layer's command receipts; replay itself should reject ambiguity rather than guess.

Snapshot checks validate embedded scenario identity/content, resource ranges, player/card references, phase references and revision. Content hashing and encrypted envelope verification belong to import/storage adapters; checksums establish integrity against accidental damage, not publisher authority.

Successful replay must equal the stored snapshot's meaningful domain state. Derived UI caches and display settings are not compared as game state.

## 12. JSON Schema proposal

Use JSON Schema draft 2020-12 as a documented interchange format. The application bundles fixed, reviewed schemas and precompiled validators; importing a package never compiles user-provided schema. All object types default to `additionalProperties: false`. Local `$defs` references are build-time reviewed; imported remote `$ref`, dynamic schema keywords and executable extensions are rejected.

The top-level outline is:

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "urn:mafia-platform:scenario:1",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "schemaVersion",
    "id",
    "familyId",
    "version",
    "engineContract",
    "requiredCapabilities",
    "name",
    "teams",
    "roles",
    "phases",
    "initialPhaseId",
    "winRules",
    "provenance"
  ],
  "properties": {
    "schemaVersion": { "const": 1 },
    "id": { "$ref": "#/$defs/id" },
    "familyId": { "$ref": "#/$defs/id" },
    "version": { "type": "string", "minLength": 1, "maxLength": 80 },
    "engineContract": { "const": "1.0.0" },
    "requiredCapabilities": {
      "type": "array",
      "uniqueItems": true,
      "maxItems": 100,
      "items": { "$ref": "#/$defs/id" }
    },
    "name": { "$ref": "#/$defs/localizedText" },
    "teams": { "type": "array", "minItems": 1, "maxItems": 100, "items": { "$ref": "#/$defs/team" } },
    "roles": { "type": "array", "minItems": 1, "maxItems": 500, "items": { "$ref": "#/$defs/role" } },
    "phases": { "type": "array", "minItems": 1, "maxItems": 100, "items": { "$ref": "#/$defs/phase" } },
    "initialPhaseId": { "$ref": "#/$defs/id" },
    "winRules": { "type": "array", "maxItems": 100, "items": { "$ref": "#/$defs/winRule" } },
    "provenance": { "$ref": "#/$defs/provenance" }
  }
}
```

This displayed example is an outline, not an import-ready validator file. The complete version-1 fixed files now live in `schemas/{scenario,game,command,event,create-game,setup}.schema.json`. `schemas/generate-validators.mjs` precompiles them with Ajv at development time. Runtime imports ordinary local validation functions and two small JSON helpers, with no Ajv compiler, remote references or dynamic function construction.

Additional fixed schemas are required for: scenario package manifest with several definitions, role/preset export, command envelope, event batch, snapshot, full backup and encrypted outer envelope. Limits are checked before expensive parse/KDF/decompression as well as after schema validation. Validation of source truth is a separate provenance process; an imported `official`, `tested` or `verified` claim cannot grant the product's trust badge.

Semantic checks beyond JSON Schema: referential integrity; ID uniqueness; valid initial/reachable phases; feasible transition guards; target/preset constraints; team/role/card counts; allowed repeat roles; acyclic or explicitly bounded effect dependencies; required capability availability; explicit win conflict policy; no missing consumption semantics; no undeclared data exposure.

## 13. Meaningful test obligations

Domain tests must cover deterministic behavior and immutability; stale revisions; full allocation multiset; standard/custom validation; phase graph transitions; pause; target checks at both moments; repeat targets and consumables; block/protect/damage conflicts only when semantics are fully specified; simultaneous outcomes; manual fallback; event batch completeness; snapshot/replay equality; disclosure barriers; correction audit trail; public/private projection secret absence; bounded AST and malicious input rejection.

Golden rule expectations must come from independent source/host review and not be copied from implementation functions. Until a named scenario has a complete independently reviewed truth table and passing integration tests, it cannot be called automatically tested. Small synthetic fixtures should be clearly labeled **test rulesets**, never passed off as official Mafia/Werewolf rules.

Storage crash/transaction tests, real browser offline tests, actual multi-tab scheduling, encryption, cache and device accessibility remain integration responsibilities with explicit engine fixtures supplied here.

## 14. Integration decisions requested from root

1. Accept the exported names/signatures or provide existing app/storage names before implementation.
2. Confirm `GameState` excludes the event log and embeds frozen effective rules; storage owns event batches and receipts.
3. Confirm base revision 0 / creation revision 1 and one revision per command batch.
4. Confirm `accepted | rejected | needs-ruling` and no inferred automatic win/transition behavior.
5. Agree first implementation scope: validated setup/lifecycle, allocation, intent/manual rulings, event reducer/replay, projections and bounded predicates; complex effects follow only with fully specified cases.
6. Confirm proposed schema limits are provisional until performance measurements, not advertised game limits.

## 15. Implemented P0 boundary and evidence

Historical P0 checkpoint on 2026-11-23: the six integration decisions above were approved. That first implementation had 64 passing synthetic domain tests in three files. Section 16 records the subsequently approved and implemented resolver extension. This is evidence for the tested internal contracts, not a public release certification or a golden test for any named scenario.

P0 scope: validated game creation and setup; complete explicit allocations; lifecycle, metadata and timer commands; phase guards; collected intents and limited vote records; reasoned manual state changes; explicit role/public disclosures; protected undo/redo; replay verification; public and one-card projections; bounded predicates and explicit win-rule evaluation. Automatic role-effect resolution was not implemented in P0, and `ScenarioValidationResult.executable` was false there. The extension below enables only its explicitly defined sequential DSL subset.

Every P0 accepted command produces one event (`index=0`, `batchSize=1`), one new revision and one new sequence. Storage supports atomic multi-event batches, but this domain contract does not currently emit them. Its command receipt is owned by storage; the bounded in-snapshot history is not a replacement for durable idempotency receipts.

The event payload contains the explicit command, attribution, resulting game position and newly recorded disclosures, or the complete creation input/result. It is always moderator-only because its position contains secrets. A disclosure ledger's public/player audience never authorizes publishing the surrounding private event payload. Replay executes the recorded command against the frozen embedded scenario and exact engine contract, compares the computed event with the authoritative recorded result, and rejects disagreement instead of silently rewriting history. It never consults an updated catalogue or samples new randomness/time. Replay may start from `null` only when the first event is a valid complete creation event.

Current validated data limits are JSON depth 32, 500,000 visited JSON nodes, aggregate string/key units 1,048,576 for one scenario or 16,777,216 for a snapshot, predicate depth 16, 2,000 nodes per predicate definition and a shared 100,000 interpretation-step budget across one win/transition evaluation. Unicode string units are a CPU/memory budget, not an assertion of exact encoded file bytes; import adapters also apply byte limits. Undo/redo retains at most 50 checkpoints. The proposed effect/reaction budgets in section 8 have not yet been used by a real resolver. None of these is an advertised balance/player-count rule.

`collectionOrder` and `wakeOrder` currently guide presentation; the engine does not pretend to enforce a moderator's individual wake/collection step. `not-consecutive` means a repeated target across consecutive **accepted act decisions for that same player/ability**, irrespective of whether their effects succeeded; a withdrawal removes the current pending decision and a pass records no target history. It does not mean consecutive calendar nights. Scenario rules that mean a different window must use a distinct future primitive or manual handling.

Public outcome projection contains only `kind`, winner team/player IDs and the corresponding winner team names in ID order. Audit reason, rule references, all unwinning team definitions and the full scenario are omitted. The UI must persist disclosure before showing a role; timers need a presentation clock and cannot promise background scheduling. Resume-game keeps a stopped timer stopped until resume-timer is explicit.

## 16. Sequential resolver and correction semantics — approved and implemented

Status: **approved by root and implemented**, 2026-11-23. Root accepted all seven review decisions and required a frozen P0 compatibility fixture before changes. These are explicit generic user-DSL semantics, not reconstructed rules of Classic, Werewolf or a television scenario. Capability support remains separate from guide quality, source validation and named-scenario test badges.

### 16.1 Admission and ordering

An automatic resolution is admissible only when the current phase says `resolution: sequential`, every required capability is implemented, no critical unresolved rules remain, and each effect is one of the four defined below. `manual`, `simultaneous`, unknown capability, a `manual` effect, unsupported consumption semantics, ambiguous ordering, missing required decisions or budget exhaustion returns `needs-ruling` with zero partial mutation. There is no fallback order from role ID, seat, actor ID, wake order or collection order.

`effectOrder` must contain exactly once every ability declared available in that phase. An extra ability belonging to another phase is a semantic definition error. For the current resolution, process intents in that explicit ability order; within one ability process its `effects` array order; within an effect process `declaredTargets` in recorded order, retaining the original list in the explanation. Multiple acting players using the same ability ID make their relative order ambiguous, so the whole phase needs a ruling. One acting intent plus passed intents is not ambiguous; passed intents produce no effects.

Complete collection must be explicit. Add optional `ActionIntent.decision: act | pass`, with omitted meaning `act` for existing internal data. Each living, assigned, may-act player with an available, unexhausted ability for this phase must have an accepted act/pass decision. A pass has no targets, consumes no use and records no target history. Absence never silently means pass. Dead actors, actors without action rights and exhausted abilities need no decision. This defines the supported alive-actor DSL; dead-player powers need a separate declared capability or manual handling.

When resolving an acting intent, reevaluate current actor eligibility and ownership first. An actor eliminated by an earlier intent's sequential effect no longer acts, unless a preceding effect has revived the actor. Actor entitlement and target eligibility are checked once at that intent boundary; the ability's effect list then executes in its recorded order, including any explicit self-effect. This is a declared sequential DSL rule; it must not be attributed to a scenario whose simultaneous/dead-shot rule differs. A known ineligible actor produces an explained blocked intent; an unsupported/ambiguous interpretation aborts the entire plan.

### 16.2 Targets, effects and no-ops

Identity, target cardinality, uniqueness and self-target restrictions are always validated at collection. Dynamic target life/team/target-right checks occur at the moments selected by `targets.recheck`: submission, resolution, or both. Resolution checks inspect the state immediately before that **intent**, not a snapshot shared with other intents. Freeze that intent's selected target IDs for its effect list. If any selected target fails a required resolution check, skip the whole intent with `invalid` and an explanation; do not retarget, silently reduce a required multi-target choice, or apply a subset of its effects. A `submission`-only rule intentionally retains its submission eligibility even if a previous effect changed life/team; primitive preconditions below still produce explicit no-ops.

| Primitive     | Explicit contract behavior                                                                                                                                                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `eliminate`   | For a target currently `alive`, set status to `eliminated`. Any other status is an explained no-op. Rights are separate and unchanged; no inherited poison, trigger, graveyard or revenge effects.                                            |
| `revive`      | For a target currently `eliminated`, set status to `alive`. `alive` or `inactive` is an explained no-op. Role/team/rights/resources are unchanged; this is not a reset of the player.                                                         |
| `change-team` | Set current team to the declared known team. Initial affiliation is retained. Same-team conversion is a no-op. No implied role conversion, investigation camouflage, knowledge sharing or winner evaluation.                                  |
| `observe`     | Append one immutable private observation per selected target containing the target's role/team/status at that exact sequential step. Observation recipients are the acting player. Reading a fact does not itself disclose it to that player. |

The supported vocabulary has no implicit protection, blocking, redirection, immunity, attack strength, item, reaction or chain behavior. If any role needs one, its definition must declare the missing capability or manual effect, which blocks automatic resolution. Do not infer protection from a role's name or descriptive prose.

No-op is distinct from blocked, invalid and applied. For audit, each primitive/target gets an ordered effect record with intent ID, ability/effect index, primitive kind, declared targets, evaluated target, effective targets, before/after value when a value changes, observation ID if produced, status, stable explanation key and source rule references. These records are moderator-only.

### 16.3 Consumption and atomic planning

`consumeOn: submission` is already charged when an act decision is accepted; withdrawing an unresolved intent refunds that pending charge. Resolution never charges it twice and never refunds it merely because later effects block the action. `attempt` charges once after actor eligibility and resource availability have passed, before target eligibility/effects: an invalid target can consume an attempt. A blocked actor does not attempt. `success` charges once only when at least one primitive changes state or creates an observation. All no-op effects mean no success charge. `manual` consumption is unsupported for automatic resolution and requires a ruling. All policies obey `maxUses`; an exhausted resource never becomes negative or exceeds its cap.

Resource/history and effect updates are computed on a detached working copy. A preflight or later budget/ambiguity failure discards the whole copy and all planned observations and consumption. A successful preview returns planned effects and issues without committing anything. `resolve-phase` recomputes against its expected revision, commits the entire result in one accepted command, and sets resolved. Persistence remains one atomic storage commit. Win evaluation is a separate explicit checkpoint; resolving a night does not assume a universal victory condition.

### 16.4 Results and private observations

Implemented additive data: optional `GamePosition.phaseResolution`, containing `phaseInstanceId`, `mode: sequential`, `at`, ordered effect records and created observation IDs. Only new successful automatic resolutions populate it; historical internal snapshots and ordinary manual-ruling commands do not gain an invented result/default. Clear the current result when advancing phase. Historical results remain in the immutable event log and replay; a snapshot need not embed all old phase results.

Extend `Observation` with an optional structured fact and its phase/intent/time attribution. For automatic observations these fields are always present. The fact contains the observed role/team ID and frozen localized label, or the observed status. It remains unchanged after later conversion, role change or resurrection. Existing plain-text manual observation data does not gain fabricated structured evidence.

Add command `record-observation-disclosure { observationId }` and projection `projectPrivateObservation(state, observationId, playerId)`. The projection returns only the selected observation for its intended recipient, with no access to other observations or current underlying state. The UI saves disclosure before showing/speaking it. The event is moderator-only, the ledger records audience player + fact observation ID, and undo history clears at that disclosure barrier. Neither automatic resolution nor public phase announcement discloses observation contents.

Public phase announcement continues to copy permitted current statuses into `publicState` and commit an explicit moderator-authored public text. The engine may derive a private list of changed statuses for review, but must not automatically announce team/role changes or observations. Public view never receives the resolution object.

### 16.5 Corrective rulings after announcement

Add a distinct `record-correction` command with `rulingId`, nonempty reason, issue codes and the same allowlisted state changes as a manual ruling. It is allowed only during active/paused gameplay with a resolved phase; ordinary `record-manual-ruling` stays unavailable after announcement. Correction preserves every previous disclosure and outcome fact, records a ruling tagged `kind: correction`, applies private state changes, marks the current phase `announced: false` and `correctionPending: true`, and leaves the earlier public projection unchanged. Its phase remains resolved. No old event or delivered observation is rewritten.

The initial announcement already cleared older undo checkpoints. Before announcing the correction, the new correction can be undone as a new append-only event, restoring the still-public original state while retaining the audit log. It cannot rewind across the earlier announcement. A subsequent `announce-phase-result` publishes the corrected permitted status/text, records another disclosure and clears undo again; it sets correctionPending false. Snapshot validation requires a pending correction to have a corresponding reasoned correction ruling and preserves old announcement references even while the latest corrected result is pending. This is not an assertion that players forgot the previous announcement.

Correction of a final declared outcome or of a card already revealed during setup needs its own explicit command/workflow; do not silently route either through ordinary undo. This proposal's correction command handles active/paused phase results only. Correcting an already delivered observation requires a new, separately disclosed corrective observation, not mutation/deletion of the original fact; that authoring workflow is outside these four automatic primitives.

### 16.6 Approved decisions and independent tests

Root approved: explicit pass decisions; actor-alive sequential semantics; whole-intent invalid-target skip; exact consumption points; additive current phase resolution and structured observation fields; separate observation disclosure; the active/paused phase correction workflow. Protect/block are **not implemented**: priority, protect consumption/stacking, block scope and mutual block resolution need a separate precise DSL contract first.

The synthetic tests implement expected results independently from reducer code: conversion before observation versus after observation; kill-before-actor versus revive-before-actor; multiple targets with one invalid target; no-op consumption; attempt versus success; explicit passes and missing collection; duplicate-actor order ambiguity; a manual/unknown/simultaneous phase with an otherwise valid earlier effect proving zero partial mutation; observation disclosure privacy; correction/reannouncement/undo barriers; replay equality and corrupt result/observation rejection. No such synthetic test creates a named-scenario golden badge.

At this checkpoint, `npx vitest run tests/domain` passes **94 tests in six files**, and the whole-project TypeScript check passes. `tests/fixtures/p0-saved-game.json` was captured before the extension and is never regenerated by tests: five original create/allocate/start/manual-ruling/announce events replay exactly to their frozen revision-5 snapshot, without additive defaults. The generated-effect budget test intentionally reaches the 2,000-effect ceiling after computing changes on the detached copy and confirms that no state, observation or use count commits.

`SUPPORTED_CAPABILITIES` currently includes setup, allocation, phase-graph, manual-ruling, target-validation, predicate, win-evaluation, vote-record, sequential-resolution, eliminate, revive, change-team, observe and explicit-pass, each suffixed `.v1`. The actual predicate allowlist is literal, all, any, not, count-players, compare-team-counts, player-status and player-team. A structurally valid scenario can have unsupported capabilities and remain usable manually. Whole-scenario `executable` additionally requires supported sequential phases with complete effect orders, supported effect/consumption definitions and no unresolved rules; an assisted scenario may still have a supported current phase while another phase requires manual handling. Neither fact is a source-quality or officialness badge.

## 17. Explicit phase-resolution guard for victory rules

Root approved this additive predicate on 2026-11-23 before implementation: `{ op: 'phase-resolved', value: boolean }`, capability `phase-resolved.v1`. Its exact result is `state.phase !== null && state.phase.resolved === value`. In particular, a game with no current phase returns false for both requested values; absence is not an unresolved phase.

This predicate makes timing a scenario-authored condition. A workshop rule that may declare victory only after the current phase completes uses `all` with `phase-resolved: true` and its team/count conditions. Evaluating that rule during collection cannot produce a rule-based outcome. Other scenarios do not acquire this timing condition implicitly; the engine does not impose one generic Mafia end-check policy on every ruleset. A reasoned manual outcome remains an explicit override during running gameplay and does not claim to have satisfied a rule predicate.

The extension adds a tagged node to the fixed schema and interpreter without modifying old node meanings or adding defaults to existing data/events. Tests cover both Boolean values with absent, unresolved and resolved phases; win evaluation and `finish-game` with `basis: rule`; manual override; and unchanged frozen P0 import/replay.

## 18. Public phase labels

Root approved the additive `PhaseDefinition.publicLabel?: LocalizedText | null`. Missing means use only a fixed generic label for the phase kind (introduction, day, night, voting, or special phase); explicit null means display no public title; an explicit localized label is intended for public display. `PhaseDefinition.name` is the internal moderator/builder label and is never copied to the public DTO. This prevents a custom phase's confidential instructional name from leaking through the public board.

The runtime projection selects the safe label without inserting defaults into stored scenarios, snapshots or historical events. `PublicGameView.phaseName` remains `LocalizedText | null`, so the public transport/parser shape is unchanged. The builder must label the optional public field clearly for its author. Tests cover missing/null/explicit labels, generic kind fallback, secret absence, and the frozen P0 replay/import fixture.

## 19. Opt-in checkpoint budget and measured 100-player behavior

Root approved `CreateGameInput.historyPolicy?: 'budgeted-v1'` and the same optional immutable metadata on `GameState`. Missing preserves the original engine-1.0.0 retention algorithm. New application games explicitly opt in; validation/import does not silently add or change a saved policy. The property is metadata, never part of a reversible `GamePosition`. Unknown policies are refused instead of being approximated.

The pinned `budgeted-v1` policy permits **up to 50 recent undo/redo checkpoints depending on game size**. It allows at most 100,000 JSON value nodes and 2,097,152 UTF-16 string/key units across retained checkpoints, with array-index key units counted. It also leaves enough budget for the current snapshot under the existing 500,000-node and 16,777,216-unit overall preflight. These exact constants are part of the policy identity: changing their meaning requires a new policy ID, not a hidden alteration to old replay.

For an accepted command, discard the oldest undo checkpoints first and then the farthest redo checkpoints if necessary, keeping valid contiguous suffixes and preserving the disclosure barrier. Trimming returns `HISTORY_TRIMMED` with removed/retained checkpoint counts; it does not delete game events, notes, observations, actions or the current effective state. If the effective snapshot itself cannot fit without any checkpoints, reject the command with the existing data-limit issue and leave the prior state untouched. UI wording should convey “up to 50 recent actions, depending on game size,” not a guaranteed 50 for every possible imported game.

Inputs remain read-only after removing a redundant whole-input deep clone; returned state and events remain detached. JSON preflight now reuses a traversal path buffer while copying only reported failure paths, and rejects custom array prototypes before inherited serialization hooks can run. These are implementation optimizations/validation hardening, not changes to accepted legacy game semantics.

### Compatibility evidence

The original five-event P0 fixture remains unchanged. Before budget implementation, an additional large **legacy** sequence was captured as a compact digest specification: starting from that frozen snapshot, 13 explicitly defined synthetic 20,000-character notes create a 3,704,765-byte snapshot whose history exceeds the new text budget. `tests/fixtures/p0-large-history-digest.json` records its original snapshot/event SHA-256 digests. Tests recreate those legacy outputs byte-for-byte, preserve all 13 original checkpoints, and replay them exactly. Separate tests cover the opt-in budget, deterministic trimming, retained complete notes/events, undo/redo after trimming, import refusal for a forged over-budget policy, and output/input detachment.

### Baseline measurements

Reproducer: `node tests/performance/run-domain-baseline.mjs <output.json> [budgeted-v1]`. Raw evidence: `tests/performance/baseline-before-history-budget.json` and `tests/performance/baseline-after-history-budget.json`. Both are single runs in the shared Linux/x64 Node 24.22.3/Vite SSR environment. Times include synchronous command and result-size bookkeeping; they exclude IndexedDB, encryption, rendering, worker transfer and actual mobile/browser scheduling. They are not device certification or a stable comparative benchmark.

| Profile                                                  | Accepted requested commands | Final snapshot bytes | Snapshot nodes | Retained undo | Mean / p95 command ms |
| -------------------------------------------------------- | --------------------------: | -------------------: | -------------: | ------------: | --------------------: |
| Legacy, 100 players / 100 votes                          |                         100 |            3,441,409 |        226,528 |            50 |       264.87 / 409.13 |
| Budgeted, same votes                                     |                         100 |            1,506,211 |         99,045 |            21 |       145.73 / 247.80 |
| Legacy, 100 players / 500 ability resources              |      64; command 65 refused |            7,602,089 |        499,894 |            50 |     592.62 / 1,108.98 |
| Budgeted, same resource profile / 100 intents            |                         100 |            1,502,435 |         97,091 |             8 |       194.35 / 300.53 |
| Budgeted, 100 players / 100 ten-thousand-character notes |                         100 |            3,090,573 |          6,906 |             1 |       147.10 / 250.34 |

At commands 50 and 100 the budgeted votes profile retained 23 and 21 checkpoints; the resource profile retained 9 and 8; the large-notes profile retained 2 and 1. All measured budgeted snapshots were structurally and semantically valid. The legacy refusal came from the original whole-snapshot node budget, not an invented player-count/balance constraint. New policy removes that particular failure for these tested workloads while leaving legacy replay pinned.

### Event growth and integration boundaries

Trimming checkpoints does not bound the journal. At 100 commands the vote journal contains 3,389,009 serialized bytes (largest event 35,972); the resource journal 8,010,765 (largest event 89,334); the large-notes journal 54,732,944 (largest event 1,042,876). A command event currently records a complete resulting position, so a position whose notes/observations keep growing can cause quadratic aggregate text growth. The last profile is intentionally large but valid, and demonstrates the distinction between a bounded snapshot history and an accumulated journal.

Worker adapters must move synchronous engine/validation work off the presentation thread. The observed 146–194 ms means and occasional longer peaks do not justify a responsive-mobile claim, and the tests do not measure cross-thread transfer or physical devices. Worker replay and backup envelopes need separate aggregate resource budgets from their per-snapshot/per-event validation limits; otherwise a set of individually valid records can be refused merely because a wrapper reuses the single-record node ceiling. The 64-MiB file ceiling also differs from plaintext size once AES-GCM/base64 wrapping is applied. Export must return a self-importable artifact or a clear size refusal, never silently change encryption or discard history.

If a future journal format is needed, a separately versioned compact event format could record typed commands plus authoritative semantic effects and periodic snapshots, with complete creation metadata and disclosure evidence. Such a format must have independent replay/corruption tests and preserve old logs through their existing decoder. This is a design option only: **no existing full-position event has been rewritten, compacted or silently migrated**. Streaming/multipart/compression and whole-workspace restore capacity remain adapter/release design decisions, not claims made by this domain implementation.

## 20. Final outcome correction

The additive command `correct-outcome { outcome, reason }` corrects a previously declared final result. It is accepted only for lifecycle `finished`, with a nonempty correction reason and a valid new `GameOutcome` whose basis is explicitly `manual`. An archived finished session must be unarchived first; setup, active and paused games use their existing finish workflow. A rule-based correction is refused because the terminal state is not a newly executed rule checkpoint. An identical outcome is refused without an event.

One accepted correction publishes the replacement result and emits `game.outcome-corrected`. Its moderator-only event payload contains `previousOutcome`, the complete correction command, actor, resulting position and new public disclosure. Every previous finish/correction event and disclosure remains unchanged. The corrected snapshot has no new required fields: it contains the current effective outcome. Replay derives and verifies `previousOutcome` against the prior position, so a forged or missing prior result is not accepted as valid history.

Correction publishes only the same allowlisted public winner fields as ordinary finish. Correction reason, outcome reason, source references and the prior private outcome never enter the public projection. Explicit submission is the disclosure action; it appends an outcome announcement and clears both undo stacks. Ordinary undo cannot restore an already published old result. A later correction uses another reasoned command and preserves the chain. Players, phases, allocation, observations, notes, timer and lifecycle remain unchanged.

Statistics continue to derive the current result from the last journal position. A correction replaces that game's result contribution, including a change to or from cancelled, without adding another completed game or extending active duration. Original finish time remains the first observed finished position. This command is an auditable moderator override, not source validation or scenario certification. The schema extension leaves old snapshots/events byte-for-byte unchanged and retains their existing replay behavior.

## 21. Explicit sequential phase guards

New definitions opt into capabilities `phase-protection.v1` and `phase-block.v1`. A scenario using the corresponding effect must declare its capability. Missing declarations keep the data structurally readable but make automatic resolution require a ruling. There are no new required snapshot fields or defaults for legacy data. The new effects are valid only within the existing fully specified sequential resolver; simultaneous resolution still requires a ruling.

`protect` declares `target: selected | actor`, a nonempty unique `against` list drawn from `eliminate`, `revive`, `change-team` and `observe`, `limit: one-effect | all-effects`, `duration: phase` and `stacking: queue`. A protection installs a distinct shield for each selected recipient. Shields apply to subsequent primitives only, in creation order. One-effect shields prevent one otherwise applicable primitive against one recipient, then expire; they do not cancel other targets or remaining primitives of that intent. All-effects shields remain for every matching later primitive in the same phase. The oldest matching unspent shield applies first. An otherwise no-op status/team change does not spend protection. Creating a shield is a success for the protecting ability even when no later effect reaches it.

`block` declares `target: selected | actor`, `abilityIds: null | nonempty unique known ability IDs` and `duration: phase`. Explicit null covers every scenario ability; a list covers exactly those IDs for that recipient. Adding previously uncovered IDs is a successful block effect. Fully redundant coverage is an explained no-op. Coverage applies to later whole matching intents, before attempt consumption, target revalidation or any of their primitives. It cannot interrupt an intent already running, including later primitives of an intent that blocks its own actor. Actor life, rights and ability ownership still have their existing per-intent resolution checks. Mutual blocks therefore follow the declared sequential effect order; duplicate actors with an unspecified order still require a ruling.

Installed guards survive a later death or block of their creator and disappear when the phase plan ends. A creator killed or blocked before its guard intent cannot install that guard. Target eligibility uses the ability's explicit submission/resolution/both policy. No source death cleanup, retroactive effect cancellation, attack strength, immunity, redirection, reactions, persistent protection or default commercial-scenario behavior is inferred.

Blocked intents keep any accepted submission charge but spend no attempt/success charge. A prevented primitive does not count as success; other applied primitives in the same intent may still make that intent successful. Attempt consumption occurs once under the existing policy even when protection later prevents every applicable primitive. Guard creation and prevention planning consume the same fixed evaluation/effect budgets as other primitives, and any failure discards the entire detached plan.

An explicit guard prevention adds `ResolvedEffect.preventedByEffectId`, referencing the earliest applicable earlier applied guard. Blocked primitives retain their unchanged before/after values, have no effective targets or observation and use `engine.effect_protected`; blocked intents use `engine.intent_blocked`. Existing actor-ineligible/exhausted records retain their old shape without this optional link. Trace validation checks target/scope, chronological proof, queued shield use and one-effect exhaustion. It also binds pass traces to actual pass decisions and requires complete intent, primitive and recipient order to match the declared resolution order. A forged array order cannot move a later shield before an earlier action. Replay independently reproduces the entire trace. Guard definitions and traces never enter the public projection, and no named scenario receives an automatic support claim from these primitives.

## 22. Optional versioned staged voting

`PhaseDefinition.voting?: { version: 1, stages }` opts into capability `phase-voting.v1`. There are one to ten ordered stages and at most twenty rounds per stage. A configured phase uses manual resolution and no abilities assigned to that phase: `close-vote` is its explicit resolution command. Action phases and voting phases stay separate until their interaction order has its own contract. A missing capability, unresolved rules or unsupported action/voting combination requires a ruling. A phase without this optional policy keeps its original manual tally commands and saved-data shape.

Each stage declares voter and candidate selectors (statuses, known team/role IDs or explicit null, and whether the corresponding vote/target right is required); self-vote and abstention permissions; opening or closing eligibility; all-eligible or recorded-only completeness; minimum ballot count; denominator source; threshold; selection/tie handling; round limit and exhausted-tie behavior; explicit or previous-selected candidate source; final result effect; and public or moderator visibility. The first stage has an explicit candidate set. Only the final stage can declare `eliminate-selected`. Ballots are single-target and unweighted. These are custom engine semantics, not a claim that a named scenario follows them.

`open-vote { stageId, candidateIds }` opens the required next stage or pending revote. It validates nonempty unique candidate IDs and captures eligible voter/candidate IDs. A revote uses exactly the surviving eligible tied candidates in recorded order; a previous-selected stage uses exactly the surviving eligible prior selection. Stage skipping, reopening an open/completed ballot or restarting a closed stage is refused. Current `VotingState` keeps the closed result and its `nextStageId`, so transition checks use the accepted prior state. Earlier ballots remain in the journal. No earlier ballot is overwritten by the next current round.

`record-vote` keeps its existing command shape. Policy ballots include an engine-supplied `ballotId`; another accepted choice edits the current voter's ballot. `remove-vote { voterId }` removes one current ballot through a new event. Opening eligibility is frozen for that round. Closing eligibility is checked against current selectors at voting and closing; stale ineligible ballots cause refusal and must be removed explicitly, rather than being silently discarded. Closing filters out now-ineligible candidates but refuses any remaining ballot for one. Self-vote/abstention rules apply in either mode. Paused, closed or noncollecting sessions refuse edits.

`close-vote` requires completeness and minimum-ballot conditions, then counts every accepted ballot exactly once. Denominator is explicitly eligible voters, all cast ballots or non-abstaining ballots. Each candidate must meet `threshold.minimumVotes` and the stated fraction comparison, calculated as `votes * threshold.denominator` against `actualDenominator * threshold.numerator`. Zero denominator never qualifies anyone. All-qualified selects every qualifying candidate; highest-qualified selects only the top qualifying count. A top tie follows select-all, no-selection or a bounded revote, then the declared exhausted-tie choice. A selection proceeds to the next declared stage; no-selection or the final stage completes the phase. No automatic winner evaluation is added.

Only explicit final `eliminate-selected` changes selected currently alive players to eliminated. It does not change rights, trigger abilities or infer immunity. Public player statuses remain at their last announcement until the existing separate phase announcement. Vote closure cannot be bypassed by `resolve-phase` or a phase-resolving manual ruling. A reasoned manual final game outcome can still end a session with an incomplete ballot; it preserves that unfinished private ballot and clears an open public voting view, without fabricating a closed tally. Later outcome correction preserves this stopped audit state. A previously closed public predecessor may remain visible.

Current voting state and public voting state are optional, without legacy defaults. Public stages publish only ballot/stage IDs, the explicitly public label, round, candidate IDs and a closed aggregate tally. No voter-to-choice mapping, eligible voter IDs, role/team selectors, private notes or audit reasons enters that view. Opening and closing a public ballot record a `vote` disclosure and seal undo; private ballot edits do not update the public tally. A moderator stage retains exactly the most recent earlier public stage, whose closed selection must have allowed its declared successor. Future, older, still-open, missing or terminal no-selection predecessor views are refused. Advancing phase clears both current ballot and public voting view, sealing undo when clearing a published view. Snapshot validation verifies identity, bounds, ballot ownership, recomputed final tallies, completion and public projection; replay verifies the stage/round transition history against the frozen policy.

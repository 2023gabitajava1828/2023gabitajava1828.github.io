/**
 * Shared domain contract. Data only: no I/O, clock, randomness or rule execution.
 * Versioned persisted values are JSON-safe. Workspace identity lives in storage.
 */
export const DOMAIN_SCHEMA_VERSION = 1 as const;
export const ENGINE_CONTRACT_VERSION = '1.0.0' as const;

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | readonly JsonValue[] | JsonObject;
export interface JsonObject {
  readonly [key: string]: JsonValue;
}
export type GameId = string;
export type PlayerId = string;
export type RoleId = string;
export type TeamId = string;
export type PhaseId = string;
export type Revision = number;
export type Timestamp = string;

export interface LocalizedText {
  readonly fa: string;
  readonly en: string;
}

export interface EngineIssue {
  readonly code: string;
  readonly severity: 'error' | 'warning' | 'needs-ruling';
  readonly messageKey: string;
  readonly params?: Readonly<Record<string, string | number | boolean>>;
  readonly path?: readonly (string | number)[];
  readonly ruleRefs?: readonly string[];
}

export interface ValidationResult {
  readonly valid: boolean;
  readonly issues: readonly EngineIssue[];
}

export interface RuleSource {
  readonly id: string;
  readonly title: string;
  readonly url: string | null;
  readonly locator: string | null;
  readonly accessedAt: string | null;
}

export interface Provenance {
  readonly kind: 'project-reference' | 'creator' | 'adaptation' | 'user';
  readonly sources: readonly RuleSource[];
  readonly unresolved: readonly string[];
  /** A content claim, never authority to grant a trusted/official UI badge. */
  readonly declaredRulesStatus: 'identified' | 'guide' | 'validated' | 'custom';
}

export interface TeamDefinition {
  readonly id: TeamId;
  readonly name: LocalizedText;
  readonly symbol: string;
}

export type PlayerStatus = 'alive' | 'eliminated' | 'inactive';
export interface PlayerRights {
  readonly maySpeak: boolean;
  readonly mayVote: boolean;
  readonly mayAct: boolean;
  readonly mayBeTargeted: boolean;
}

export interface TargetPolicy {
  readonly min: number;
  readonly max: number;
  readonly unique: boolean;
  readonly self: 'allowed' | 'forbidden' | 'only';
  readonly statuses: readonly PlayerStatus[];
  readonly teams: readonly TeamId[] | null;
  readonly repeat: 'allowed' | 'not-consecutive' | 'never';
  readonly recheck: 'submission' | 'resolution' | 'both';
  readonly ruleRefs: readonly string[];
}

export type Predicate =
  | { readonly op: 'literal'; readonly value: boolean }
  | { readonly op: 'phase-resolved'; readonly value: boolean }
  | { readonly op: 'all' | 'any'; readonly args: readonly Predicate[] }
  | { readonly op: 'not'; readonly arg: Predicate }
  | {
      readonly op: 'count-players';
      readonly teamId: TeamId | null;
      readonly status: PlayerStatus | null;
      readonly compare: 'eq' | 'lt' | 'lte' | 'gt' | 'gte';
      readonly value: number;
    }
  | {
      readonly op: 'compare-team-counts';
      readonly leftTeamId: TeamId;
      readonly rightTeamId: TeamId;
      readonly status: PlayerStatus;
      readonly compare: 'eq' | 'lt' | 'lte' | 'gt' | 'gte';
    }
  | { readonly op: 'player-status'; readonly playerId: PlayerId; readonly status: PlayerStatus }
  | { readonly op: 'player-team'; readonly playerId: PlayerId; readonly teamId: TeamId };

export type EffectDefinition =
  | { readonly kind: 'manual'; readonly instruction: LocalizedText }
  | { readonly kind: 'eliminate' | 'revive'; readonly target: 'selected' | 'actor' }
  | { readonly kind: 'change-team'; readonly target: 'selected' | 'actor'; readonly teamId: TeamId }
  | {
      readonly kind: 'observe';
      readonly observation: 'team' | 'role' | 'status';
      readonly target: 'selected';
    }
  | {
      readonly kind: 'protect';
      readonly target: 'selected' | 'actor';
      readonly against: readonly ('eliminate' | 'revive' | 'change-team' | 'observe')[];
      readonly limit: 'one-effect' | 'all-effects';
      readonly duration: 'phase';
      readonly stacking: 'queue';
    }
  | {
      readonly kind: 'block';
      readonly target: 'selected' | 'actor';
      readonly abilityIds: readonly string[] | null;
      readonly duration: 'phase';
    };

export interface AbilityDefinition {
  readonly id: string;
  readonly name: LocalizedText;
  readonly description: LocalizedText;
  readonly phaseIds: readonly PhaseId[];
  readonly targets: TargetPolicy;
  readonly maxUses: number | null;
  readonly consumeOn: 'submission' | 'attempt' | 'success' | 'manual';
  readonly effects: readonly EffectDefinition[];
  readonly ruleRefs: readonly string[];
}

export interface RoleDefinition {
  readonly id: RoleId;
  readonly name: LocalizedText;
  readonly description: LocalizedText;
  readonly teamId: TeamId;
  readonly iconId: string;
  readonly minCopies: number;
  readonly maxCopies: number | null;
  readonly requiresRoleIds: readonly RoleId[];
  readonly excludesRoleIds: readonly RoleId[];
  readonly abilities: readonly AbilityDefinition[];
  readonly ruleRefs: readonly string[];
}

export interface PhaseTransition {
  readonly to: PhaseId;
  readonly when: Predicate;
  readonly ruleRefs: readonly string[];
}

export interface PhaseDefinition {
  readonly id: PhaseId;
  readonly name: LocalizedText;
  /** Missing uses a generic kind label; null suppresses the public phase title. */
  readonly publicLabel?: LocalizedText | null;
  readonly kind: 'intro' | 'day' | 'night' | 'vote' | 'custom';
  readonly wakeOrder: readonly RoleId[];
  readonly collectionOrder: readonly string[];
  readonly resolution: 'manual' | 'sequential' | 'simultaneous';
  readonly effectOrder: readonly string[];
  readonly transitions: readonly PhaseTransition[];
  readonly requiresAnnouncement: boolean;
  readonly voting?: VotingPolicyV1;
}

export interface VotingEligibility {
  readonly statuses: readonly PlayerStatus[];
  readonly teamIds: readonly TeamId[] | null;
  readonly roleIds: readonly RoleId[] | null;
  readonly requireRight: boolean;
}

export interface VotingStageV1 {
  readonly id: string;
  readonly publicLabel: LocalizedText | null;
  readonly voters: VotingEligibility;
  readonly candidates: VotingEligibility;
  readonly eligibilityMoment: 'opening' | 'closing';
  readonly selfVote: boolean;
  readonly abstention: boolean;
  readonly completeness: 'all-eligible' | 'recorded-only';
  readonly minimumBallots: number;
  readonly denominator: 'eligible-voters' | 'cast-ballots' | 'non-abstaining';
  readonly threshold: {
    readonly minimumVotes: number;
    readonly numerator: number;
    readonly denominator: number;
    readonly comparison: 'gt' | 'gte';
  };
  readonly selection: 'all-qualified' | 'highest-qualified';
  readonly tie: 'select-all' | 'no-selection' | 'revote';
  readonly maxRounds: number;
  readonly exhaustedTie: 'select-all' | 'no-selection';
  readonly candidateSource: 'explicit' | 'previous-selected';
  readonly resultEffect: 'none' | 'eliminate-selected';
  readonly visibility: 'moderator' | 'public';
}

export interface VotingPolicyV1 {
  readonly version: 1;
  readonly stages: readonly VotingStageV1[];
}

export interface VotingResult {
  readonly counts: readonly { readonly playerId: PlayerId; readonly votes: number }[];
  readonly abstentions: number;
  readonly ballots: number;
  readonly denominator: number;
  readonly selectedPlayerIds: readonly PlayerId[];
  readonly tiedPlayerIds: readonly PlayerId[];
  readonly disposition: 'selected' | 'no-selection' | 'revote';
  readonly nextStageId: string | null;
}

export interface VotingState {
  readonly id: string;
  readonly phaseInstanceId: string;
  readonly stageId: string;
  readonly round: number;
  readonly candidateIds: readonly PlayerId[];
  readonly eligibleVoterIds: readonly PlayerId[];
  readonly openedAt: Timestamp;
  readonly closedAt: Timestamp | null;
  readonly result: VotingResult | null;
}

export interface PublicVotingView {
  readonly ballotId: string;
  readonly stageId: string;
  readonly publicLabel: LocalizedText | null;
  readonly round: number;
  readonly candidateIds: readonly PlayerId[];
  readonly status: 'open' | 'closed';
  readonly tally: VotingResult | null;
}

export type WinCheckpoint = 'after-phase' | 'after-elimination' | 'manual';
export interface WinRule {
  readonly id: string;
  readonly when: Predicate;
  readonly checkpoint: WinCheckpoint;
  readonly winnerTeamIds: readonly TeamId[];
  readonly priority: number;
  readonly allowShared: boolean;
  readonly ruleRefs: readonly string[];
}

export interface CompositionPreset {
  readonly id: string;
  readonly name: LocalizedText;
  readonly playerCount: number;
  readonly roles: readonly { readonly roleId: RoleId; readonly count: number }[];
}

export interface ScenarioDefinition {
  readonly schemaVersion: typeof DOMAIN_SCHEMA_VERSION;
  readonly engineContract: typeof ENGINE_CONTRACT_VERSION;
  readonly id: string;
  readonly familyId: string;
  readonly version: string;
  readonly name: LocalizedText;
  readonly description: LocalizedText;
  readonly requiredCapabilities: readonly string[];
  /** Requested mode only; local capability validation determines actual support. */
  readonly execution: 'manual' | 'assisted' | 'automatic';
  readonly teams: readonly TeamDefinition[];
  readonly roles: readonly RoleDefinition[];
  readonly phases: readonly PhaseDefinition[];
  readonly initialPhaseId: PhaseId;
  readonly presets: readonly CompositionPreset[];
  readonly winRules: readonly WinRule[];
  readonly provenance: Provenance;
}

export interface ScenarioValidationResult extends ValidationResult {
  readonly scenario?: ScenarioDefinition;
  readonly executable: boolean;
  readonly supportedCapabilities: readonly string[];
  readonly unsupportedCapabilities: readonly string[];
}

export interface PlayerInput {
  readonly id: PlayerId;
  readonly name: string;
}
export interface Seat {
  readonly number: number;
  readonly playerId: PlayerId;
}
export interface AllocationEntry {
  readonly playerId: PlayerId;
  readonly roleId: RoleId;
}
export type GameMode = 'standard' | 'custom' | 'distributor';
export type Lifecycle = 'setup' | 'active' | 'paused' | 'finished' | 'archived';

export interface SetupInput {
  readonly mode: GameMode;
  readonly presetId: string | null;
  readonly players: readonly PlayerInput[];
  readonly seats: readonly Seat[];
  readonly allocation: readonly AllocationEntry[];
}

export interface CreateGameInput {
  readonly id: GameId;
  readonly commandId: string;
  readonly at: Timestamp;
  readonly name: string;
  readonly scenario: ScenarioDefinition;
  readonly mode: GameMode;
  readonly presetId: string | null;
  readonly players: readonly PlayerInput[];
  readonly seats: readonly Seat[];
  /** Omitted preserves the original engine-1.0.0 checkpoint retention semantics. */
  readonly historyPolicy?: 'budgeted-v1';
}

export interface PlayerState extends PlayerInput {
  readonly initialRoleId: RoleId | null;
  readonly roleId: RoleId | null;
  readonly initialTeamId: TeamId | null;
  readonly teamId: TeamId | null;
  readonly status: PlayerStatus;
  readonly rights: PlayerRights;
}

export interface AbilityResource {
  readonly playerId: PlayerId;
  readonly abilityId: string;
  readonly uses: number;
  readonly targetHistory: readonly {
    readonly phaseInstanceId: string;
    readonly playerIds: readonly PlayerId[];
  }[];
}

export interface PhaseInstance {
  readonly id: string;
  readonly phaseId: PhaseId;
  readonly number: number;
  readonly startedAt: Timestamp;
  readonly resolved: boolean;
  readonly announced: boolean;
  /** Present only after an explicit corrective ruling; omitted legacy value is false. */
  readonly correctionPending?: boolean;
}

export interface ActionIntent {
  readonly id: string;
  readonly phaseInstanceId: string;
  readonly actorPlayerId: PlayerId;
  readonly abilityId: string;
  readonly declaredTargets: readonly PlayerId[];
  readonly submittedAt: Timestamp;
  readonly ruleRefs: readonly string[];
  /** Omitted legacy value is act. A pass has no targets or resource consumption. */
  readonly decision?: 'act' | 'pass';
}

export type Disclosure =
  | { readonly audience: 'moderator' }
  | { readonly audience: 'public' }
  | { readonly audience: 'player'; readonly playerId: PlayerId };

export interface DisclosureRecord {
  readonly id: string;
  readonly kind: 'role' | 'observation' | 'announcement' | 'vote';
  readonly audience: Disclosure;
  readonly factId: string;
  readonly at: Timestamp;
  readonly sequence: number;
}

export interface Observation {
  readonly id: string;
  readonly playerId: PlayerId;
  readonly subjectPlayerId: PlayerId | null;
  readonly text: string;
  readonly ruleRefs: readonly string[];
  readonly fact?: ObservationFact;
  readonly phaseInstanceId?: string;
  readonly intentId?: string;
  readonly at?: Timestamp;
}

export type ObservationFact =
  | { readonly kind: 'role'; readonly roleId: RoleId; readonly label: LocalizedText }
  | { readonly kind: 'team'; readonly teamId: TeamId; readonly label: LocalizedText }
  | { readonly kind: 'status'; readonly status: PlayerStatus };

export interface VoteRecord {
  readonly phaseInstanceId: string;
  readonly voterId: PlayerId;
  readonly targetId: PlayerId | null;
  readonly ballotId?: string;
}

export interface ManualRuling {
  readonly id: string;
  readonly phaseInstanceId: string | null;
  readonly issueCodes: readonly string[];
  readonly reason: string;
  readonly at: Timestamp;
  readonly effects: readonly ManualStateChange[];
  readonly kind?: 'correction';
}

export type ManualStateChange =
  | { readonly kind: 'set-status'; readonly playerId: PlayerId; readonly status: PlayerStatus }
  | { readonly kind: 'set-team'; readonly playerId: PlayerId; readonly teamId: TeamId }
  | { readonly kind: 'set-role'; readonly playerId: PlayerId; readonly roleId: RoleId }
  | { readonly kind: 'set-rights'; readonly playerId: PlayerId; readonly rights: PlayerRights }
  | {
      readonly kind: 'set-uses';
      readonly playerId: PlayerId;
      readonly abilityId: string;
      readonly uses: number;
    };

export interface GameOutcome {
  readonly kind: 'winners' | 'draw' | 'cancelled' | 'no-winner';
  readonly winnerTeamIds: readonly TeamId[];
  readonly winnerPlayerIds: readonly PlayerId[];
  readonly basis: 'rule' | 'manual';
  readonly reason: string;
  readonly ruleRefs: readonly string[];
}

export interface ModeratorNote {
  readonly id: string;
  readonly text: string;
}
export interface RuleOverride {
  readonly id: string;
  readonly description: string;
  readonly reason: string;
}

/** Only changed by explicit disclosure; private resolution cannot update it. */
export interface PublicState {
  readonly playerStatuses: readonly { readonly playerId: PlayerId; readonly status: PlayerStatus }[];
  readonly announcement: string | null;
  readonly outcome: GameOutcome | null;
  readonly voting?: PublicVotingView;
}

export interface GameTimer {
  readonly durationMs: number;
  readonly remainingMs: number;
  readonly running: boolean;
  readonly deadline: Timestamp | null;
  readonly visibility: 'public' | 'moderator';
}

/** Mutable game position, used in non-recursive undo checkpoints. */
export interface GamePosition {
  readonly name: string;
  readonly category: string | null;
  readonly lifecycle: Lifecycle;
  readonly archivedFrom: Exclude<Lifecycle, 'archived'> | null;
  readonly timer: GameTimer;
  readonly players: readonly PlayerState[];
  readonly seats: readonly Seat[];
  readonly allocationMethod: 'unassigned' | 'random' | 'ordered' | 'manual';
  readonly phase: PhaseInstance | null;
  readonly resources: readonly AbilityResource[];
  readonly intents: readonly ActionIntent[];
  readonly observations: readonly Observation[];
  readonly votes: readonly VoteRecord[];
  readonly rulings: readonly ManualRuling[];
  readonly notes: readonly ModeratorNote[];
  readonly overrides: readonly RuleOverride[];
  readonly outcome: GameOutcome | null;
  readonly publicState: PublicState;
  /** Populated by the new sequential resolver only; absent in legacy/manual P0 data. */
  readonly phaseResolution?: PhaseResolution;
  readonly voting?: VotingState;
}

export interface HistoryCheckpoint {
  readonly commandId: string;
  readonly revision: Revision;
  readonly disclosureSequence: number;
  readonly before: GamePosition;
  readonly after: GamePosition;
}

export interface GameState extends GamePosition {
  readonly schemaVersion: typeof DOMAIN_SCHEMA_VERSION;
  readonly engineContract: typeof ENGINE_CONTRACT_VERSION;
  readonly id: GameId;
  readonly revision: Revision;
  readonly lastSequence: number;
  readonly createdAt: Timestamp;
  readonly updatedAt: Timestamp;
  readonly scenario: ScenarioDefinition;
  readonly mode: GameMode;
  readonly presetId: string | null;
  readonly disclosures: readonly DisclosureRecord[];
  readonly undoStack: readonly HistoryCheckpoint[];
  readonly redoStack: readonly HistoryCheckpoint[];
  readonly historyPolicy?: 'budgeted-v1';
}

export type GameEventType =
  | 'game.created'
  | 'game.renamed'
  | 'game.category-set'
  | 'setup.players-set'
  | 'setup.seating-set'
  | 'setup.allocation-set'
  | 'game.started'
  | 'game.paused'
  | 'game.resumed'
  | 'game.archived'
  | 'game.unarchived'
  | 'timer.started'
  | 'timer.paused'
  | 'timer.resumed'
  | 'timer.reset'
  | 'phase.advanced'
  | 'intent.recorded'
  | 'intent.removed'
  | 'phase.resolved'
  | 'phase.announced'
  | 'vote.recorded'
  | 'vote.opened'
  | 'vote.removed'
  | 'vote.closed'
  | 'ruling.recorded'
  | 'ruling.corrected'
  | 'role.disclosed'
  | 'observation.disclosed'
  | 'note.set'
  | 'game.finished'
  | 'game.outcome-corrected'
  | 'history.undone'
  | 'history.redone';

export interface GameEvent {
  readonly schemaVersion: typeof DOMAIN_SCHEMA_VERSION;
  readonly engineContract: typeof ENGINE_CONTRACT_VERSION;
  readonly id: string;
  readonly gameId: GameId;
  readonly commandId: string;
  readonly sequence: number;
  readonly revision: Revision;
  /** Zero-based event index within this one-revision command batch. */
  readonly index: number;
  readonly batchSize: number;
  readonly at: Timestamp;
  readonly type: GameEventType;
  readonly disclosure: Disclosure;
  readonly ruleRefs: readonly string[];
  readonly payload: JsonObject;
}

export type GameCommand =
  | { readonly type: 'rename-game'; readonly name: string }
  | { readonly type: 'set-category'; readonly category: string | null }
  | {
      readonly type: 'set-players';
      readonly players: readonly PlayerInput[];
      readonly seats: readonly Seat[];
    }
  | { readonly type: 'set-seating'; readonly seats: readonly Seat[] }
  | {
      readonly type: 'set-allocation';
      readonly allocation: readonly AllocationEntry[];
      readonly method: 'random' | 'ordered' | 'manual';
    }
  | { readonly type: 'start-game' | 'pause-game' | 'resume-game' | 'archive-game' | 'unarchive-game' }
  | { readonly type: 'start-timer'; readonly durationMs: number; readonly visibility: 'public' | 'moderator' }
  | { readonly type: 'pause-timer' | 'resume-timer' | 'reset-timer' }
  | { readonly type: 'advance-phase'; readonly nextPhaseId: PhaseId }
  | { readonly type: 'record-intent'; readonly intent: ActionIntent }
  | { readonly type: 'remove-intent'; readonly intentId: string }
  | { readonly type: 'resolve-phase' }
  | { readonly type: 'announce-phase-result'; readonly text: string }
  | { readonly type: 'record-vote'; readonly voterId: PlayerId; readonly targetId: PlayerId | null }
  | { readonly type: 'open-vote'; readonly stageId: string; readonly candidateIds: readonly PlayerId[] }
  | { readonly type: 'remove-vote'; readonly voterId: PlayerId }
  | { readonly type: 'close-vote' }
  | {
      readonly type: 'record-manual-ruling';
      readonly rulingId: string;
      readonly issueCodes: readonly string[];
      readonly reason: string;
      readonly effects: readonly ManualStateChange[];
      readonly resolvesPhase: boolean;
    }
  | {
      readonly type: 'record-correction';
      readonly rulingId: string;
      readonly issueCodes: readonly string[];
      readonly reason: string;
      readonly effects: readonly ManualStateChange[];
    }
  | { readonly type: 'record-role-disclosure'; readonly playerId: PlayerId }
  | { readonly type: 'record-observation-disclosure'; readonly observationId: string }
  | { readonly type: 'set-note'; readonly note: ModeratorNote }
  | { readonly type: 'finish-game'; readonly outcome: GameOutcome }
  | { readonly type: 'correct-outcome'; readonly outcome: GameOutcome; readonly reason: string }
  | { readonly type: 'undo-command' | 'redo-command' };

export interface CommandEnvelope {
  readonly gameId: GameId;
  readonly commandId: string;
  readonly expectedRevision: Revision;
  readonly at: Timestamp;
  readonly actor: { readonly kind: 'moderator' | 'system'; readonly id?: string };
  readonly command: GameCommand;
}

export interface ResolvedEffect {
  readonly id: string;
  readonly intentId: string;
  readonly declaredTargets: readonly PlayerId[];
  readonly effectiveTargets: readonly PlayerId[];
  readonly status: 'applied' | 'no-op' | 'blocked' | 'invalid' | 'needs-ruling';
  readonly explanationKey: string;
  readonly ruleRefs: readonly string[];
  readonly disclosure: Disclosure;
  readonly effectKind: 'eliminate' | 'revive' | 'change-team' | 'observe' | 'protect' | 'block' | 'intent';
  readonly effectIndex: number | null;
  readonly targetId: PlayerId | null;
  readonly beforeValue: string | null;
  readonly afterValue: string | null;
  readonly observationId: string | null;
  /** Present only for a prevention caused by an earlier applied phase guard. */
  readonly preventedByEffectId?: string;
}

export interface PhaseResolution {
  readonly phaseInstanceId: string;
  readonly mode: 'sequential';
  readonly at: Timestamp;
  readonly effects: readonly ResolvedEffect[];
  readonly observationIds: readonly string[];
}

export interface ResolutionPreview {
  readonly baseRevision: Revision;
  readonly phaseInstanceId: string;
  readonly status: 'ready' | 'needs-ruling' | 'rejected';
  readonly effects: readonly ResolvedEffect[];
  readonly issues: readonly EngineIssue[];
}

export type WinEvaluation =
  | { readonly status: 'ongoing' }
  | { readonly status: 'resolved'; readonly outcome: GameOutcome }
  | { readonly status: 'needs-ruling'; readonly issues: readonly EngineIssue[] };

export type EngineResult =
  | {
      readonly status: 'accepted';
      readonly baseRevision: Revision;
      readonly nextRevision: Revision;
      readonly nextState: GameState;
      readonly events: readonly GameEvent[];
      readonly warnings: readonly EngineIssue[];
    }
  | { readonly status: 'rejected'; readonly issues: readonly EngineIssue[] }
  | {
      readonly status: 'needs-ruling';
      readonly issues: readonly EngineIssue[];
      readonly preview?: ResolutionPreview;
    };

export type ReplayResult =
  | { readonly valid: true; readonly state: GameState }
  | { readonly valid: false; readonly issues: readonly EngineIssue[] };

export interface PublicPlayerView {
  readonly id: PlayerId;
  readonly name: string;
  readonly seat: number;
  readonly status: PlayerStatus;
}

export interface PublicGameView {
  readonly id: GameId;
  readonly name: string;
  readonly lifecycle: Lifecycle;
  readonly phaseName: LocalizedText | null;
  readonly players: readonly PublicPlayerView[];
  readonly announcement: string | null;
  readonly outcome:
    | (Pick<GameOutcome, 'kind' | 'winnerTeamIds' | 'winnerPlayerIds'> & {
        readonly winnerTeamNames: readonly LocalizedText[];
      })
    | null;
  readonly timer: GameTimer | null;
  readonly voting?: PublicVotingView;
}

export interface PrivateRoleView {
  readonly playerId: PlayerId;
  readonly playerName: string;
  readonly seat: number;
  readonly role: {
    readonly name: LocalizedText;
    readonly description: LocalizedText;
    readonly iconId: string;
  } | null;
  readonly team: LocalizedText | null;
  readonly abilities: readonly { readonly name: LocalizedText; readonly description: LocalizedText }[];
}

export interface PrivateObservationView {
  readonly id: string;
  readonly playerId: PlayerId;
  readonly playerName: string;
  readonly subjectPlayerName: string | null;
  readonly text: string;
  readonly fact?: ObservationFact;
}

import { cloneJson, issue, LIMITS, sameJson } from './safety';
import { evaluatePredicates, evaluateWin, validateTarget } from './rules';
import { planSequentialResolution } from './resolver';
import { budgetHistory } from './history';
import { planVotingCommand, type VotingCommand } from './voting';
import {
  extractPosition,
  findAbility,
  validateCommandEnvelope,
  validateCreateInput,
  validateEvent,
  validateGameState,
  validateOutcome,
  validateScenario,
  validateSetup,
} from './validation';
import { DOMAIN_SCHEMA_VERSION, ENGINE_CONTRACT_VERSION } from './types';
import type {
  AbilityResource,
  CommandEnvelope,
  CreateGameInput,
  DisclosureRecord,
  EngineIssue,
  EngineResult,
  GameEvent,
  GameEventType,
  GamePosition,
  GameState,
  GameTimer,
  JsonObject,
  PlayerInput,
  PlayerState,
} from './types';

const allRights = { maySpeak: true, mayVote: true, mayAct: true, mayBeTargeted: true } as const;
const rejected = (code: string): EngineResult => ({ status: 'rejected', issues: [issue(code)] });
const jsonPayload = (value: object): JsonObject => cloneJson(value) as unknown as JsonObject;

function blankPlayer(player: PlayerInput): PlayerState {
  return {
    ...player,
    initialRoleId: null,
    roleId: null,
    initialTeamId: null,
    teamId: null,
    status: 'alive',
    rights: { ...allRights },
  };
}

function resourcesFor(
  players: readonly PlayerState[],
  state: Pick<GameState, 'scenario'>,
  previous: readonly AbilityResource[] = [],
): readonly AbilityResource[] {
  const resources: AbilityResource[] = cloneJson([...previous]);
  for (const player of players)
    for (const ability of state.scenario.roles.find((role) => role.id === player.roleId)?.abilities ?? []) {
      if (!resources.some((entry) => entry.playerId === player.id && entry.abilityId === ability.id))
        resources.push({ playerId: player.id, abilityId: ability.id, uses: 0, targetHistory: [] });
    }
  return resources;
}

function pauseTimer(timer: GameTimer, at: string): GameTimer {
  return timer.running
    ? {
        ...timer,
        remainingMs: Math.max(0, Math.min(timer.durationMs, Date.parse(timer.deadline!) - Date.parse(at))),
        running: false,
        deadline: null,
      }
    : timer;
}

function initialEvent(input: CreateGameInput, state: GameState): GameEvent {
  return {
    schemaVersion: DOMAIN_SCHEMA_VERSION,
    engineContract: ENGINE_CONTRACT_VERSION,
    id: input.commandId,
    gameId: input.id,
    commandId: input.commandId,
    sequence: 1,
    revision: 1,
    index: 0,
    batchSize: 1,
    at: input.at,
    type: 'game.created',
    disclosure: { audience: 'moderator' },
    ruleRefs: [],
    payload: jsonPayload({ input, state }),
  };
}

export function createGame(rawInput: CreateGameInput): EngineResult {
  const inputValidation = validateCreateInput(rawInput);
  if (!inputValidation.valid) return { status: 'rejected', issues: inputValidation.issues };
  const input = cloneJson(rawInput);
  const scenario = validateScenario(input.scenario);
  if (!scenario.valid) return { status: 'rejected', issues: scenario.issues };
  if (!input.name.trim()) return rejected('EMPTY_NAME');
  const setup = validateSetup(input.scenario, {
    mode: input.mode,
    presetId: input.presetId,
    players: input.players,
    seats: input.seats,
    allocation: [],
  });
  if (!setup.valid) return { status: 'rejected', issues: setup.issues };
  const state: GameState = {
    schemaVersion: DOMAIN_SCHEMA_VERSION,
    engineContract: ENGINE_CONTRACT_VERSION,
    id: input.id,
    revision: 1,
    lastSequence: 1,
    createdAt: input.at,
    updatedAt: input.at,
    scenario: input.scenario,
    mode: input.mode,
    presetId: input.presetId,
    name: input.name.trim(),
    category: null,
    lifecycle: 'setup',
    archivedFrom: null,
    timer: { durationMs: 0, remainingMs: 0, running: false, deadline: null, visibility: 'moderator' },
    players: input.players.map(blankPlayer),
    seats: input.seats,
    allocationMethod: 'unassigned',
    phase: null,
    resources: [],
    intents: [],
    observations: [],
    votes: [],
    rulings: [],
    notes: [],
    overrides: [],
    outcome: null,
    publicState: {
      playerStatuses: input.players.map((player) => ({ playerId: player.id, status: 'alive' })),
      announcement: null,
      outcome: null,
    },
    disclosures: [],
    undoStack: [],
    redoStack: [],
    ...(input.historyPolicy ? { historyPolicy: input.historyPolicy } : {}),
  };
  const valid = validateGameState(state);
  if (!valid.valid) return { status: 'rejected', issues: valid.issues };
  const event = initialEvent(input, state);
  const validEvent = validateEvent(event);
  if (!validEvent.valid) return { status: 'rejected', issues: validEvent.issues };
  return {
    status: 'accepted',
    baseRevision: 0,
    nextRevision: 1,
    nextState: state,
    events: [event],
    warnings: scenario.issues.filter((entry) => entry.severity === 'warning'),
  };
}

type HistoryAction = 'record' | 'barrier' | 'undo' | 'redo';

function accepted(
  state: GameState,
  envelope: CommandEnvelope,
  position: GamePosition,
  type: GameEventType,
  disclosures: readonly DisclosureRecord[],
  historyAction: HistoryAction = 'record',
  warnings: readonly EngineIssue[] = [],
): EngineResult {
  const nextRevision = state.revision + 1;
  const nextSequence = state.lastSequence + 1;
  const before = extractPosition(state);
  let undoStack = [...state.undoStack];
  let redoStack = [...state.redoStack];
  if (historyAction === 'barrier') {
    undoStack = [];
    redoStack = [];
  } else if (historyAction === 'undo') {
    const checkpoint = undoStack.pop()!;
    redoStack.push(checkpoint);
  } else if (historyAction === 'redo') {
    const checkpoint = redoStack.pop()!;
    undoStack.push(checkpoint);
  } else {
    undoStack.push({
      commandId: envelope.commandId,
      revision: nextRevision,
      disclosureSequence: state.disclosures.at(-1)?.sequence ?? 0,
      before,
      after: cloneJson(position),
    });
    undoStack = undoStack.slice(-LIMITS.historyCheckpoints);
    redoStack = [];
  }
  let nextState: GameState = {
    schemaVersion: state.schemaVersion,
    engineContract: state.engineContract,
    id: state.id,
    revision: nextRevision,
    lastSequence: nextSequence,
    createdAt: state.createdAt,
    updatedAt: envelope.at,
    scenario: state.scenario,
    mode: state.mode,
    presetId: state.presetId,
    ...cloneJson(position),
    disclosures: [...state.disclosures, ...disclosures],
    undoStack,
    redoStack,
    ...(state.historyPolicy ? { historyPolicy: state.historyPolicy } : {}),
  };
  const resultWarnings = [...warnings];
  if (state.historyPolicy === 'budgeted-v1') {
    const history = budgetHistory(nextState);
    nextState = { ...nextState, undoStack: history.undoStack, redoStack: history.redoStack };
    if (history.removed > 0)
      resultWarnings.push({
        ...issue('HISTORY_TRIMMED', undefined, 'warning'),
        params: {
          removedCheckpoints: history.removed,
          retainedCheckpoints: history.undoStack.length + history.redoStack.length,
          maximumCheckpoints: LIMITS.historyCheckpoints,
        },
      });
  }
  const valid = validateGameState(nextState);
  if (!valid.valid) return { status: 'rejected', issues: valid.issues };
  const event: GameEvent = {
    schemaVersion: DOMAIN_SCHEMA_VERSION,
    engineContract: ENGINE_CONTRACT_VERSION,
    id: envelope.commandId,
    gameId: state.id,
    commandId: envelope.commandId,
    sequence: nextSequence,
    revision: nextRevision,
    index: 0,
    batchSize: 1,
    at: envelope.at,
    type,
    disclosure: { audience: 'moderator' },
    ruleRefs: [],
    payload: jsonPayload({
      command: envelope.command,
      actor: envelope.actor,
      position,
      disclosures,
      ...(envelope.command.type === 'correct-outcome' ? { previousOutcome: state.outcome } : {}),
    }),
  };
  const validEvent = validateEvent(event);
  if (!validEvent.valid) return { status: 'rejected', issues: validEvent.issues };
  return {
    status: 'accepted',
    baseRevision: state.revision,
    nextRevision,
    nextState: cloneJson(nextState),
    events: [event],
    warnings: resultWarnings,
  };
}

export function executeCommand(rawState: GameState, rawEnvelope: CommandEnvelope): EngineResult {
  const stateValidation = validateGameState(rawState);
  if (!stateValidation.valid) return { status: 'rejected', issues: stateValidation.issues };
  const envelopeValidation = validateCommandEnvelope(rawEnvelope);
  if (!envelopeValidation.valid) return { status: 'rejected', issues: envelopeValidation.issues };
  // The command is synchronous and the validated input is only read. Outputs are detached below.
  const state = rawState;
  const envelope = cloneJson(rawEnvelope);
  if (envelope.gameId !== state.id) return rejected('GAME_MISMATCH');
  if (envelope.expectedRevision !== state.revision) return rejected('STALE_REVISION');
  if (envelope.at < state.updatedAt) return rejected('CLOCK_BEFORE_STATE');
  if (
    [...state.undoStack, ...state.redoStack].some((entry) => entry.commandId === envelope.commandId) ||
    state.disclosures.some((entry) => entry.id === envelope.commandId)
  )
    return rejected('COMMAND_ID_REUSED');
  const command = envelope.command;
  const position = extractPosition(state);
  const accept = (
    next: GamePosition,
    type: GameEventType,
    disclosures: readonly DisclosureRecord[] = [],
    history: HistoryAction = 'record',
    warnings: readonly EngineIssue[] = [],
  ): EngineResult => accepted(state, envelope, next, type, disclosures, history, warnings);
  const disclosure = (
    kind: DisclosureRecord['kind'],
    factId: string,
    playerId?: string,
  ): DisclosureRecord => ({
    id: envelope.commandId,
    kind,
    factId,
    at: envelope.at,
    sequence: state.lastSequence + 1,
    audience: playerId ? { audience: 'player', playerId } : { audience: 'public' },
  });
  const acceptVoting = (command: VotingCommand): EngineResult => {
    const scenario = validateScenario(state.scenario);
    if (scenario.unsupportedCapabilities.length)
      return { status: 'needs-ruling', issues: [issue('UNSUPPORTED_CAPABILITY', undefined, 'needs-ruling')] };
    const plan = planVotingCommand(state, position, command, envelope.at);
    if (plan.status !== 'accepted') return plan;
    return accept(
      plan.position,
      plan.eventType,
      plan.publicFactId ? [disclosure('vote', plan.publicFactId)] : [],
      plan.publicFactId ? 'barrier' : 'record',
    );
  };
  const setupLocked = state.lifecycle !== 'setup' || state.disclosures.length > 0;
  if (
    state.lifecycle === 'archived' &&
    !['unarchive-game', 'rename-game', 'set-category'].includes(command.type)
  )
    return rejected('GAME_ARCHIVED');
  switch (command.type) {
    case 'rename-game':
      if (!command.name.trim()) return rejected('EMPTY_NAME');
      return accept({ ...position, name: command.name.trim() }, 'game.renamed');
    case 'set-category':
      return accept({ ...position, category: command.category?.trim() || null }, 'game.category-set');
    case 'set-players': {
      if (setupLocked) return rejected('SETUP_LOCKED');
      const validation = validateSetup(state.scenario, {
        mode: state.mode,
        presetId: state.presetId,
        players: command.players,
        seats: command.seats,
        allocation: [],
      });
      if (!validation.valid) return { status: 'rejected', issues: validation.issues };
      return accept(
        {
          ...position,
          players: command.players.map(blankPlayer),
          seats: command.seats,
          allocationMethod: 'unassigned',
          resources: [],
          publicState: {
            ...position.publicState,
            playerStatuses: command.players.map((player) => ({ playerId: player.id, status: 'alive' })),
          },
        },
        'setup.players-set',
      );
    }
    case 'set-seating': {
      if (setupLocked) return rejected('SETUP_LOCKED');
      const validation = validateSetup(state.scenario, {
        mode: state.mode,
        presetId: state.presetId,
        players: state.players.map(({ id, name }) => ({ id, name })),
        seats: command.seats,
        allocation: [],
      });
      if (!validation.valid) return { status: 'rejected', issues: validation.issues };
      return accept({ ...position, seats: command.seats }, 'setup.seating-set');
    }
    case 'set-allocation': {
      if (setupLocked) return rejected('SETUP_LOCKED');
      if (!command.allocation.length) return rejected('ALLOCATION_REQUIRED');
      const validation = validateSetup(state.scenario, {
        mode: state.mode,
        presetId: state.presetId,
        players: state.players.map(({ id, name }) => ({ id, name })),
        seats: state.seats,
        allocation: command.allocation,
      });
      if (!validation.valid) return { status: 'rejected', issues: validation.issues };
      const byPlayer = new Map(command.allocation.map((entry) => [entry.playerId, entry.roleId]));
      const players = state.players.map((player) => {
        const roleId = byPlayer.get(player.id)!;
        const teamId = state.scenario.roles.find((role) => role.id === roleId)!.teamId;
        return { ...player, initialRoleId: roleId, roleId, initialTeamId: teamId, teamId };
      });
      return accept(
        { ...position, players, allocationMethod: command.method, resources: resourcesFor(players, state) },
        'setup.allocation-set',
      );
    }
    case 'start-game': {
      if (state.lifecycle !== 'setup') return rejected('GAME_NOT_IN_SETUP');
      if (state.players.some((player) => player.roleId === null) || state.allocationMethod === 'unassigned')
        return rejected('ALLOCATION_REQUIRED');
      return accept(
        {
          ...position,
          lifecycle: 'active',
          phase: {
            id: 'phase:1',
            phaseId: state.scenario.initialPhaseId,
            number: 1,
            startedAt: envelope.at,
            resolved: false,
            announced: false,
          },
        },
        'game.started',
      );
    }
    case 'pause-game':
      if (state.lifecycle !== 'active') return rejected('GAME_NOT_ACTIVE');
      return accept(
        { ...position, lifecycle: 'paused', timer: pauseTimer(state.timer, envelope.at) },
        'game.paused',
      );
    case 'resume-game':
      if (state.lifecycle !== 'paused') return rejected('GAME_NOT_PAUSED');
      return accept({ ...position, lifecycle: 'active' }, 'game.resumed');
    case 'archive-game':
      if (state.lifecycle === 'archived') return rejected('GAME_ARCHIVED');
      return accept(
        {
          ...position,
          lifecycle: 'archived',
          archivedFrom: state.lifecycle,
          timer: pauseTimer(state.timer, envelope.at),
        },
        'game.archived',
      );
    case 'unarchive-game':
      if (state.lifecycle !== 'archived' || state.archivedFrom === null) return rejected('GAME_NOT_ARCHIVED');
      return accept({ ...position, lifecycle: state.archivedFrom, archivedFrom: null }, 'game.unarchived');
    case 'start-timer': {
      if (state.lifecycle !== 'active') return rejected('GAME_NOT_ACTIVE');
      if (command.durationMs <= 0) return rejected('TIMER_DURATION');
      const timer: GameTimer = {
        durationMs: command.durationMs,
        remainingMs: command.durationMs,
        running: true,
        deadline: new Date(Date.parse(envelope.at) + command.durationMs).toISOString(),
        visibility: command.visibility,
      };
      return accept({ ...position, timer }, 'timer.started');
    }
    case 'pause-timer':
      if (!state.timer.running) return rejected('TIMER_NOT_RUNNING');
      return accept({ ...position, timer: pauseTimer(state.timer, envelope.at) }, 'timer.paused');
    case 'resume-timer':
      if (state.lifecycle !== 'active') return rejected('GAME_NOT_ACTIVE');
      if (state.timer.running || state.timer.remainingMs <= 0) return rejected('TIMER_NOT_RESUMABLE');
      return accept(
        {
          ...position,
          timer: {
            ...state.timer,
            running: true,
            deadline: new Date(Date.parse(envelope.at) + state.timer.remainingMs).toISOString(),
          },
        },
        'timer.resumed',
      );
    case 'reset-timer':
      return accept(
        {
          ...position,
          timer: { ...state.timer, remainingMs: state.timer.durationMs, running: false, deadline: null },
        },
        'timer.reset',
      );
    case 'advance-phase': {
      if (state.lifecycle !== 'active' || !state.phase) return rejected('GAME_NOT_ACTIVE');
      const definition = state.scenario.phases.find((phase) => phase.id === state.phase!.phaseId)!;
      if (!state.phase.resolved) return rejected('PHASE_NOT_RESOLVED');
      if (definition.requiresAnnouncement && !state.phase.announced) return rejected('ANNOUNCEMENT_REQUIRED');
      const candidates = definition.transitions.filter((transition) => transition.to === command.nextPhaseId);
      if (!candidates.length) return rejected('ILLEGAL_PHASE_TRANSITION');
      const guarded = evaluatePredicates(
        state,
        candidates.map((transition) => transition.when),
      );
      if (!guarded.valid) return { status: 'needs-ruling', issues: guarded.issues };
      if (!guarded.values.some(Boolean)) return rejected('TRANSITION_CONDITION');
      const number = state.phase.number + 1;
      const {
        phaseResolution: _previousResult,
        voting: _previousVoting,
        ...withoutPreviousResult
      } = position;
      const { voting: _previousPublicVoting, ...publicWithoutVoting } = state.publicState;
      return accept(
        {
          ...withoutPreviousResult,
          phase: {
            id: `phase:${number}`,
            phaseId: command.nextPhaseId,
            number,
            startedAt: envelope.at,
            resolved: false,
            announced: false,
          },
          intents: [],
          votes: [],
          publicState: publicWithoutVoting,
          timer: pauseTimer(state.timer, envelope.at),
        },
        'phase.advanced',
        [],
        state.publicState.voting ? 'barrier' : 'record',
      );
    }
    case 'record-intent': {
      if (state.lifecycle !== 'active' || !state.phase || state.phase.resolved)
        return rejected('PHASE_NOT_COLLECTING');
      if (command.intent.submittedAt !== envelope.at) return rejected('INTENT_TIMESTAMP');
      if (
        state.intents.some(
          (intent) =>
            intent.id === command.intent.id ||
            (intent.actorPlayerId === command.intent.actorPlayerId &&
              intent.abilityId === command.intent.abilityId),
        )
      )
        return rejected('DUPLICATE_INTENT');
      const validation = validateTarget(state, command.intent, 'submission');
      if (!validation.valid) return { status: 'rejected', issues: validation.issues };
      const ability = findAbility(state.scenario, command.intent.abilityId)!;
      const resources =
        command.intent.decision === 'pass'
          ? state.resources
          : state.resources.map((resource) =>
              resource.playerId === command.intent.actorPlayerId &&
              resource.abilityId === command.intent.abilityId
                ? {
                    ...resource,
                    uses: resource.uses + (ability.consumeOn === 'submission' ? 1 : 0),
                    targetHistory: [
                      ...resource.targetHistory,
                      { phaseInstanceId: state.phase!.id, playerIds: command.intent.declaredTargets },
                    ],
                  }
                : resource,
            );
      return accept(
        { ...position, intents: [...state.intents, command.intent], resources },
        'intent.recorded',
      );
    }
    case 'remove-intent': {
      if (state.lifecycle !== 'active' || !state.phase || state.phase.resolved)
        return rejected('PHASE_NOT_COLLECTING');
      const intent = state.intents.find((entry) => entry.id === command.intentId);
      if (!intent) return rejected('UNKNOWN_INTENT');
      const ability = findAbility(state.scenario, intent.abilityId)!;
      const resources =
        intent.decision === 'pass'
          ? state.resources
          : state.resources.map((resource) =>
              resource.playerId === intent.actorPlayerId && resource.abilityId === intent.abilityId
                ? {
                    ...resource,
                    uses: Math.max(0, resource.uses - (ability.consumeOn === 'submission' ? 1 : 0)),
                    targetHistory: resource.targetHistory.filter(
                      (entry) => entry.phaseInstanceId !== state.phase!.id,
                    ),
                  }
                : resource,
            );
      return accept(
        { ...position, intents: state.intents.filter((entry) => entry.id !== intent.id), resources },
        'intent.removed',
      );
    }
    case 'resolve-phase': {
      if (state.scenario.phases.find((phase) => phase.id === state.phase?.phaseId)?.voting)
        return rejected('VOTE_CLOSURE_REQUIRED');
      const plan = planSequentialResolution(state, envelope.at);
      if (plan.preview.status === 'rejected') return { status: 'rejected', issues: plan.preview.issues };
      if (plan.preview.status !== 'ready' || !plan.position)
        return { status: 'needs-ruling', issues: plan.preview.issues, preview: plan.preview };
      return accept(plan.position, 'phase.resolved', [], 'record', plan.preview.issues);
    }
    case 'announce-phase-result': {
      if (state.lifecycle !== 'active' || !state.phase || !state.phase.resolved || state.phase.announced)
        return rejected('PHASE_NOT_ANNOUNCEABLE');
      return accept(
        {
          ...position,
          phase: {
            ...state.phase,
            announced: true,
            ...('correctionPending' in state.phase ? { correctionPending: false } : {}),
          },
          publicState: {
            ...state.publicState,
            playerStatuses: state.players.map((player) => ({ playerId: player.id, status: player.status })),
            announcement: command.text,
          },
        },
        'phase.announced',
        [disclosure('announcement', state.phase.id)],
        'barrier',
      );
    }
    case 'record-vote': {
      if (state.lifecycle !== 'active' || !state.phase || state.phase.resolved)
        return rejected('PHASE_NOT_COLLECTING');
      const definition = state.scenario.phases.find((phase) => phase.id === state.phase!.phaseId)!;
      if (definition.voting) return acceptVoting(command);
      if (definition.kind !== 'vote' && definition.kind !== 'day') return rejected('NOT_A_VOTING_PHASE');
      const voter = state.players.find((player) => player.id === command.voterId);
      if (!voter || !voter.rights.mayVote || voter.status !== 'alive') return rejected('VOTER_CANNOT_VOTE');
      if (command.targetId !== null && !state.players.some((player) => player.id === command.targetId))
        return rejected('UNKNOWN_TARGET');
      const vote = { phaseInstanceId: state.phase.id, voterId: command.voterId, targetId: command.targetId };
      return accept(
        { ...position, votes: [...state.votes.filter((entry) => entry.voterId !== vote.voterId), vote] },
        'vote.recorded',
      );
    }
    case 'open-vote':
    case 'remove-vote':
    case 'close-vote':
      return acceptVoting(command);
    case 'record-manual-ruling':
    case 'record-correction': {
      if (!['active', 'paused'].includes(state.lifecycle) || !state.phase)
        return rejected('GAME_NOT_RUNNING');
      if (!command.reason.trim()) return rejected('REASON_REQUIRED');
      if (state.rulings.some((ruling) => ruling.id === command.rulingId)) return rejected('DUPLICATE_RULING');
      if (command.type === 'record-manual-ruling' && state.phase.announced)
        return rejected('PHASE_ALREADY_DISCLOSED');
      if (command.type === 'record-correction' && !state.phase.resolved)
        return rejected('PHASE_NOT_RESOLVED');
      let players = [...state.players];
      let resources = [...state.resources];
      for (const effect of command.effects) {
        if (!players.some((player) => player.id === effect.playerId)) return rejected('UNKNOWN_PLAYER');
        if (effect.kind === 'set-status')
          players = players.map((player) =>
            player.id === effect.playerId ? { ...player, status: effect.status } : player,
          );
        if (effect.kind === 'set-team') {
          if (!state.scenario.teams.some((team) => team.id === effect.teamId))
            return rejected('UNKNOWN_TEAM');
          players = players.map((player) =>
            player.id === effect.playerId ? { ...player, teamId: effect.teamId } : player,
          );
        }
        if (effect.kind === 'set-role') {
          if (!state.scenario.roles.some((role) => role.id === effect.roleId))
            return rejected('UNKNOWN_ROLE');
          players = players.map((player) =>
            player.id === effect.playerId ? { ...player, roleId: effect.roleId } : player,
          );
          resources = [...resourcesFor(players, state, resources)];
        }
        if (effect.kind === 'set-rights')
          players = players.map((player) =>
            player.id === effect.playerId ? { ...player, rights: effect.rights } : player,
          );
        if (effect.kind === 'set-uses') {
          if (
            !resources.some(
              (resource) => resource.playerId === effect.playerId && resource.abilityId === effect.abilityId,
            )
          )
            return rejected('MISSING_RESOURCE');
          const ability = findAbility(state.scenario, effect.abilityId)!;
          if (ability.maxUses !== null && effect.uses > ability.maxUses) return rejected('RESOURCE_LIMIT');
          resources = resources.map((resource) =>
            resource.playerId === effect.playerId && resource.abilityId === effect.abilityId
              ? { ...resource, uses: effect.uses }
              : resource,
          );
        }
      }
      const ruling = {
        id: command.rulingId,
        phaseInstanceId: state.phase.id,
        issueCodes: command.issueCodes,
        reason: command.reason.trim(),
        at: envelope.at,
        effects: command.effects,
        ...(command.type === 'record-correction' ? { kind: 'correction' as const } : {}),
      };
      const nextPhase =
        command.type === 'record-correction'
          ? { ...state.phase, announced: false, correctionPending: true }
          : { ...state.phase, resolved: state.phase.resolved || command.resolvesPhase };
      return accept(
        { ...position, players, resources, rulings: [...state.rulings, ruling], phase: nextPhase },
        command.type === 'record-correction' ? 'ruling.corrected' : 'ruling.recorded',
      );
    }
    case 'record-role-disclosure': {
      if (!['setup', 'active', 'paused'].includes(state.lifecycle)) return rejected('GAME_NOT_RUNNING');
      const player = state.players.find((entry) => entry.id === command.playerId);
      if (!player?.roleId) return rejected('ROLE_NOT_ASSIGNED');
      return accept(position, 'role.disclosed', [disclosure('role', player.id, player.id)], 'barrier');
    }
    case 'record-observation-disclosure': {
      if (!['active', 'paused'].includes(state.lifecycle)) return rejected('GAME_NOT_RUNNING');
      const observation = state.observations.find((entry) => entry.id === command.observationId);
      if (!observation) return rejected('UNKNOWN_OBSERVATION');
      return accept(
        position,
        'observation.disclosed',
        [disclosure('observation', observation.id, observation.playerId)],
        'barrier',
      );
    }
    case 'set-note':
      return accept(
        { ...position, notes: [...state.notes.filter((note) => note.id !== command.note.id), command.note] },
        'note.set',
      );
    case 'finish-game': {
      if (!['active', 'paused'].includes(state.lifecycle)) return rejected('GAME_NOT_RUNNING');
      const outcomeValidation = validateOutcome(
        command.outcome,
        new Set(state.players.map((player) => player.id)),
        new Set(state.scenario.teams.map((team) => team.id)),
      );
      if (!outcomeValidation.valid) return { status: 'rejected', issues: outcomeValidation.issues };
      if (command.outcome.basis === 'rule') {
        const evaluated = evaluateWin(state, 'manual');
        if (evaluated.status !== 'resolved' || !sameJson(evaluated.outcome, command.outcome))
          return rejected('UNSUPPORTED_RULE_OUTCOME');
      }
      const { voting: unfinishedPublicVote, ...publicWithoutOpenVote } = state.publicState;
      const publicAtFinish =
        unfinishedPublicVote?.status === 'open' ? publicWithoutOpenVote : state.publicState;
      return accept(
        {
          ...position,
          lifecycle: 'finished',
          outcome: command.outcome,
          timer: pauseTimer(state.timer, envelope.at),
          publicState: {
            ...publicAtFinish,
            playerStatuses: state.players.map((player) => ({ playerId: player.id, status: player.status })),
            outcome: command.outcome,
          },
        },
        'game.finished',
        [disclosure('announcement', 'outcome')],
        'barrier',
      );
    }
    case 'correct-outcome': {
      if (state.lifecycle !== 'finished') return rejected('GAME_NOT_FINISHED');
      if (!command.reason.trim()) return rejected('REASON_REQUIRED');
      const outcomeValidation = validateOutcome(
        command.outcome,
        new Set(state.players.map((player) => player.id)),
        new Set(state.scenario.teams.map((team) => team.id)),
      );
      if (!outcomeValidation.valid) return { status: 'rejected', issues: outcomeValidation.issues };
      if (command.outcome.basis !== 'manual') return rejected('CORRECTION_REQUIRES_MANUAL_OUTCOME');
      if (sameJson(command.outcome, state.outcome)) return rejected('OUTCOME_UNCHANGED');
      return accept(
        {
          ...position,
          outcome: command.outcome,
          publicState: { ...state.publicState, outcome: command.outcome },
        },
        'game.outcome-corrected',
        [disclosure('announcement', 'outcome')],
        'barrier',
      );
    }
    case 'undo-command': {
      const checkpoint = state.undoStack.at(-1);
      if (!checkpoint) return rejected('NOTHING_TO_UNDO');
      if (checkpoint.disclosureSequence !== (state.disclosures.at(-1)?.sequence ?? 0))
        return rejected('DISCLOSURE_BARRIER');
      return accept(checkpoint.before, 'history.undone', [], 'undo');
    }
    case 'redo-command': {
      const checkpoint = state.redoStack.at(-1);
      if (!checkpoint) return rejected('NOTHING_TO_REDO');
      if (checkpoint.disclosureSequence !== (state.disclosures.at(-1)?.sequence ?? 0))
        return rejected('DISCLOSURE_BARRIER');
      return accept(checkpoint.after, 'history.redone', [], 'redo');
    }
  }
}

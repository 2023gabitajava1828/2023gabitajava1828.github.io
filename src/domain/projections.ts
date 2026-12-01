import { cloneJson } from './safety';
import type { GameState, PrivateObservationView, PrivateRoleView, PublicGameView } from './types';

const genericPhaseLabels = {
  intro: { fa: 'معارفه', en: 'Introduction' },
  day: { fa: 'روز', en: 'Day' },
  night: { fa: 'شب', en: 'Night' },
  vote: { fa: 'رای‌گیری', en: 'Voting' },
  custom: { fa: 'مرحله ویژه', en: 'Special phase' },
} as const;

/** Allowlist projection: it cannot expose roles, teams, intents, notes or unannounced status changes. */
export function projectPublicGame(state: GameState): PublicGameView {
  const phase = state.scenario.phases.find((entry) => entry.id === state.phase?.phaseId);
  return cloneJson({
    id: state.id,
    name: state.name,
    lifecycle: state.lifecycle,
    phaseName: phase ? ('publicLabel' in phase ? phase.publicLabel! : genericPhaseLabels[phase.kind]) : null,
    players: [...state.seats]
      .sort((a, b) => a.number - b.number)
      .map((seat) => {
        const player = state.players.find((entry) => entry.id === seat.playerId)!;
        return {
          id: player.id,
          name: player.name,
          seat: seat.number,
          status: state.publicState.playerStatuses.find((entry) => entry.playerId === player.id)!.status,
        };
      }),
    announcement: state.publicState.announcement,
    outcome: state.publicState.outcome
      ? {
          kind: state.publicState.outcome.kind,
          winnerTeamIds: state.publicState.outcome.winnerTeamIds,
          winnerPlayerIds: state.publicState.outcome.winnerPlayerIds,
          winnerTeamNames: state.publicState.outcome.winnerTeamIds.map(
            (id) => state.scenario.teams.find((team) => team.id === id)!.name,
          ),
        }
      : null,
    timer: state.timer.visibility === 'public' ? state.timer : null,
    ...(state.publicState.voting
      ? {
          voting: {
            ballotId: state.publicState.voting.ballotId,
            stageId: state.publicState.voting.stageId,
            publicLabel: state.publicState.voting.publicLabel
              ? { fa: state.publicState.voting.publicLabel.fa, en: state.publicState.voting.publicLabel.en }
              : null,
            round: state.publicState.voting.round,
            candidateIds: [...state.publicState.voting.candidateIds],
            status: state.publicState.voting.status,
            tally: state.publicState.voting.tally
              ? {
                  counts: state.publicState.voting.tally.counts.map((count) => ({
                    playerId: count.playerId,
                    votes: count.votes,
                  })),
                  abstentions: state.publicState.voting.tally.abstentions,
                  ballots: state.publicState.voting.tally.ballots,
                  denominator: state.publicState.voting.tally.denominator,
                  selectedPlayerIds: [...state.publicState.voting.tally.selectedPlayerIds],
                  tiedPlayerIds: [...state.publicState.voting.tally.tiedPlayerIds],
                  disposition: state.publicState.voting.tally.disposition,
                  nextStageId: state.publicState.voting.tally.nextStageId,
                }
              : null,
          },
        }
      : {}),
  });
}

/** This returns one player's card only. The UI must save a disclosure command before rendering it. */
export function projectPrivateRole(state: GameState, playerId: string): PrivateRoleView | null {
  const player = state.players.find((entry) => entry.id === playerId);
  if (!player) return null;
  const role = state.scenario.roles.find((entry) => entry.id === player.roleId);
  const team = state.scenario.teams.find((entry) => entry.id === player.teamId);
  return cloneJson({
    playerId: player.id,
    playerName: player.name,
    seat: state.seats.find((seat) => seat.playerId === player.id)!.number,
    role: role ? { name: role.name, description: role.description, iconId: role.iconId } : null,
    team: team?.name ?? null,
    abilities:
      role?.abilities.map((ability) => ({ name: ability.name, description: ability.description })) ?? [],
  });
}

/** One frozen fact for its intended recipient; the caller saves disclosure before presentation. */
export function projectPrivateObservation(
  state: GameState,
  observationId: string,
  playerId: string,
): PrivateObservationView | null {
  const observation = state.observations.find(
    (entry) => entry.id === observationId && entry.playerId === playerId,
  );
  const player = state.players.find((entry) => entry.id === playerId);
  if (!observation || !player) return null;
  return cloneJson({
    id: observation.id,
    playerId: player.id,
    playerName: player.name,
    subjectPlayerName: state.players.find((entry) => entry.id === observation.subjectPlayerId)?.name ?? null,
    text: observation.text,
    ...(observation.fact ? { fact: observation.fact } : {}),
  });
}

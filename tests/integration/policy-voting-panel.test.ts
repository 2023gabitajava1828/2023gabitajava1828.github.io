import { afterEach, describe, expect, it, vi } from 'vitest';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import type { GameState } from '../../src/domain';
import { run } from '../domain/fixtures';
import { castBallots, votingGame, votingStage } from '../domain/voting-fixtures';
import { HookHarness } from './hookHarness';

const bridge = vi.hoisted(() => ({ command: vi.fn() }));
vi.mock('react', async () => ({
  ...(await vi.importActual<typeof import('react')>('react')),
  ...(await import('./hookHarness')).mockReactHooks,
}));
vi.mock('../../src/app/AppProvider', () => ({
  useApp: () => ({ saving: false, command: bridge.command }),
}));
vi.mock('../../src/ui/preferences', () => ({
  usePrefs: () => ({ t: (_fa: string, en: string) => en, n: String, prefs: { language: 'en' } }),
}));
import { PolicyVotingPanel } from '../../src/features/PolicyVotingPanel';

type Props = Record<string, any>;
function elements(value: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(value)) return value.flatMap(elements);
  if (!isValidElement<Props>(value)) return [];
  return [value, ...elements(value.props.children)];
}
function text(value: ReactNode): string {
  if (Array.isArray(value)) return value.map(text).join('');
  if (isValidElement<Props>(value)) return text(value.props.children);
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}
const mounted: HookHarness<ReactNode>[] = [];
function render(game: GameState) {
  const runner = new HookHarness<ReactNode>(() => PolicyVotingPanel({ game }));
  mounted.push(runner);
  runner.render();
  return runner;
}
afterEach(() => {
  mounted.splice(0).forEach((runner) => runner.unmount());
  bridge.command.mockReset();
});

function tiedRound() {
  let game = votingGame(4, [
    votingStage({
      tie: 'revote',
      maxRounds: 2,
      threshold: { minimumVotes: 1, numerator: 0, denominator: 1, comparison: 'gte' },
    }),
  ]);
  game = run(game, { type: 'open-vote', stageId: 'decision', candidateIds: ['p1', 'p2'] }).state;
  game = castBallots(game, ['p1', 'p2', 'p1', 'p2']);
  return run(game, { type: 'close-vote' }).state;
}

describe('configured voting controls', () => {
  it('starts a revote with only the tied candidates and the next round', () => {
    const game = tiedRound();
    const runner = render(game);
    expect(text(runner.value)).toContain('Round 2');
    const choices = elements(runner.value).filter((entry) => entry.type === 'input');
    expect(choices.map((entry) => entry.props.checked)).toEqual([true, true, false, false]);
    expect(elements(runner.value).find((entry) => entry.type === 'fieldset')!.props.disabled).toBe(true);
    elements(runner.value)
      .find((entry) => entry.props.children === 'Open the revote')!
      .props.onClick();
    expect(bridge.command).toHaveBeenCalledExactlyOnceWith(game, {
      type: 'open-vote',
      stageId: 'decision',
      candidateIds: ['p1', 'p2'],
    });
  });

  it('shows the actual last round after a tie exhausts its allowed rounds', () => {
    let game = tiedRound();
    game = run(game, { type: 'open-vote', stageId: 'decision', candidateIds: ['p1', 'p2'] }).state;
    game = castBallots(game, ['p1', 'p2', 'p1', 'p2']);
    game = run(game, { type: 'close-vote' }).state;
    const runner = render(game);
    expect(text(runner.value)).toContain('Round 2');
    expect(text(runner.value)).toContain('No player was selected.');
    expect(text(runner.value)).not.toContain('Open the revote');
    expect(text(runner.value)).not.toContain('Round 3');
  });

  it('retains a stopped tie as history without offering a future round', () => {
    const game = run(tiedRound(), {
      type: 'finish-game',
      outcome: {
        kind: 'draw',
        winnerTeamIds: [],
        winnerPlayerIds: [],
        basis: 'manual',
        reason: 'Synthetic stopped vote',
        ruleRefs: [],
      },
    }).state;
    const runner = render(game);
    expect(text(runner.value)).toContain('Round 1');
    expect(text(runner.value)).toContain('A tie was recorded; voting is stopped.');
    expect(text(runner.value)).not.toContain('voting will repeat');
    expect(text(runner.value)).not.toContain('Open the revote');
  });

  it('lets the moderator remove a recorded ballot whose voter lost closing eligibility', () => {
    let game = votingGame(4, [votingStage({ eligibilityMoment: 'closing' })]);
    game = run(game, { type: 'open-vote', stageId: 'decision', candidateIds: ['p1', 'p2'] }).state;
    game = run(game, { type: 'record-vote', voterId: 'p1', targetId: 'p2' }).state;
    game = run(game, {
      type: 'record-manual-ruling',
      rulingId: 'voter-left',
      issueCodes: [],
      reason: 'Synthetic eligibility change',
      resolvesPhase: false,
      effects: [{ kind: 'set-status', playerId: 'p1', status: 'eliminated' }],
    }).state;
    const runner = render(game);
    const stale = elements(runner.value).find(
      (entry) => entry.type === 'select' && entry.props.value === 'player:p2',
    );
    expect(stale?.props.disabled).toBe(true);
    const remove = elements(runner.value).find((entry) => entry.props.children === 'Remove ballot')!;
    expect(remove.props.disabled).toBe(false);
    remove.props.onClick();
    expect(bridge.command).toHaveBeenCalledExactlyOnceWith(game, { type: 'remove-vote', voterId: 'p1' });
  });
});

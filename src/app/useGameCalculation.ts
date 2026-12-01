import { useEffect, useState } from 'react';
import type { GameState, ResolutionPreview, WinEvaluation } from '../domain/types';
import { useApp } from './AppProvider';

type Result<T> = { value: T | null; loading: boolean };
export function useGameCalculation(
  game: GameState,
  kind: 'resolvePhase',
  enabled: boolean,
): Result<ResolutionPreview>;
export function useGameCalculation(
  game: GameState,
  kind: 'evaluateWin',
  enabled: boolean,
): Result<WinEvaluation>;
export function useGameCalculation(
  game: GameState,
  kind: 'resolvePhase' | 'evaluateWin',
  enabled: boolean,
): Result<ResolutionPreview | WinEvaluation> {
  const app = useApp();
  const [value, setValue] = useState<ResolutionPreview | WinEvaluation | null>(null),
    [loading, setLoading] = useState(false);
  useEffect(() => {
    setValue(null);
    if (!enabled) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const request =
      kind === 'resolvePhase'
        ? app.compute('resolvePhase', { state: game }, { signal: controller.signal })
        : app.compute('evaluateWin', { state: game, checkpoint: 'manual' }, { signal: controller.signal });
    void request
      .then((result) => {
        if (!controller.signal.aborted) setValue(result);
      })
      .catch((error) => {
        if (!controller.signal.aborted) app.report(error);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
    // A revision pins the entire immutable game; presentation/context renders do not recompute it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.id, game.revision, kind, enabled, app.session]);
  return { value, loading };
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../app/AppProvider';
import { readAllGameEvents } from '../app/history';
import {
  aggregateStatistics,
  deriveTimeline,
  type GameTimeline,
  type TimelineResult,
} from '../app/statistics';
import { downloadBlob } from '../app/utilities';
import type { GameEvent, LocalizedText } from '../domain/types';
import { Badge, Button, Empty, PageTitle } from '../ui/components';
import { usePrefs } from '../ui/preferences';

type LoadedHistory = {
  gameId: string;
  name: string;
  result: TimelineResult | { status: 'unknown'; reason: 'HISTORY_READ_FAILED' };
};
export function StatsPage() {
  const { games, store, session } = useApp();
  const { t, n, prefs, date } = usePrefs();
  const [reload, setReload] = useState(0);
  const scope = useMemo(
    () => ({ games, store, session, asOf: new Date().toISOString(), reload }),
    [games, store, session, reload],
  );
  const current = useRef(scope);
  current.current = scope;
  const [view, setView] = useState<{ scope: typeof scope; rows: LoadedHistory[]; loading: boolean }>({
    scope,
    rows: [],
    loading: true,
  });
  useEffect(() => {
    const controller = new AbortController();
    const rows: LoadedHistory[] = [];
    const isCurrent = () => !controller.signal.aborted && current.current === scope;
    setView({ scope, rows: [], loading: !!scope.store && !!scope.session });
    if (!scope.store || !scope.session) return () => controller.abort();
    const db = scope.store,
      workspace = scope.session;
    void (async () => {
      for (const game of scope.games) {
        if (!isCurrent()) return;
        let events: GameEvent[] | null = null;
        try {
          events = await readAllGameEvents(db, workspace, game.id);
          if (!isCurrent()) return;
          rows.push({ gameId: game.id, name: game.name, result: deriveTimeline(game, events, scope.asOf) });
        } catch {
          if (!isCurrent()) return;
          rows.push({
            gameId: game.id,
            name: game.name,
            result: { status: 'unknown', reason: 'HISTORY_READ_FAILED' },
          });
        } finally {
          events = null;
        }
        if (isCurrent()) setView({ scope, rows: [...rows], loading: true });
      }
      if (isCurrent()) setView({ scope, rows: [...rows], loading: false });
    })();
    return () => controller.abort();
  }, [scope]);
  const visible = view.scope === scope ? view : { scope, rows: [], loading: !!store && !!session };
  const known = useMemo(
    () => visible.rows.flatMap((row) => (row.result.status === 'known' ? [row.result.value] : [])),
    [visible.rows],
  );
  const stats = useMemo(() => aggregateStatistics(known), [known]);
  const byId = new Map(visible.rows.map((row) => [row.gameId, row]));
  const unknownCount = visible.rows.filter((row) => row.result.status === 'unknown').length;
  const label = (value: LocalizedText) => value[prefs.language] || value.fa || value.en;
  const mode = (value: string) =>
    value === 'standard'
      ? t('استاندارد نسخه', 'Version standard')
      : value === 'custom'
        ? t('شخصی', 'Custom')
        : t('تقسیم نقش', 'Distributor');
  const duration = (ms: number) => {
    const seconds = Math.floor(ms / 1000);
    return `${n(Math.floor(seconds / 3600))} ${t('ساعت', 'h')} ${n(Math.floor((seconds % 3600) / 60))} ${t('دقیقه', 'min')} ${n(seconds % 60)} ${t('ثانیه', 's')}`;
  };
  const count = (value: number | null) => (value === null ? t('نامعلوم', 'Unknown') : n(value));
  const stateLabel = (g: GameTimeline) =>
    g.outcome
      ? g.outcome.kind === 'winners'
        ? t('برنده ثبت‌شده', 'Recorded winners')
        : g.outcome.kind === 'draw'
          ? t('مساوی', 'Draw')
          : g.outcome.kind === 'cancelled'
            ? t('لغوشده', 'Cancelled')
            : t('بدون برنده', 'No winner')
      : g.lifecycle === 'active'
        ? t('فعال؛ تا زمان خواندن', 'Active; through read time')
        : g.lifecycle === 'paused'
          ? t('متوقف', 'Paused')
          : g.lifecycle === 'setup'
            ? t('آماده‌سازی', 'Setup')
            : t('بایگانی', 'Archived');
  const issue = (reason: string) =>
    t(
      ...((
        {
          HISTORY_EMPTY: ['تاریخچه موجود نیست', 'No journal available'],
          HISTORY_GAP: ['تاریخچه پیوسته و کامل نیست', 'Journal is incomplete or out of order'],
          HISTORY_HEAD_MISMATCH: [
            'تاریخچه با نسخه خوانده‌شده بازی برابر نیست؛ دوباره بخوانید',
            'Journal does not match this snapshot; reload',
          ],
          HISTORY_POSITION_INVALID: [
            'وضعیت لازم در تاریخچه معتبر نیست',
            'Required journal position is invalid',
          ],
          HISTORY_CLOCK_INVALID: ['زمان ثبت‌شده ناسازگار است', 'Recorded timestamps are inconsistent'],
          HISTORY_PHASE_UNKNOWN: [
            'مرحله تاریخچه در نسخه سناریو شناخته نشد',
            'Journal phase is unknown to this scenario version',
          ],
          HISTORY_READ_FAILED: ['خواندن تاریخچه این بازی کامل نشد', 'This game’s journal could not be read'],
        } as Record<string, [string, string]>
      )[reason] ?? ['داده نامعلوم', 'Unknown data']),
    );
  const exportStats = () => {
    const history = visible.rows.map((row) => {
      if (row.result.status === 'unknown')
        return { gameId: row.gameId, name: row.name, status: 'unknown', reason: row.result.reason };
      const g = row.result.value;
      return {
        gameId: g.gameId,
        name: g.name,
        status: 'known',
        revision: g.revision,
        scenarioId: g.scenarioId,
        scenarioVersion: g.scenarioVersion,
        mode: g.mode,
        lifecycle: g.lifecycle,
        asOf: g.asOf,
        activeMs: g.activeMs,
        hasOpenActiveInterval: g.hasOpenActiveInterval,
        phases: g.phases,
        composition: g.composition,
        outcome: g.outcome
          ? {
              kind: g.outcome.kind,
              basis: g.outcome.basis,
              winnerTeamIds: g.outcome.winnerTeamIds,
              winnerPlayerIds: g.outcome.winnerPlayerIds,
            }
          : null,
      };
    });
    downloadBlob(
      new Blob(
        [
          JSON.stringify(
            {
              format: 'mafia-local-statistics',
              version: 2,
              exportedAt: new Date().toISOString(),
              asOf: scope.asOf,
              definition: {
                duration:
                  'journal-active-device-wall-clock; paused/setup/finished/archived excluded; closed browser without pause included',
                phaseCounts:
                  'unique phase instance IDs observed in journal; undo/revisit does not remove or duplicate; cross-kind reuse has unknown breakdown',
                individualWins: 'explicit winnerPlayerIds only',
                winningTeamMembership: 'separate final-team membership metric, not individual eligibility',
                teamResults:
                  'explicit winnerTeamIds; shared winners each count once; individual-only/draw/no-winner kept separate',
                composition: 'scenario-id/version/mode and initial-role multiset',
                cancelledExcludedFromResults: true,
                manualResultsIncluded: true,
                balanceAssessment: 'insufficient-evidence',
              },
              coverage: {
                totalGames: games.length,
                knownJournals: known.length,
                unknownJournals: unknownCount,
              },
              history,
              statistics: stats,
            },
            null,
            2,
          ),
        ],
        { type: 'application/json' },
      ),
      'mafia-local-statistics.json',
    );
  };
  return (
    <>
      <PageTitle
        eyebrow={t('روایت جلسه‌های شما', 'YOUR SESSION HISTORY')}
        title={t('آمار محلی بازی‌ها', 'Local game statistics')}
        description={t(
          'مدت و مراحل از رویدادهای ثبت‌شده همان بازی خوانده می‌شوند. نسخه سناریو، حالت شخصی و نتیجه دستی جدا مشخص‌اند.',
          'Duration and phases come from recorded game events. Scenario versions, custom mode and manual outcomes remain distinct.',
        )}
        actions={
          <>
            <Button
              variant="ghost"
              icon="redo"
              disabled={visible.loading || !session}
              onClick={() => setReload((value) => value + 1)}
            >
              {t('خواندن دوباره', 'Reload histories')}
            </Button>
            <Button
              variant="secondary"
              icon="download"
              disabled={visible.loading || !visible.rows.length}
              onClick={exportStats}
            >
              {t('خروجی آمار', 'Export statistics')}
            </Button>
          </>
        }
      />
      <div className="stats-grid">
        <div className="stat">
          <div>
            <strong>{n(games.length)}</strong>
            <span>{t('کل جلسه‌ها', 'All sessions')}</span>
          </div>
        </div>
        <div className="stat">
          <div>
            <strong>{n(stats.completed)}</strong>
            <span>{t('نتیجه خوانده‌شده؛ بدون لغوشده‌ها', 'Read results; cancelled excluded')}</span>
          </div>
        </div>
        <div className="stat">
          <div>
            <strong>{n(stats.players.length)}</strong>
            <span>{t('هویت بازیکن در نتایج خوانده‌شده', 'Player identities in read results')}</span>
          </div>
        </div>
        <div className="stat">
          <div>
            <strong>{n(unknownCount)}</strong>
            <span>{t('تاریخچه نامعلوم', 'Unknown histories')}</span>
          </div>
        </div>
      </div>
      <div className="info-callout">
        <div>
          <p>
            {t(
              'زمان، برآورد مدت فعال از ساعت ثبت‌شده دستگاه است؛ حضور واقعی افراد را اندازه نمی‌گیرد. Pause و بایگانی کنار گذاشته می‌شوند. بسته‌بودن مرورگر بدون Pause جزو زمان فعال است.',
              'Time estimates active duration from the device’s recorded clock; it does not measure actual attendance. Pause and archive intervals are excluded. Closing the browser without Pause still counts as active time.',
            )}
          </p>
          <p>
            {t(
              'شناسه فاز مشاهده‌شده یک بار شمرده می‌شود؛ Undo آن را حذف نمی‌کند و بازدید دوباره شمار را زیاد نمی‌کند. این عدد تعداد نوبت‌های باقی‌مانده در مسیر فعلی نیست.',
              'Each observed phase instance ID is counted once. Undo does not remove it and revisiting adds nothing. This is not the number of turns remaining on the current branch.',
            )}
          </p>
          <p>
            {t(
              'درباره تعادل شواهد کافی نداریم. مقایسه‌ها شرح جلسه‌های محلی‌اند؛ نتیجه دستی و قوانین تغییریافته می‌توانند در نمونه حضور داشته باشند.',
              'There is not enough evidence for a balance claim. Comparisons describe local sessions, which may include manual outcomes or changed rules.',
            )}
          </p>
        </div>
      </div>
      <p className="help-text">
        {t('زمان خواندن این گزارش', 'Report read time')}: <bdi>{date(scope.asOf)}</bdi> · {n(known.length)} /{' '}
        {n(games.length)} {t('تاریخچه با آمار قابل محاسبه', 'journals with calculable statistics')}
      </p>
      {visible.loading && (
        <p role="status">
          {t('خواندن نوبتی تاریخچه‌ها…', 'Reading journals one at a time…')} {n(visible.rows.length)} /{' '}
          {n(games.length)}
        </p>
      )}
      {!!unknownCount && (
        <p role="alert">
          {t(
            'بازی‌های نامعلوم در جمع مدت و نتیجه‌ها وارد نشده‌اند؛ وضعیت هرکدام در جدول آمده است.',
            'Unknown games are excluded from duration and outcome aggregates. Their status appears individually below.',
          )}
        </p>
      )}
      {!games.length ? (
        <Empty
          icon="chart"
          title={t('آمار از جلسه‌های خودت ساخته می‌شود', 'Statistics come from your sessions')}
        >
          {t(
            'پس از ساخت بازی، سابقه آن اینجا دیده می‌شود. نتیجه یا مدت ساختگی وجود ندارد.',
            'Your games appear here after creation. No outcomes or durations are fabricated.',
          )}
        </Empty>
      ) : (
        <section className="panel">
          <h2>{t('مدت و مراحل هر جلسه', 'Duration and phases by session')}</h2>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{t('بازی', 'Game')}</th>
                  <th scope="col">{t('وضعیت', 'Status')}</th>
                  <th scope="col">{t('زمان فعال برآوردی', 'Estimated active time')}</th>
                  <th scope="col">{t('روزهای یکتا', 'Unique days')}</th>
                  <th scope="col">{t('شب‌های یکتا', 'Unique nights')}</th>
                  <th scope="col">{t('کل شناسه‌های فاز', 'All phase IDs')}</th>
                </tr>
              </thead>
              <tbody>
                {games.map((game) => {
                  const row = byId.get(game.id),
                    g = row?.result.status === 'known' ? row.result.value : null;
                  return (
                    <tr key={game.id}>
                      <th scope="row">
                        <bdi>{game.name}</bdi>
                        <small className="muted"> · {mode(game.mode)}</small>
                      </th>
                      {g ? (
                        <>
                          <td>
                            {stateLabel(g)}
                            {g.outcome?.basis === 'manual' && <Badge>{t('دستی', 'Manual')}</Badge>}
                          </td>
                          <td>
                            {duration(g.activeMs)}
                            {g.hasOpenActiveInterval && (
                              <small className="muted"> · {t('تا زمان گزارش', 'through report time')}</small>
                            )}
                          </td>
                          <td>{count(g.phases.days)}</td>
                          <td>{count(g.phases.nights)}</td>
                          <td>
                            {n(g.phases.total)}
                            {!!g.phases.ambiguousIds.length && (
                              <small className="danger-text">
                                {' '}
                                ·{' '}
                                {t(
                                  'شناسه در نوع‌های متفاوت تکرار شده',
                                  'ID reused across different phase kinds',
                                )}
                              </small>
                            )}
                          </td>
                        </>
                      ) : (
                        <td colSpan={5}>
                          {row?.result.status === 'unknown' ? (
                            <>
                              <Badge tone="warn">{t('نامعلوم', 'Unknown')}</Badge> {issue(row.result.reason)}
                            </>
                          ) : (
                            t('در انتظار خواندن', 'Waiting to read')
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {stats.completed > 0 && (
        <>
          <section className="panel">
            <h2>{t('سناریو و نسخه؛ نتیجه‌های خوانده‌شده', 'Scenarios and versions; read results')}</h2>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('سناریو / حالت', 'Scenario / mode')}</th>
                    <th scope="col">{t('بازی', 'Games')}</th>
                    <th scope="col">{t('نتیجه دستی', 'Manual results')}</th>
                    <th scope="col">{t('مجموع زمان فعال', 'Total active time')}</th>
                    <th scope="col">{t('میانگین زمان فعال', 'Mean active time')}</th>
                    <th scope="col">{t('روز / شب شناخته‌شده', 'Known days / nights')}</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.scenarios.map((s) => (
                    <tr key={s.key}>
                      <th scope="row">
                        {label(s.scenarioName)} <bdi>{s.scenarioVersion}</bdi>
                        <small> · {mode(s.mode)}</small>
                      </th>
                      <td>{n(s.completed)}</td>
                      <td>{n(s.manual)}</td>
                      <td>{duration(s.activeMs)}</td>
                      <td>{duration(s.activeMs / s.completed)}</td>
                      <td>
                        {n(s.days)} / {n(s.nights)}{' '}
                        <small className="muted">
                          ({n(s.phaseSamples)} {t('بازی', 'games')}
                          {s.phaseUnknown ? `؛ ${n(s.phaseUnknown)} ${t('نامعلوم', 'unknown')}` : ''})
                        </small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel">
            <h2>{t('نتیجه تیم‌ها', 'Team results')}</h2>
            <p className="help-text">
              {t(
                'هر تیم برنده مشترک، یک برد دارد. مساوی، بدون برنده و نتیجه صرفاً فردی به باخت تیم تبدیل نمی‌شوند.',
                'Each shared winning team receives one win. Draws, no-winner results and individual-only outcomes are not converted into team losses.',
              )}
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('تیم / نسخه / حالت', 'Team / version / mode')}</th>
                    <th scope="col">{t('بازی', 'Games')}</th>
                    <th scope="col">{t('برد', 'Wins')}</th>
                    <th scope="col">{t('باخت', 'Losses')}</th>
                    <th scope="col">{t('برد مشترک', 'Shared wins')}</th>
                    <th scope="col">
                      {t('مساوی / بی‌برنده / فقط فردی', 'Draw / no winner / individual only')}
                    </th>
                    <th scope="col">{t('دستی', 'Manual')}</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.teams.map((team) => (
                    <tr key={team.key}>
                      <th scope="row">
                        {label(team.name)}
                        <small>
                          {' '}
                          · {label(team.scenarioName)} <bdi>{team.scenarioVersion}</bdi> · {mode(team.mode)}
                        </small>
                      </th>
                      <td>{n(team.played)}</td>
                      <td>{n(team.won)}</td>
                      <td>{n(team.lost)}</td>
                      <td>{n(team.sharedWins)}</td>
                      <td>
                        {n(team.drawn)} / {n(team.noWinner)} / {n(team.individualOnly)}
                      </td>
                      <td>{n(team.manual)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel">
            <h2>{t('مقایسه ترکیب‌های اولیه', 'Initial composition comparisons')}</h2>
            <p className="help-text">
              {t(
                'ترکیب از نقش‌های اولیه ثبت‌شده، نسخه و حالت بازی ساخته می‌شود؛ تغییر نقش در طول بازی، ترکیب اولیه را بازنویسی نمی‌کند.',
                'Compositions use recorded initial roles, the exact version and mode. Later role changes do not rewrite the initial deck.',
              )}
              {stats.unknownCompositions > 0 && (
                <>
                  {' '}
                  {n(stats.unknownCompositions)}{' '}
                  {t('نتیجه، ترکیب اولیه نامعلوم دارد.', 'results have unknown initial compositions.')}
                </>
              )}
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('نسخه و ترکیب', 'Version and composition')}</th>
                    <th scope="col">{t('نمونه', 'Samples')}</th>
                    <th scope="col">{t('دستی / دارای Override', 'Manual / with overrides')}</th>
                    <th scope="col">{t('میانگین زمان فعال', 'Mean active time')}</th>
                    <th scope="col">{t('برد / باخت تیم‌ها', 'Team wins / losses')}</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.compositions.map((c) => (
                    <tr key={c.key}>
                      <th scope="row">
                        {label(c.scenarioName)} <bdi>{c.scenarioVersion}</bdi> · {mode(c.mode)}
                        <div className="help-text">
                          {c.composition.map((role) => `${label(role.name)} × ${n(role.count)}`).join(' · ')}
                        </div>
                      </th>
                      <td>{n(c.completed)}</td>
                      <td>
                        {n(c.manual)} / {n(c.overridden)}
                      </td>
                      <td>{duration(c.activeMs / c.completed)}</td>
                      <td>
                        {c.teams.map((team) => (
                          <div key={team.teamId}>
                            {label(team.name)}: {n(team.results.won)} / {n(team.results.lost)}{' '}
                            <small className="muted">
                              ({n(team.results.played)} {t('بازی', 'games')})
                            </small>
                          </div>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel">
            <h2>{t('هویت بازیکنان و نوع نتیجه', 'Player identities and result types')}</h2>
            <p className="help-text">
              {t(
                'نام‌های برابر ادغام نمی‌شوند. «عضویت در تیم برنده» بر اساس تیم نهایی است؛ «برد فردی صریح» فقط از فهرست برندگان فردی نتیجه می‌آید. این دو معیار جای هم را نمی‌گیرند.',
                'Identical names are not merged. Winning-team membership uses the final team; an explicit individual win comes only from the recorded individual winner list. These measures are distinct.',
              )}
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">{t('نام و شناسه', 'Name and identity')}</th>
                    <th scope="col">{t('بازی', 'Games')}</th>
                    <th scope="col">{t('عضویت در تیم برنده', 'Winning-team membership')}</th>
                    <th scope="col">{t('برد فردی صریح', 'Explicit individual wins')}</th>
                    <th scope="col">{t('عضویت در تیم بازنده', 'Losing-team membership')}</th>
                    <th scope="col">{t('مساوی / بی‌برنده', 'Draw / no winner')}</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.players.map((player) => (
                    <tr key={player.id}>
                      <th scope="row">
                        <bdi>{player.name}</bdi>
                        <small className="muted">
                          {' '}
                          · <bdi>{player.id}</bdi>
                        </small>
                      </th>
                      <td>{n(player.played)}</td>
                      <td>{n(player.winningTeamMembership)}</td>
                      <td>{n(player.explicitIndividualWins)}</td>
                      <td>{n(player.losingTeamMembership)}</td>
                      <td>
                        {n(player.drawn)} / {n(player.noWinner)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}

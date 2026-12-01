import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app/AppProvider';
import { downloadBlob } from '../app/utilities';
import { readAllGameEvents } from '../app/history';
import type { GameEvent, GameState } from '../domain/types';
import { Badge, Button } from '../ui/components';
import { usePrefs } from '../ui/preferences';

const descriptions: Record<string, [string, string]> = {
  'game.created': ['ساخت بازی', 'Game created'],
  'game.renamed': ['تغییر نام', 'Game renamed'],
  'setup.players-set': ['تغییر بازیکنان', 'Players changed'],
  'setup.allocation-set': ['تقسیم نقش', 'Roles dealt'],
  'game.started': ['شروع بازی', 'Game started'],
  'game.paused': ['توقف بازی', 'Game paused'],
  'game.resumed': ['ادامه بازی', 'Game resumed'],
  'phase.advanced': ['تغییر مرحله', 'Phase advanced'],
  'phase.resolved': ['محاسبه نتیجه', 'Phase resolved'],
  'phase.announced': ['اعلان عمومی', 'Public announcement'],
  'intent.recorded': ['ثبت انتخاب توانایی', 'Ability choice recorded'],
  'intent.removed': ['اصلاح انتخاب توانایی', 'Ability choice reopened'],
  'vote.recorded': ['ثبت رای', 'Vote recorded'],
  'ruling.recorded': ['داوری گرداننده', 'Moderator ruling'],
  'role.disclosed': ['نمایش خصوصی نقش', 'Private role revealed'],
  'observation.disclosed': ['نمایش پاسخ محرمانه', 'Private observation disclosed'],
  'ruling.corrected': ['اصلاح نتیجه', 'Result corrected'],
  'setup.seating-set': ['تغییر چیدمان', 'Seating changed'],
  'note.set': ['یادداشت', 'Note saved'],
  'game.finished': ['پایان بازی', 'Game completed'],
  'game.outcome-corrected': ['اصلاح نتیجه نهایی', 'Final result corrected'],
  'history.undone': ['بازگردانی', 'Undo'],
  'history.redone': ['اجرای دوباره', 'Redo'],
  'timer.started': ['شروع تایمر', 'Timer started'],
  'timer.paused': ['توقف تایمر', 'Timer paused'],
  'timer.resumed': ['ادامه تایمر', 'Timer resumed'],
  'timer.reset': ['بازنشانی تایمر', 'Timer reset'],
};
export function GameHistory({ game }: { game: GameState }) {
  const app = useApp();
  const { t, n, date, prefs } = usePrefs();
  const [events, setEvents] = useState<GameEvent[]>([]),
    [loading, setLoading] = useState(true),
    [cursor, setCursor] = useState(1),
    [replayed, setReplayed] = useState<GameState | null>(null),
    [failure, setFailure] = useState(''),
    [replaying, setReplaying] = useState(false);
  const replayAbort = useRef<AbortController | null>(null);
  useEffect(() => () => replayAbort.current?.abort(), []);
  useEffect(() => {
    let disposed = false;
    if (!app.store || !app.session) return;
    setLoading(true);
    readAllGameEvents(app.store, app.session, game.id)
      .then((list) => {
        if (!disposed) {
          setEvents(list);
          setCursor(list.length);
        }
      })
      .catch(app.report)
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
    };
  }, [app.store, app.session, game.id, game.lastSequence]);
  const replay = async () => {
    replayAbort.current?.abort();
    const controller = new AbortController();
    replayAbort.current = controller;
    setReplaying(true);
    try {
      const result = await app.compute(
        'replay',
        { base: null, events: events.slice(0, cursor) },
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      if (result.valid) {
        setReplayed(result.state);
        setFailure('');
      } else {
        setReplayed(null);
        setFailure(result.issues.map((i) => i.code).join(', '));
      }
    } catch (error) {
      if (!controller.signal.aborted) app.report(error);
    } finally {
      if (!controller.signal.aborted) setReplaying(false);
    }
  };
  const report = () => {
    const data = {
      format: 'mafia-game-report',
      version: 1,
      game: {
        id: game.id,
        name: game.name,
        scenario: { id: game.scenario.id, version: game.scenario.version, name: game.scenario.name },
        createdAt: game.createdAt,
        updatedAt: game.updatedAt,
        outcome: game.outcome,
        players: game.players,
        rulings: game.rulings,
      },
      events,
    };
    downloadBlob(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      `mafia-report-${game.id}.json`,
    );
  };
  return (
    <div className="stack">
      <section className="panel">
        <div className="section-heading">
          <h2>{t('بازپخش بازی', 'Game replay')}</h2>
          <Badge tone="warn">{t('محرمانه', 'Private')}</Badge>
        </div>
        <p>
          {t(
            'بازپخش، رویدادها را با نسخه ثابت قوانین دوباره بررسی می‌کند. اختلاف با نتیجه ثبت‌شده خطا محسوب می‌شود و بازی زنده را تغییر نمی‌دهد.',
            'Replay checks recorded events against the pinned rules. A result mismatch is an error and never changes the live game.',
          )}
        </p>
        {loading ? (
          <p role="status">{t('خواندن تاریخچه…', 'Loading history…')}</p>
        ) : (
          <>
            <label className="field">
              <span>
                {t('تا رویداد', 'Through event')} {n(cursor)} / {n(events.length)}
              </span>
              <input
                type="range"
                min="1"
                max={Math.max(events.length, 1)}
                value={cursor}
                onChange={(e) => setCursor(Number(e.target.value))}
              />
            </label>
            <div className="actions">
              <Button onClick={() => void replay()} disabled={!events.length || replaying}>
                {replaying
                  ? t('در حال بازسازی…', 'Reconstructing…')
                  : t('بازسازی این لحظه', 'Reconstruct this moment')}
              </Button>
              <Button variant="secondary" icon="download" onClick={report}>
                {t('خروجی گزارش محرمانه', 'Export private report')}
              </Button>
            </div>
          </>
        )}
        {failure && (
          <p role="alert" className="danger-text">
            {failure}
          </p>
        )}
        {replayed && (
          <div className="replay-result">
            <Badge tone="good">{t('بازسازی معتبر', 'Replay verified')}</Badge>
            <p>
              {t('نسخه وضعیت', 'State revision')}: {n(replayed.revision)} · {t('مرحله', 'Phase')}:{' '}
              {replayed.scenario.phases.find((p) => p.id === replayed.phase?.phaseId)?.name[prefs.language] ||
                t('آماده‌سازی', 'Setup')}
            </p>
            <div className="replay-players">
              {replayed.players.map((player) => (
                <div key={player.id}>
                  <bdi>{player.name}</bdi>
                  <span>
                    {replayed.scenario.roles.find((r) => r.id === player.roleId)?.name[prefs.language] ||
                      t('نامعلوم', 'Unknown')}
                  </span>
                  <Badge>
                    {player.status === 'alive'
                      ? t('زنده', 'Alive')
                      : player.status === 'eliminated'
                        ? t('حذف', 'Eliminated')
                        : t('غیرفعال', 'Inactive')}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
      <section className="panel">
        <h2>{t('تاریخچه اتفاقات', 'Event history')}</h2>
        <p className="help-text">
          {t(
            'جدیدترین رویدادها در بالا نمایش داده می‌شوند. خروجی گزارش، تمام تاریخچه را نگه می‌دارد.',
            'Newest events appear first. The exported report includes the complete history.',
          )}
        </p>
        <ol className="event-timeline">
          {[...events]
            .reverse()
            .slice(0, 300)
            .map((event) => {
              const pair = descriptions[event.type];
              return (
                <li key={event.id}>
                  <span className="event-index">{n(event.sequence)}</span>
                  <div>
                    <strong>{pair ? t(pair[0], pair[1]) : event.type}</strong>
                    <small>
                      {date(event.at)} · {t('نسخه', 'revision')} {n(event.revision)}
                    </small>
                    <details>
                      <summary>{t('جزئیات فرمان (محرمانه)', 'Command details (private)')}</summary>
                      <pre dir="ltr">
                        {JSON.stringify(event.payload.command || { type: 'game.created' }, null, 2)}
                      </pre>
                    </details>
                  </div>
                </li>
              );
            })}
        </ol>
      </section>
    </div>
  );
}

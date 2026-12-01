import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app/AppProvider';
import { downloadBlob, shuffle } from '../app/utilities';
import { MODERATOR_NOTE_LIMIT, useModeratorNote, type ModeratorNoteModel } from '../app/useModeratorNote';
import { swapAllocation } from '../app/setup';
import type { GameState } from '../domain/types';
import { Badge, Button, Empty, Field, Modal, PageTitle } from '../ui/components';
import { Icon, type IconName } from '../ui/Icons';
import { RoleGlyph } from '../ui/RoleGlyph';
import { usePrefs } from '../ui/preferences';
import { PrivateCards, PrivateObservation, PrintCards } from './PrivateCards';
import {
  FinishGameDialog,
  ManualRulingDialog,
  PhaseActions,
  TimerControls,
  VotingPanel,
} from './ModeratorControls';
import { usePublicProjection } from './PublicDisplay';
import { GameHistory } from './GameHistory';

export function GamePage({ game, navigate }: { game: GameState; navigate: (path: string) => void }) {
  const app = useApp();
  const { t, n, prefs } = usePrefs();
  usePublicProjection(game, app.session!.workspaceId);
  const note = useModeratorNote(game, 'moderator-notebook');
  const [tab, setTab] = useState('table'),
    [seating, setSeating] = useState(false),
    [cards, setCards] = useState(false),
    [observation, setObservation] = useState<string | null>(null),
    [print, setPrint] = useState(false),
    [ruling, setRuling] = useState<{ playerId?: string; resolve?: boolean; correction?: boolean } | null>(
      null,
    ),
    [finishing, setFinishing] = useState(false),
    [announcement, setAnnouncement] = useState<string | null>(null),
    [backup, setBackup] = useState(false),
    [showRoles, setShowRoles] = useState(false),
    [layout, setLayout] = useState<'circle' | 'list'>(() => {
      const narrow =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(max-width: 650px)').matches;
      return !narrow && game.players.length <= 16 ? 'circle' : 'list';
    });
  const phase = game.scenario.phases.find((p) => p.id === game.phase?.phaseId),
    active = game.lifecycle === 'active',
    setup = game.lifecycle === 'setup',
    done = ['finished', 'archived'].includes(game.lifecycle);
  const tabs: { id: string; label: string; icon: IconName }[] = [
    { id: 'table', label: t('میز بازی', 'Table'), icon: 'users' },
    { id: 'actions', label: t('توانایی‌ها', 'Abilities'), icon: 'moon' },
    { id: 'discussion', label: t('صحبت و دفاع', 'Discussion'), icon: 'clock' },
    { id: 'voting', label: t('رای‌گیری', 'Voting'), icon: 'vote' },
    { id: 'notes', label: t('یادداشت', 'Notes'), icon: 'edit' },
    { id: 'history', label: t('تاریخچه', 'History'), icon: 'file' },
  ];
  const openPublic = () =>
    window.open(
      `${window.location.href.split('#')[0]}#/public/${encodeURIComponent(app.session!.workspaceId)}/${encodeURIComponent(game.id)}`,
      '_blank',
      'noopener',
    );
  const currentSeat = (playerId: string) => game.seats.find((s) => s.playerId === playerId)!.number;
  const rearrange = async () => {
    const roles = shuffle(game.players.map((p) => p.roleId || game.scenario.roles[0].id));
    await app.command(game, {
      type: 'set-allocation',
      method: 'random',
      allocation: game.players.map((p, i) => ({ playerId: p.id, roleId: roles[i] })),
    });
  };
  if (cards) return <PrivateCards game={game} onClose={() => setCards(false)} />;
  if (observation)
    return (
      <PrivateObservation game={game} observationId={observation} onClose={() => setObservation(null)} />
    );
  return (
    <div className={`moderator-view game-phase-${phase?.kind || 'setup'}`}>
      <PageTitle
        eyebrow={t('پنل گرداننده', 'Moderator')}
        title={game.name}
        description={game.scenario.name[prefs.language]}
        actions={
          <>
            <Badge tone={active ? 'good' : game.lifecycle === 'paused' ? 'warn' : 'neutral'}>
              {setup
                ? t('آماده‌سازی', 'Setup')
                : game.lifecycle === 'paused'
                  ? t('متوقف', 'Paused')
                  : game.lifecycle === 'finished'
                    ? t('پایان‌یافته', 'Finished')
                    : game.lifecycle === 'archived'
                      ? t('آرشیو', 'Archived')
                      : phase?.name[prefs.language]}
            </Badge>
            <Button variant="secondary" icon="display" onClick={openPublic}>
              {t('نمای بازیکنان', 'Player display')}
            </Button>
          </>
        }
      />
      {setup && (
        <section className="game-setup-guide" aria-labelledby="game-setup-guide-title">
          <div className="game-setup-guide-copy">
            <h2 id="game-setup-guide-title">
              {t('بازی ساخته شد؛ نقش‌ها را نشان بده', 'Your game is ready. Reveal the roles.')}
            </h2>
            <p>
              {t(
                'اسامی و نقش‌ها را بررسی کن. کارت هر بازیکن را خصوصی نشان بده و وقتی همه آماده بودند، بازی را شروع کن.',
                'Check the players and roles, show each card privately, then start when everyone is ready.',
              )}
            </p>
          </div>
          <ol className="game-setup-steps">
            <li>
              <Icon name="users" size={18} />
              <span>{t('بررسی بازیکنان', 'Check players')}</span>
            </li>
            <li>
              <Icon name="cards" size={18} />
              <span>{t('نمایش نقش‌ها', 'Reveal roles')}</span>
            </li>
            <li>
              <Icon name="play" size={18} />
              <span>{t('شروع بازی', 'Start game')}</span>
            </li>
          </ol>
        </section>
      )}
      <div className="moderator-toolbar">
        <div className="actions">
          {setup && (
            <Button
              icon="cards"
              disabled={app.saving || game.players.some((p) => !p.roleId)}
              onClick={() => setCards(true)}
            >
              {t('نمایش خصوصی نقش‌ها', 'Reveal roles privately')}
            </Button>
          )}
          {setup ? (
            <Button
              variant="secondary"
              icon="play"
              disabled={app.saving || game.players.some((p) => !p.roleId)}
              onClick={() => void app.command(game, { type: 'start-game' })}
            >
              {t('شروع بازی', 'Start game')}
            </Button>
          ) : !done ? (
            <Button
              variant={game.lifecycle === 'paused' ? 'primary' : 'secondary'}
              icon={active ? 'pause' : 'play'}
              disabled={app.saving}
              onClick={() => void app.command(game, { type: active ? 'pause-game' : 'resume-game' })}
            >
              {active ? t('توقف بازی', 'Pause game') : t('ادامه بازی', 'Resume game')}
            </Button>
          ) : (
            <Button variant="secondary" icon="plus" onClick={() => navigate(`/new?copy=${game.id}`)}>
              {t('بازی دوباره', 'Play again')}
            </Button>
          )}
          {!setup && !done && (
            <Button
              variant="secondary"
              icon="cards"
              disabled={app.saving || game.players.some((p) => !p.roleId)}
              onClick={() => setCards(true)}
            >
              {t('نمایش کارت‌ها', 'Reveal cards')}
            </Button>
          )}
          <div className="history-actions">
            <button
              className="icon-button"
              aria-label={t('بازگردانی آخرین اقدام', 'Undo last action')}
              disabled={app.saving || !game.undoStack.length || done}
              onClick={() => void app.command(game, { type: 'undo-command' })}
            >
              <Icon name="undo" />
            </button>
            <button
              className="icon-button"
              aria-label={t('اجرای دوباره', 'Redo')}
              disabled={app.saving || !game.redoStack.length || done}
              onClick={() => void app.command(game, { type: 'redo-command' })}
            >
              <Icon name="redo" />
            </button>
          </div>
        </div>
        <details className="moderator-secondary-tools">
          <summary>{t('ابزارهای بیشتر', 'More tools')}</summary>
          <div className="actions">
            <Button variant="ghost" icon="download" onClick={() => setBackup(true)}>
              {t('پشتیبان', 'Backup')}
            </Button>
            <Button variant="ghost" icon="file" onClick={() => setPrint(true)}>
              {t('چاپ کارت‌ها', 'Print cards')}
            </Button>
            {!setup && !done && (
              <Button variant="ghost" icon="star" onClick={() => setFinishing(true)}>
                {t('پایان بازی', 'Finish game')}
              </Button>
            )}
          </div>
          <p className="help-text">
            {t('نسخه قوانین', 'Rules version')}: <bdi>{game.scenario.version}</bdi>
          </p>
        </details>
      </div>
      {game.lifecycle === 'paused' && (
        <div className="notice notice-warn" role="status">
          <Icon name="pause" />
          <span>
            {t(
              'بازی متوقف است. برای ثبت توانایی‌ها و رای‌ها، ادامه بازی را بزن.',
              'The game is paused. Resume to record actions or votes.',
            )}
          </span>
        </div>
      )}
      {game.outcome && (
        <div className="result-banner">
          <Icon name="star" size={34} />
          <div>
            <h2>{t('نتیجه بازی ثبت شد', 'Game result recorded')}</h2>
            <p>
              {game.outcome.winnerTeamIds
                .map((id) => game.scenario.teams.find((team) => team.id === id)?.name[prefs.language])
                .concat(game.outcome.winnerPlayerIds.map((id) => game.players.find((p) => p.id === id)?.name))
                .filter(Boolean)
                .join(' · ') ||
                {
                  draw: t('مساوی', 'Draw'),
                  cancelled: t('لغو شده', 'Cancelled'),
                  'no-winner': t('بدون برنده', 'No winner'),
                  winners: '',
                }[game.outcome.kind]}
            </p>
            <small>{game.outcome.reason}</small>
            {game.lifecycle === 'finished' && (
              <Button
                variant="secondary"
                icon="edit"
                disabled={app.saving}
                onClick={() => setFinishing(true)}
              >
                {t('اصلاح نتیجه نهایی', 'Correct final result')}
              </Button>
            )}
          </div>
        </div>
      )}
      <nav className="tab-bar" aria-label={t('بخش‌های میز گرداننده', 'Moderator sections')}>
        {tabs.map((item) => (
          <button
            key={item.id}
            aria-current={tab === item.id ? 'page' : undefined}
            onClick={() => setTab(item.id)}
          >
            <Icon name={item.icon} size={18} />
            {item.label}
          </button>
        ))}
      </nav>
      {tab === 'table' && (
        <div className="moderator-grid">
          <section className="panel table-panel">
            <div className="section-heading">
              <h2>{t('چیدمان میز', 'Table seating')}</h2>
              <Badge>
                {n(game.players.filter((p) => p.status === 'alive').length)} / {n(game.players.length)}{' '}
                {t('در بازی', 'in play')}
              </Badge>
              <div className="layout-controls">
                <button
                  className="icon-button"
                  aria-label={t('نمای دایره‌ای', 'Circle layout')}
                  disabled={game.players.length > 24}
                  aria-pressed={layout === 'circle'}
                  onClick={() => setLayout('circle')}
                >
                  <Icon name="users" size={18} />
                </button>
                <button
                  className="icon-button"
                  aria-label={t('نمای فهرستی', 'List layout')}
                  aria-pressed={layout === 'list'}
                  onClick={() => setLayout('list')}
                >
                  <Icon name="file" size={18} />
                </button>
              </div>
            </div>
            <label className="check-field">
              <input type="checkbox" checked={showRoles} onChange={(e) => setShowRoles(e.target.checked)} />
              {t('نمایش نقش‌ها در میز خصوصی', 'Show roles at the private table')}
            </label>
            <div className={layout === 'circle' ? 'seating-circle' : 'seating-list'}>
              {layout === 'circle' && (
                <div className="table-center">
                  <Icon name={phase?.kind === 'night' ? 'moon' : 'mask'} size={46} />
                  <strong>{phase?.name[prefs.language] || t('میز آماده‌سازی', 'Setup table')}</strong>
                  <small>
                    {game.phase
                      ? `${t('مرحله', 'Phase')} ${n(game.phase.number)}`
                      : t('نقش‌ها را آماده کن', 'Prepare the roles')}
                  </small>
                </div>
              )}
              {[...game.seats]
                .sort((a, b) => a.number - b.number)
                .map((seat, index) => {
                  const player = game.players.find((p) => p.id === seat.playerId)!;
                  const role = game.scenario.roles.find((r) => r.id === player.roleId);
                  const angle = (index / game.players.length) * 2 * Math.PI - Math.PI / 2;
                  const style =
                    layout === 'circle'
                      ? { left: `${50 + 39 * Math.cos(angle)}%`, top: `${50 + 39 * Math.sin(angle)}%` }
                      : undefined;
                  return (
                    <div className={`seat-card status-${player.status}`} key={player.id} style={style}>
                      <button
                        className="seat-main"
                        disabled={setup || done}
                        onClick={() =>
                          setRuling({ playerId: player.id, correction: game.phase?.announced === true })
                        }
                        aria-label={`${player.name} · ${t('ثبت تصمیم', 'Record ruling')}`}
                      >
                        <span className="seat-avatar">
                          {showRoles && role ? (
                            <RoleGlyph
                              name={`${role.name.fa} ${role.name.en}`}
                              iconId={role.iconId}
                              team={player.teamId || undefined}
                              versionKey={`${game.scenario.id}@${game.scenario.version}:${role.id}`}
                              size={44}
                            />
                          ) : (
                            <Icon name="users" size={23} />
                          )}
                          <b>{n(seat.number)}</b>
                        </span>
                        <strong dir="auto">{player.name}</strong>
                        <small>
                          {player.status === 'alive'
                            ? t('زنده', 'Alive')
                            : player.status === 'eliminated'
                              ? t('حذف‌شده', 'Eliminated')
                              : t('غیرفعال', 'Inactive')}
                        </small>
                        {showRoles && (
                          <span className="seat-role">
                            {role?.name[prefs.language] || t('بدون نقش', 'Unassigned')}
                          </span>
                        )}
                      </button>
                    </div>
                  );
                })}
            </div>
            {setup && !game.disclosures.length && (
              <details className="setup-allocation">
                <summary>{t('ویرایش نقش‌ها و صندلی‌ها', 'Edit roles and seating')}</summary>
                <div className="section-heading">
                  <Button
                    variant="secondary"
                    icon="cards"
                    disabled={app.saving}
                    onClick={() => void rearrange()}
                  >
                    {t('تقسیم دوباره نقش‌ها', 'Reshuffle roles')}
                  </Button>
                  <Button
                    variant="secondary"
                    icon="users"
                    disabled={app.saving}
                    onClick={() => setSeating(true)}
                  >
                    {t('جابه‌جایی صندلی‌ها', 'Change seating')}
                  </Button>
                </div>
                <p className="help-text">
                  {t(
                    'در حالت استاندارد، تعویض باید ترکیب مصوب را حفظ کند. نمایش اولین کارت، تخصیص را قفل می‌کند.',
                    'In standard mode, changes must preserve the selected deck. Revealing the first card locks the allocation.',
                  )}
                </p>
                <div className="allocation-editor">
                  {game.players.map((player) => (
                    <Field key={player.id} label={`${n(currentSeat(player.id))}. ${player.name}`}>
                      {game.mode === 'standard' ? (
                        <select
                          value=""
                          disabled={app.saving}
                          onChange={(e) => {
                            if (e.target.value)
                              void app.command(game, {
                                type: 'set-allocation',
                                method: 'manual',
                                allocation: swapAllocation(game.players, player.id, e.target.value),
                              });
                          }}
                        >
                          <option value="">
                            {
                              game.scenario.roles.find((role) => role.id === player.roleId)?.name[
                                prefs.language
                              ]
                            }{' '}
                            · {t('تعویض با…', 'Swap with…')}
                          </option>
                          {game.players
                            .filter((other) => other.id !== player.id)
                            .map((other) => (
                              <option key={other.id} value={other.id}>
                                {n(currentSeat(other.id))}. {other.name}:{' '}
                                {
                                  game.scenario.roles.find((role) => role.id === other.roleId)?.name[
                                    prefs.language
                                  ]
                                }
                              </option>
                            ))}
                        </select>
                      ) : (
                        <select
                          value={player.roleId || ''}
                          disabled={app.saving}
                          onChange={(e) =>
                            void app.command(game, {
                              type: 'set-allocation',
                              method: 'manual',
                              allocation: game.players.map((p) => ({
                                playerId: p.id,
                                roleId:
                                  p.id === player.id ? e.target.value : p.roleId || game.scenario.roles[0].id,
                              })),
                            })
                          }
                        >
                          <option value="" disabled>
                            {t('انتخاب نقش', 'Choose a role')}
                          </option>
                          {game.scenario.roles.map((role) => (
                            <option key={role.id} value={role.id}>
                              {role.name[prefs.language]}
                            </option>
                          ))}
                        </select>
                      )}
                    </Field>
                  ))}
                </div>
              </details>
            )}
            {setup && game.disclosures.length > 0 && (
              <p className="help-text">
                {t(
                  'کارت‌ها نمایش داده شده‌اند و نقش‌ها دیگر قابل جابه‌جایی نیستند. برای تقسیم دوباره، بازی جدید بساز.',
                  'Roles have been revealed, so this allocation is locked. Create a separate game for a new deal.',
                )}
              </p>
            )}
          </section>
          <aside className="stack">
            <TimerControls game={game} />
            {game.phase && !done && (
              <section className="panel phase-progress">
                <h2>{t('ادامه بازی', 'Next steps')}</h2>
                <ol>
                  <li className="completed">{t('ثبت توانایی‌ها', 'Record abilities')}</li>
                  <li className={game.phase.resolved ? 'completed' : ''}>
                    {t('بررسی نتیجه', 'Review the result')}
                  </li>
                  <li className={game.phase.announced ? 'completed' : ''}>
                    {t('اعلام نتیجه', 'Announce the result')}
                  </li>
                </ol>
                {!game.phase.resolved ? (
                  <div className="stack-tight">
                    <Button
                      icon={phase?.kind === 'night' ? 'moon' : 'cards'}
                      onClick={() => setTab('actions')}
                    >
                      {phase?.kind === 'night'
                        ? t('مدیریت شب', 'Manage the night')
                        : t('مدیریت توانایی‌ها', 'Manage abilities')}
                    </Button>
                    <Button
                      variant="secondary"
                      icon="edit"
                      onClick={() => setRuling({ resolve: true })}
                      disabled={!['active', 'paused'].includes(game.lifecycle)}
                    >
                      {t('ثبت نتیجه دستی', 'Record a manual result')}
                    </Button>
                  </div>
                ) : !game.phase.announced ? (
                  <Button icon="display" onClick={() => setAnnouncement('')} disabled={!active}>
                    {t('اعلان عمومی نتیجه', 'Announce result publicly')}
                  </Button>
                ) : (
                  <div className="stack-tight">
                    {phase?.transitions.map((transition, i) => (
                      <Button
                        key={i}
                        icon="play"
                        disabled={app.saving || !active}
                        onClick={() =>
                          void app.command(game, { type: 'advance-phase', nextPhaseId: transition.to })
                        }
                      >
                        {t('رفتن به', 'Advance to')}{' '}
                        {game.scenario.phases.find((p) => p.id === transition.to)?.name[prefs.language]}
                      </Button>
                    ))}
                  </div>
                )}
                {game.phase.announced && (
                  <Button variant="ghost" icon="edit" onClick={() => setRuling({ correction: true })}>
                    {t('اصلاح نتیجه اعلام‌شده', 'Correct the announced result')}
                  </Button>
                )}
                {game.phase.correctionPending && (
                  <Badge tone="warn">
                    {t('اصلاح خصوصی منتظر اعلان است', 'A private correction awaits announcement')}
                  </Badge>
                )}
                <p className="help-text">
                  {t(
                    'بازگردانی اقدام، اطلاعاتی را که قبلا نمایش داده شده پنهان نمی‌کند.',
                    'After a role reveal or public announcement, Undo cannot take back disclosed information.',
                  )}
                </p>
              </section>
            )}
          </aside>
        </div>
      )}
      {tab === 'actions' &&
        (game.phase ? (
          <PhaseActions
            game={game}
            onRuling={() =>
              setRuling({ resolve: !game.phase?.announced, correction: game.phase?.announced === true })
            }
            onObservation={setObservation}
          />
        ) : (
          <Empty title={t('ابتدا بازی را شروع کن', 'Start the game first')} icon="moon">
            {t(
              'بعد از آماده‌سازی نقش‌ها، مرحله آغازین فعال می‌شود.',
              'The opening phase becomes available after setup.',
            )}
          </Empty>
        ))}
      {tab === 'voting' &&
        (game.phase ? (
          <VotingPanel game={game} />
        ) : (
          <Empty title={t('رای‌گیری هنوز شروع نشده', 'Voting has not started')}>
            {t('ابتدا بازی را آغاز کن.', 'Start the game first.')}
          </Empty>
        ))}
      {tab === 'discussion' && (
        <div className="moderator-grid">
          <Discussion game={game} />
          <TimerControls game={game} />
        </div>
      )}
      {tab === 'notes' && <ModeratorNotes note={note} />}
      {tab === 'history' && <GameHistory game={game} />}
      {seating && <SeatingDialog game={game} onClose={() => setSeating(false)} />}
      {print && <PrintCards game={game} onClose={() => setPrint(false)} />}
      {ruling && <ManualRulingDialog game={game} {...ruling} onClose={() => setRuling(null)} />}
      {finishing && <FinishGameDialog game={game} correction={done} onClose={() => setFinishing(false)} />}
      {announcement !== null && (
        <Modal
          title={t('اعلان عمومی نتیجه', 'Public result announcement')}
          onClose={() => setAnnouncement(null)}
        >
          <p>
            {t(
              'با تایید، وضعیت فعلی زنده/حذف‌شده بازیکنان و متن زیر برای جمع نمایش داده می‌شود. نقش‌ها و دلیل داوری خصوصی می‌مانند.',
              'Confirming publishes the current alive/eliminated statuses and the text below. Roles and private ruling reasons are not published.',
            )}
          </p>
          <Field label={t('متن عمومی', 'Public text')}>
            <textarea
              value={announcement}
              rows={4}
              maxLength={5000}
              onChange={(e) => setAnnouncement(e.target.value)}
            />
          </Field>
          <Button
            icon="display"
            disabled={app.saving}
            onClick={() =>
              void app.command(game, { type: 'announce-phase-result', text: announcement }).then((result) => {
                if (result) setAnnouncement(null);
              })
            }
          >
            {t('تایید و اعلان', 'Confirm & announce')}
          </Button>
        </Modal>
      )}
      {backup && (
        <GameBackup
          game={game}
          note={note}
          onClose={() => setBackup(false)}
          onNoteProblem={() => {
            setBackup(false);
            setTab('notes');
          }}
        />
      )}
    </div>
  );
}

function ModeratorNotes({ note }: { note: ModeratorNoteModel }) {
  const app = useApp();
  const { t } = usePrefs();
  const recoverable = note.conflict?.reviewed === true && note.conflict.storedText !== null;
  return (
    <section className="panel">
      <div className="section-heading">
        <h2>{t('یادداشت‌های خصوصی', 'Private notes')}</h2>
        <Badge tone={note.status === 'saved' ? 'good' : note.status === 'error' ? 'danger' : 'warn'}>
          {note.status === 'saved'
            ? t('ذخیره شد', 'Saved')
            : note.status === 'error'
              ? t('ذخیره نیاز به بررسی دارد', 'Save needs review')
              : t('تغییرات در حال ذخیره…', 'Saving changes…')}
        </Badge>
      </div>
      <p className="help-text">
        {t(
          'این متن در نمای عمومی یا کارت بازیکنان قرار نمی‌گیرد. پیش از پشتیبان تک‌بازی، ثبت یادداشت در بازی بررسی می‌شود.',
          'This text never appears in the public display or private role cards. A game-only backup first checks that the note is committed to the game.',
        )}
      </p>
      <textarea
        className="notebook"
        aria-label={t('یادداشت محرمانه', 'Private notes')}
        rows={14}
        maxLength={MODERATOR_NOTE_LIMIT}
        disabled={!note.ready}
        value={note.text}
        onChange={(e) => note.update(e.target.value)}
      />
      {note.conflict && (
        <div className="notice notice-warn" role="alert">
          <div>
            <h3>
              {note.conflict.kind === 'draft'
                ? t('ذخیره پیش‌نویس نیاز به بررسی دارد', 'The draft needs a save review')
                : t('یادداشت ثبت‌شده تغییر کرده است', 'The committed note has changed')}
            </h3>
            <p>
              {t(
                'متن تو در بالا حفظ شده است؛ تغییرات حل‌نشده ممکن است فقط در همین صفحه باقی مانده باشند. پیش از خروج، متن را دانلود کن. بارگذاری نسخه تازه، متن تو را جایگزین نمی‌کند.',
                'Your text is preserved above; unresolved edits may exist only on this page. Download them before leaving. Reloading the latest version does not replace your text.',
              )}
            </p>
            {note.conflict.storedText !== null && (
              <>
                <h4>
                  {note.conflict.kind === 'draft'
                    ? t('پیش‌نویس ذخیره‌شده', 'Saved draft')
                    : t('یادداشت ذخیره‌شده', 'Saved note')}
                </h4>
                <pre className="note-conflict" dir="auto">
                  {note.conflict.storedText || t('متن ذخیره‌شده خالی است.', 'The stored note is empty.')}
                </pre>
              </>
            )}
            {note.conflict.kind === 'draft' &&
              note.conflict.reviewed &&
              note.committedText !== note.conflict.storedText && (
                <>
                  <h4>{t('یادداشت فعلی بازی', 'Current game note')}</h4>
                  <pre className="note-conflict" dir="auto">
                    {note.committedText || t('یادداشت بازی خالی است.', 'The game note is empty.')}
                  </pre>
                </>
              )}
            <div className="actions">
              {note.conflict.kind === 'draft' && (
                <Button variant="secondary" disabled={app.saving} onClick={() => void note.reloadDraft()}>
                  {t('دریافت آخرین نسخه', 'Load the latest version')}
                </Button>
              )}
              <Button
                variant="secondary"
                disabled={app.saving || !recoverable}
                onClick={() => void note.acceptStored()}
              >
                {t('استفاده از این نسخه', 'Use this version')}
              </Button>
              <Button disabled={app.saving || !recoverable} onClick={() => void note.saveReviewedDraft()}>
                {t('ذخیره متن من', 'Save my text')}
              </Button>
              <Button
                variant="ghost"
                icon="download"
                onClick={() =>
                  downloadBlob(
                    new Blob([note.text], { type: 'text/plain;charset=utf-8' }),
                    'mafia-private-note.txt',
                  )
                }
              >
                {t('دانلود متن من', 'Download my draft')}
              </Button>
            </div>
          </div>
        </div>
      )}
      <Button
        variant="secondary"
        disabled={note.status === 'saved' || app.saving || note.conflict !== null || !note.ready}
        onClick={() => void note.flush()}
      >
        {t('ذخیره اکنون', 'Save now')}
      </Button>
    </section>
  );
}

function Discussion({ game }: { game: GameState }) {
  const app = useApp();
  const { t, n } = usePrefs();
  const key = `discussion-${game.phase?.id || 'setup'}`;
  let agenda: { speaker: string | null; candidates: string[]; challenges: string[]; defenses: string[] } = {
    speaker: null,
    candidates: [],
    challenges: [],
    defenses: [],
  };
  try {
    const parsed = JSON.parse(game.notes.find((note) => note.id === key)?.text || 'null');
    if (
      parsed &&
      Array.isArray(parsed.candidates) &&
      Array.isArray(parsed.challenges) &&
      Array.isArray(parsed.defenses)
    )
      agenda = parsed;
  } catch {}
  const save = (next: typeof agenda) =>
    void app.command(game, { type: 'set-note', note: { id: key, text: JSON.stringify(next) } });
  const toggle = (field: 'candidates' | 'challenges' | 'defenses', id: string) =>
    save({
      ...agenda,
      [field]: agenda[field].includes(id) ? agenda[field].filter((x) => x !== id) : [...agenda[field], id],
    });
  return (
    <section className="panel">
      <h2>{t('نوبت بازیکنان', 'Player turns')}</h2>
      <p className="help-text">
        {t(
          'این فهرست ابزار ثبت گرداننده است؛ حق چالش یا ورود به دفاع را از قواعد سناریو استنتاج نمی‌کند. هر مرحله فهرست مستقل دارد.',
          'This is a moderator checklist. It does not infer challenge rights or defense eligibility from incomplete rules. Each phase has its own list.',
        )}
      </p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>{t('بازیکن', 'Player')}</th>
              <th>{t('صحبت', 'Speaking')}</th>
              <th>{t('چالش', 'Challenge')}</th>
              <th>{t('نامزد', 'Candidate')}</th>
              <th>{t('دفاع', 'Defense')}</th>
            </tr>
          </thead>
          <tbody>
            {game.players
              .filter((p) => p.status === 'alive')
              .map((player) => (
                <tr key={player.id}>
                  <th>
                    <span className="seat-number">
                      {n(game.seats.find((s) => s.playerId === player.id)!.number)}
                    </span>{' '}
                    <bdi>{player.name}</bdi>
                  </th>
                  <td>
                    <button
                      className={`button button-${agenda.speaker === player.id ? 'primary' : 'ghost'}`}
                      disabled={app.saving || !player.rights.maySpeak}
                      onClick={() =>
                        save({ ...agenda, speaker: agenda.speaker === player.id ? null : player.id })
                      }
                    >
                      {agenda.speaker === player.id ? t('در حال صحبت', 'Speaking') : t('انتخاب', 'Select')}
                    </button>
                  </td>
                  {(['challenges', 'candidates', 'defenses'] as const).map((field) => (
                    <td key={field}>
                      <input
                        type="checkbox"
                        aria-label={`${field}: ${player.name}`}
                        checked={agenda[field].includes(player.id)}
                        disabled={app.saving}
                        onChange={() => toggle(field, player.id)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function GameBackup({
  game,
  note,
  onClose,
  onNoteProblem,
}: {
  game: GameState;
  note: ModeratorNoteModel;
  onClose: () => void;
  onNoteProblem: () => void;
}) {
  const app = useApp();
  const { t } = usePrefs();
  const [encrypted, setEncrypted] = useState(true),
    [passphrase, setPassphrase] = useState(''),
    [busy, setBusy] = useState(false);
  const controller = useRef(new AbortController());
  useEffect(() => () => controller.current.abort(), []);
  const backup = async () => {
    if (!app.store || !app.session || busy) return;
    setBusy(true);
    try {
      const committed = await note.flush();
      if (controller.current.signal.aborted) return;
      if (!committed) {
        app.notify(
          'یادداشت هنوز در بازی ثبت نشده است. ابتدا ذخیره یا تعارض آن را بررسی کن؛ فایل پشتیبان ساخته نشد.',
          'The note is not committed yet. Review its save or conflict first; no backup file was created.',
          'warn',
        );
        onNoteProblem();
        return;
      }
      const blob = await app.store.exportBackup(
        { kind: 'game', session: app.session, gameId: game.id },
        { ...(encrypted ? { passphrase } : {}), signal: controller.current.signal },
      );
      if (controller.current.signal.aborted) return;
      downloadBlob(blob, `mafia-game-${game.id}${encrypted ? '.encrypted' : ''}.json`);
      setPassphrase('');
      onClose();
    } catch (error) {
      if (!controller.current.signal.aborted) app.report(error);
    } finally {
      if (!controller.current.signal.aborted) setBusy(false);
    }
  };
  return (
    <Modal title={t('پشتیبان این بازی', 'Back up this game')} onClose={onClose}>
      <p>
        {t(
          'فایل شامل نقش‌ها، یادداشت‌ها و تاریخچه محرمانه است. عبارت عبور فراموش‌شده قابل بازیابی نیست.',
          'The file includes roles, private notes and history. A forgotten passphrase cannot be recovered.',
        )}
      </p>
      <label className="check-field">
        <input type="checkbox" checked={encrypted} onChange={(e) => setEncrypted(e.target.checked)} />
        {t('رمزگذاری فایل', 'Encrypt the file')}
      </label>
      {encrypted && (
        <Field label={t('عبارت عبور فایل (حداقل ۱۲ نویسه)', 'File passphrase (at least 12 characters)')}>
          <input
            type="password"
            autoComplete="new-password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
          />
        </Field>
      )}
      <Button
        icon="download"
        disabled={busy || (encrypted && [...passphrase].length < 12)}
        onClick={() => void backup()}
      >
        {busy
          ? t('ثبت یادداشت و ساخت پشتیبان…', 'Saving note and preparing backup…')
          : t('دانلود پشتیبان', 'Download backup')}
      </Button>
    </Modal>
  );
}

function SeatingDialog({ game, onClose }: { game: GameState; onClose: () => void }) {
  const app = useApp();
  const { t, n } = usePrefs();
  const [seats, setSeats] = useState([...game.seats].sort((a, b) => a.number - b.number));
  const move = (index: number, direction: -1 | 1) => {
    const next = [...seats],
      other = index + direction;
    if (other < 0 || other >= next.length) return;
    const a = next[index],
      b = next[other];
    next[index] = { number: a.number, playerId: b.playerId };
    next[other] = { number: b.number, playerId: a.playerId };
    setSeats(next);
  };
  return (
    <Modal title={t('چیدمان صندلی‌ها', 'Seat arrangement')} onClose={onClose}>
      <p>
        {t(
          'نقش هر فرد همراه همان فرد می‌ماند. این تغییر فقط پیش از نمایش اولین کارت مجاز است.',
          'Each role stays with its assigned player. Seating can be changed only before the first card is shown.',
        )}
      </p>
      <div className="stack-tight">
        {seats.map((seat, index) => (
          <div className="seat-editor-row" key={seat.playerId}>
            <span className="seat-number">{n(seat.number)}</span>
            <bdi>{game.players.find((p) => p.id === seat.playerId)?.name}</bdi>
            <button
              className="icon-button"
              aria-label={`${t('صندلی قبلی', 'Previous seat')}: ${seat.number}`}
              disabled={index === 0 || app.saving}
              onClick={() => move(index, -1)}
            >
              ↑
            </button>
            <button
              className="icon-button"
              aria-label={`${t('صندلی بعدی', 'Next seat')}: ${seat.number}`}
              disabled={index === seats.length - 1 || app.saving}
              onClick={() => move(index, 1)}
            >
              ↓
            </button>
          </div>
        ))}
      </div>
      <Button
        disabled={app.saving}
        icon="check"
        onClick={() =>
          void app.command(game, { type: 'set-seating', seats }).then((next) => {
            if (next) onClose();
          })
        }
      >
        {t('ذخیره چیدمان', 'Save seating')}
      </Button>
    </Modal>
  );
}

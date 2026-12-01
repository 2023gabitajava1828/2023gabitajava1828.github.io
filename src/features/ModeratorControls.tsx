import { useMemo, useState } from 'react';
import { useApp } from '../app/AppProvider';
import { newId } from '../app/utilities';
import { validateTarget } from '../domain';
import { useGameCalculation } from '../app/useGameCalculation';
import type {
  AbilityDefinition,
  GameOutcome,
  GameState,
  ManualStateChange,
  PlayerState,
  PlayerStatus,
} from '../domain/types';
import { Badge, Button, Empty, Field, Modal } from '../ui/components';
import { Icon, TeamSymbol } from '../ui/Icons';
import { RoleGlyph } from '../ui/RoleGlyph';
import { usePrefs } from '../ui/preferences';
import { Timer, enableLocalAudio } from '../ui/Timer';
import { engineMessage, issueContext } from '../ui/engineMessages';
import { PolicyVotingPanel } from './PolicyVotingPanel';

export function TimerControls({ game }: { game: GameState }) {
  const app = useApp();
  const { t, n } = usePrefs();
  const [seconds, setSeconds] = useState(60),
    [visibility, setVisibility] = useState<'public' | 'moderator'>('public');
  return (
    <section className="panel timer-panel">
      <div className="section-heading">
        <Icon name="clock" />
        <h2>{t('زمان صحبت و دفاع', 'Speaking & defense timer')}</h2>
      </div>
      <Timer timer={game.timer} audible />
      <div className="timer-presets">
        {[30, 60, 90, 120].map((value) => (
          <button key={value} aria-pressed={seconds === value} onClick={() => setSeconds(value)}>
            {n(value)} {t('ثانیه', 'seconds')}
          </button>
        ))}
      </div>
      <div className="form-grid">
        <Field label={t('ثانیه', 'Seconds')}>
          <input
            type="number"
            min="1"
            max="86400"
            value={seconds}
            onChange={(e) => setSeconds(Number(e.target.value))}
          />
        </Field>
        <Field label={t('نمایش تایمر', 'Timer visibility')}>
          <select
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as 'public' | 'moderator')}
          >
            <option value="public">{t('عمومی', 'Public')}</option>
            <option value="moderator">{t('فقط گرداننده', 'Moderator only')}</option>
          </select>
        </Field>
      </div>
      <div className="actions">
        <Button
          icon="play"
          disabled={
            app.saving ||
            game.lifecycle !== 'active' ||
            !Number.isSafeInteger(seconds) ||
            seconds < 1 ||
            seconds > 86400
          }
          onClick={() => {
            enableLocalAudio();
            void app.command(game, { type: 'start-timer', durationMs: seconds * 1000, visibility });
          }}
        >
          {t('شروع', 'Start')}
        </Button>
        <Button
          variant="secondary"
          icon={game.timer.running ? 'pause' : 'play'}
          disabled={
            app.saving || (!game.timer.running && game.timer.remainingMs <= 0) || game.lifecycle !== 'active'
          }
          onClick={() =>
            void app.command(game, { type: game.timer.running ? 'pause-timer' : 'resume-timer' })
          }
        >
          {game.timer.running ? t('توقف', 'Pause') : t('ادامه', 'Resume')}
        </Button>
        <button
          className="icon-button"
          aria-label={t('بازنشانی تایمر', 'Reset timer')}
          disabled={app.saving}
          onClick={() => void app.command(game, { type: 'reset-timer' })}
        >
          <Icon name="undo" />
        </button>
      </div>
      <p className="help-text">
        {t(
          'صدای اعلان اختیاری است. در پس‌زمینه ممکن است مرورگر اجرای صدا را به تعویق بیندازد.',
          'Sound is optional. A browser may delay notifications in the background.',
        )}
      </p>
    </section>
  );
}

interface RulingRow {
  id: string;
  playerId: string;
  kind: ManualStateChange['kind'];
  value: string;
  maySpeak: boolean;
  mayVote: boolean;
  mayAct: boolean;
  mayBeTargeted: boolean;
  abilityId: string;
  uses: number;
}
function createRow(game: GameState, playerId?: string): RulingRow {
  return {
    id: newId('row'),
    playerId: playerId || game.players[0]?.id || '',
    kind: 'set-status',
    value: 'eliminated',
    maySpeak: true,
    mayVote: true,
    mayAct: true,
    mayBeTargeted: true,
    abilityId: '',
    uses: 0,
  };
}
function effectOf(row: RulingRow): ManualStateChange {
  switch (row.kind) {
    case 'set-status':
      return { kind: row.kind, playerId: row.playerId, status: row.value as PlayerStatus };
    case 'set-team':
      return { kind: row.kind, playerId: row.playerId, teamId: row.value };
    case 'set-role':
      return { kind: row.kind, playerId: row.playerId, roleId: row.value };
    case 'set-rights':
      return {
        kind: row.kind,
        playerId: row.playerId,
        rights: {
          maySpeak: row.maySpeak,
          mayVote: row.mayVote,
          mayAct: row.mayAct,
          mayBeTargeted: row.mayBeTargeted,
        },
      };
    case 'set-uses':
      return { kind: row.kind, playerId: row.playerId, abilityId: row.abilityId, uses: row.uses };
  }
}

export function ManualRulingDialog({
  game,
  onClose,
  playerId,
  resolve = false,
  correction = false,
}: {
  game: GameState;
  onClose: () => void;
  playerId?: string;
  resolve?: boolean;
  correction?: boolean;
}) {
  const app = useApp();
  const { t, prefs, n } = usePrefs();
  const [rows, setRows] = useState<RulingRow[]>(playerId ? [createRow(game, playerId)] : []),
    [reason, setReason] = useState(''),
    [resolves, setResolves] = useState(resolve);
  const edit = (id: string, change: Partial<RulingRow>) =>
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...change } : row)));
  const save = async () => {
    const shared = {
      rulingId: newId('ruling'),
      issueCodes: [correction ? 'CORRECT_PRIOR_ANNOUNCEMENT' : 'MODERATOR_DECISION'],
      reason,
      effects: rows.map(effectOf),
    };
    const updated = await app.command(
      game,
      correction
        ? { type: 'record-correction', ...shared }
        : { type: 'record-manual-ruling', ...shared, resolvesPhase: resolves },
    );
    if (updated) onClose();
  };
  return (
    <Modal
      wide
      title={
        correction
          ? t('اصلاح نتیجه اعلام‌شده', 'Correct an announced result')
          : t('ثبت تصمیم گرداننده', 'Record a moderator ruling')
      }
      onClose={onClose}
    >
      <div className="info-callout">
        <Icon name="shield" />
        <p>
          {t(
            'اثرها به ترتیب فهرست ثبت می‌شوند. دلیل تصمیم در تاریخچه محرمانه می‌ماند؛ اعلان عمومی در مرحله جدا انجام می‌شود. تغییر نقش به‌تنهایی تیم را عوض نمی‌کند.',
            'Effects are recorded in the listed order. Your reason stays in private history; public announcement is a separate step. Changing a role does not automatically change the player’s team.',
          )}
        </p>
      </div>
      {correction && (
        <p className="help-text">
          {t(
            'اعلان قبلی در سابقه باقی می‌ماند. اصلاح اکنون خصوصی ثبت می‌شود و برای نمایش به جمع، دوباره باید اعلان کنی.',
            'The previous disclosure stays in history. This correction is private until you announce it again.',
          )}
        </p>
      )}
      <div className="ruling-rows">
        {rows.map((row, index) => (
          <div className="ruling-row" key={row.id}>
            <div className="row-heading">
              <Badge>{n(index + 1)}</Badge>
              <button
                className="icon-button"
                aria-label={t('حذف اثر', 'Remove effect')}
                onClick={() => setRows((current) => current.filter((x) => x.id !== row.id))}
              >
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="form-grid">
              <Field label={t('بازیکن', 'Player')}>
                <select
                  value={row.playerId}
                  onChange={(e) => edit(row.id, { playerId: e.target.value, abilityId: '' })}
                >
                  {game.players.map((p) => (
                    <option key={p.id} value={p.id}>
                      {game.seats.find((s) => s.playerId === p.id)?.number}. {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('نوع تغییر', 'Change type')}>
                <select
                  value={row.kind}
                  onChange={(e) => {
                    const kind = e.target.value as RulingRow['kind'];
                    edit(row.id, {
                      kind,
                      value:
                        kind === 'set-status'
                          ? 'eliminated'
                          : kind === 'set-team'
                            ? game.scenario.teams[0].id
                            : kind === 'set-role'
                              ? game.scenario.roles[0].id
                              : '',
                      abilityId: '',
                    });
                  }}
                >
                  <option value="set-status">
                    {t('حذف، احیا یا غیرفعال', 'Eliminate, revive or deactivate')}
                  </option>
                  <option value="set-team">{t('تغییر تیم', 'Change team')}</option>
                  <option value="set-role">{t('تغییر نقش', 'Change role')}</option>
                  <option value="set-rights">
                    {t('اجازه صحبت، رای و استفاده از توانایی', 'Speaking, voting & ability permissions')}
                  </option>
                  <option value="set-uses">{t('تعداد مصرف توانایی', 'Ability usage count')}</option>
                </select>
              </Field>
            </div>
            {row.kind === 'set-status' && (
              <Field label={t('وضعیت جدید', 'New status')}>
                <select value={row.value} onChange={(e) => edit(row.id, { value: e.target.value })}>
                  <option value="eliminated">{t('حذف‌شده', 'Eliminated')}</option>
                  <option value="alive">{t('زنده', 'Alive')}</option>
                  <option value="inactive">{t('غیرفعال', 'Inactive')}</option>
                </select>
              </Field>
            )}
            {row.kind === 'set-team' && (
              <Field label={t('تیم جدید', 'New team')}>
                <select value={row.value} onChange={(e) => edit(row.id, { value: e.target.value })}>
                  {game.scenario.teams.map((team) => (
                    <option key={team.id} value={team.id}>
                      {team.name[prefs.language]}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {row.kind === 'set-role' && (
              <Field label={t('نقش جدید', 'New role')}>
                <select value={row.value} onChange={(e) => edit(row.id, { value: e.target.value })}>
                  {game.scenario.roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name[prefs.language]}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {row.kind === 'set-rights' && (
              <div className="checks-grid">
                {(['maySpeak', 'mayVote', 'mayAct', 'mayBeTargeted'] as const).map((key, i) => (
                  <label className="check-field" key={key}>
                    <input
                      type="checkbox"
                      checked={row[key]}
                      onChange={(e) => edit(row.id, { [key]: e.target.checked })}
                    />
                    {
                      [
                        t('حق صحبت', 'May speak'),
                        t('حق رای', 'May vote'),
                        t('استفاده از توانایی', 'May use abilities'),
                        t('هدف‌پذیر', 'May be targeted'),
                      ][i]
                    }
                  </label>
                ))}
              </div>
            )}
            {row.kind === 'set-uses' && (
              <div className="form-grid">
                <Field label={t('توانایی', 'Ability')}>
                  <select value={row.abilityId} onChange={(e) => edit(row.id, { abilityId: e.target.value })}>
                    <option value="">{t('انتخاب توانایی', 'Choose ability')}</option>
                    {game.resources
                      .filter((r) => r.playerId === row.playerId)
                      .map((resource) => {
                        const ability = game.scenario.roles
                          .flatMap((r) => r.abilities)
                          .find((a) => a.id === resource.abilityId);
                        return (
                          <option key={resource.abilityId} value={resource.abilityId}>
                            {ability?.name[prefs.language]} ({resource.uses})
                          </option>
                        );
                      })}
                  </select>
                </Field>
                <Field label={t('مصرف ثبت‌شده', 'Recorded uses')}>
                  <input
                    type="number"
                    min="0"
                    value={row.uses}
                    onChange={(e) => edit(row.id, { uses: Number(e.target.value) })}
                  />
                </Field>
              </div>
            )}
          </div>
        ))}
      </div>
      <Button
        variant="secondary"
        icon="plus"
        onClick={() => setRows((current) => [...current, createRow(game)])}
      >
        {t('افزودن اثر', 'Add an effect')}
      </Button>
      <Field
        label={t('دلیل تصمیم (محرمانه)', 'Reason (private)')}
        hint={t(
          'قاعده، ابهام یا توافقی که نتیجه بر اساس آن تعیین شد.',
          'Record the rule, ambiguity or agreement behind the result.',
        )}
      >
        <textarea
          value={reason}
          maxLength={5000}
          required
          rows={3}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
      {!correction && (
        <label className="check-field">
          <input
            type="checkbox"
            checked={resolves}
            disabled={game.phase?.resolved}
            onChange={(e) => setResolves(e.target.checked)}
          />
          {t(
            'تصمیم‌های این مرحله کامل شده و نتیجه آماده اعلان است.',
            'This phase is resolved and its result is ready to announce.',
          )}
        </label>
      )}
      <div className="actions">
        <Button
          disabled={
            app.saving || !reason.trim() || rows.some((row) => row.kind === 'set-uses' && !row.abilityId)
          }
          icon="check"
          onClick={() => void save()}
        >
          {t('ثبت تصمیم', 'Save ruling')}
        </Button>
        <Button variant="secondary" onClick={onClose}>
          {t('انصراف', 'Cancel')}
        </Button>
      </div>
    </Modal>
  );
}

function AbilityAction({
  game,
  player,
  ability,
}: {
  game: GameState;
  player: PlayerState;
  ability: AbilityDefinition;
}) {
  const app = useApp();
  const { t, n, prefs } = usePrefs();
  const [targets, setTargets] = useState<string[]>([]);
  const existing = game.intents.find((i) => i.actorPlayerId === player.id && i.abilityId === ability.id),
    resource = game.resources.find((r) => r.playerId === player.id && r.abilityId === ability.id);
  const role = game.scenario.roles.find((entry) => entry.id === player.roleId);
  const intent = {
    id: newId('intent'),
    phaseInstanceId: game.phase!.id,
    actorPlayerId: player.id,
    abilityId: ability.id,
    declaredTargets: targets,
    submittedAt: new Date().toISOString(),
    ruleRefs: ability.ruleRefs,
  };
  const validation = validateTarget(game, intent);
  return (
    <article className="ability-card">
      <div className="section-heading">
        <span className="role-token">
          <RoleGlyph
            name={`${role?.name.fa || ''} ${role?.name.en || ''}`}
            iconId={role?.iconId}
            team={player.teamId || undefined}
            versionKey={`${game.scenario.id}@${game.scenario.version}:${role?.id || ''}`}
            size={48}
          />
        </span>
        <div>
          <h3>{player.name}</h3>
          <span className="muted">{ability.name[prefs.language]}</span>
        </div>
        <Badge tone={existing ? 'good' : 'neutral'}>
          {existing
            ? t('ثبت شده', 'Recorded')
            : ability.maxUses === null
              ? t('بدون سقف مصرف', 'Unlimited uses')
              : `${n(resource?.uses || 0)} / ${n(ability.maxUses)}`}
        </Badge>
      </div>
      <p>{ability.description[prefs.language]}</p>
      {existing ? (
        <>
          <div className="target-summary">
            <strong>{t('هدف‌های ثبت‌شده: ', 'Recorded targets: ')}</strong>
            {existing.decision === 'pass'
              ? t('صرف‌نظر از توانایی', 'Ability passed')
              : existing.declaredTargets
                  .map((id) => game.players.find((p) => p.id === id)?.name)
                  .join('، ') || t('بدون هدف', 'No target')}
          </div>
          <Button
            variant="ghost"
            icon="undo"
            disabled={app.saving || game.phase?.resolved}
            onClick={() => void app.command(game, { type: 'remove-intent', intentId: existing.id })}
          >
            {t('اصلاح انتخاب', 'Edit choice')}
          </Button>
        </>
      ) : (
        <>
          <small className="muted">
            {t('تعداد هدف مجاز', 'Allowed targets')}: {n(ability.targets.min)}–{n(ability.targets.max)}
          </small>
          <div className="target-grid">
            {game.players.map((target) => (
              <label
                key={target.id}
                className={`target-option ${targets.includes(target.id) ? 'selected' : ''}`}
              >
                <input
                  type="checkbox"
                  checked={targets.includes(target.id)}
                  disabled={
                    app.saving ||
                    game.phase?.resolved ||
                    (!targets.includes(target.id) && targets.length >= ability.targets.max)
                  }
                  onChange={(e) =>
                    setTargets((current) =>
                      e.target.checked ? [...current, target.id] : current.filter((id) => id !== target.id),
                    )
                  }
                />
                <span>
                  {n(game.seats.find((s) => s.playerId === target.id)!.number)}. <bdi>{target.name}</bdi>
                </span>
                <small>
                  {target.status === 'alive' ? t('زنده', 'Alive') : t('خارج از بازی', 'Out of play')}
                </small>
              </label>
            ))}
          </div>
          {targets.length > 0 && !validation.valid && (
            <p className="help-text danger-text">
              {validation.issues.map((i) => engineMessage(i.code, prefs.language)).join(' · ')}
            </p>
          )}
          <Button
            variant="secondary"
            icon="check"
            disabled={app.saving || !validation.valid || game.phase?.resolved || game.lifecycle !== 'active'}
            onClick={() =>
              void app.command(game, {
                type: 'record-intent',
                intent: { ...intent, submittedAt: new Date().toISOString() },
              })
            }
          >
            {t('ثبت انتخاب', 'Record choice')}
          </Button>
          <Button
            variant="ghost"
            disabled={app.saving || game.phase?.resolved || game.lifecycle !== 'active'}
            onClick={() =>
              void app.command(game, {
                type: 'record-intent',
                intent: {
                  ...intent,
                  declaredTargets: [],
                  decision: 'pass',
                  submittedAt: new Date().toISOString(),
                },
              })
            }
          >
            {t('ثبت صرف‌نظر از توانایی', 'Record an explicit pass')}
          </Button>
        </>
      )}
    </article>
  );
}

export function PhaseActions({
  game,
  onRuling,
  onObservation,
}: {
  game: GameState;
  onRuling: () => void;
  onObservation: (id: string) => void;
}) {
  const { t, n, prefs } = usePrefs();
  const app = useApp();
  const [showPreview, setShowPreview] = useState(false);
  const phase = game.scenario.phases.find((p) => p.id === game.phase?.phaseId);
  const ordered = useMemo(() => {
    const roleOrder = phase?.wakeOrder || [];
    return game.players
      .filter((player) => player.status === 'alive')
      .flatMap((player) =>
        (game.scenario.roles.find((r) => r.id === player.roleId)?.abilities || [])
          .filter((a) => a.phaseIds.includes(phase?.id || ''))
          .map((ability) => ({ player, ability })),
      )
      .sort((a, b) => roleOrder.indexOf(a.player.roleId!) - roleOrder.indexOf(b.player.roleId!));
  }, [game, phase]);
  const previewState = useGameCalculation(game, 'resolvePhase', showPreview),
    preview = previewState.value;
  return (
    <div className="stack">
      <section className="panel">
        <div className="section-heading">
          <Icon name={phase?.kind === 'night' ? 'moon' : 'sun'} />
          <h2>{t('راهنمای مرحله', 'Phase guide')}</h2>
          <Badge>{phase?.name[prefs.language]}</Badge>
        </div>
        <p>
          {t(
            'ترتیب بیداری و ترتیب اجرای اثر دو چیز جدا هستند. فقط طبق نسخه انتخابی پیش برو و موارد نامشخص را با دلیل ثبت کن.',
            'Wake order and effect order are separate. Follow the selected version and record a reason for unresolved decisions.',
          )}
        </p>
        {phase?.wakeOrder.length ? (
          <ol className="wake-order">
            {phase.wakeOrder.map((id) => (
              <li key={id}>{game.scenario.roles.find((r) => r.id === id)?.name[prefs.language]}</li>
            ))}
          </ol>
        ) : (
          <p className="help-text">
            {t(
              'برای این ترکیب، ترتیب بیداری رسمی تعریف نشده است.',
              'No official wake order is defined for this composition.',
            )}
          </p>
        )}
      </section>
      {ordered.length ? (
        <div className="abilities-grid">
          {ordered.map(({ player, ability }) => (
            <AbilityAction
              key={`${game.phase?.id}:${player.id}:${ability.id}`}
              game={game}
              player={player}
              ability={ability}
            />
          ))}
        </div>
      ) : (
        <Empty
          icon="moon"
          title={t('توانایی مشخصی برای این مرحله تعریف نشده', 'No abilities are defined for this phase')}
          action={
            <Button
              variant="secondary"
              icon="edit"
              onClick={onRuling}
              disabled={!['active', 'paused'].includes(game.lifecycle)}
            >
              {t('ثبت تصمیم دستی', 'Record a manual ruling')}
            </Button>
          }
        >
          {t(
            'گرداننده می‌تواند حذف، احیا، تغییر تیم یا نقش و مصرف توانایی را همراه دلیل ثبت کند. برنامه نتیجه‌ای را حدس نمی‌زند.',
            'The moderator can record eliminations, revivals, team or role changes and usage with a reason. The app does not invent an outcome.',
          )}
        </Empty>
      )}
      <section className="panel">
        <div className="section-heading">
          <Icon name="shield" />
          <h2>{t('بررسی نتیجه قبل از اعلان', 'Review before announcement')}</h2>
        </div>
        <p>
          {t(
            'نتیجه فقط با اقدام جداگانه «اعلان عمومی» به جمع نشان داده می‌شود.',
            'Results reach the public display only through the separate public announcement action.',
          )}
        </p>
        <div className="actions">
          <Button
            variant="secondary"
            icon="eye"
            disabled={game.lifecycle !== 'active' || game.phase?.resolved}
            onClick={() => setShowPreview(true)}
          >
            {t('پیش‌نمایش نتیجه', 'Preview result')}
          </Button>
          <Button icon="edit" onClick={onRuling} disabled={!['active', 'paused'].includes(game.lifecycle)}>
            {game.phase?.announced
              ? t('اصلاح نتیجه اعلام‌شده', 'Correct announced result')
              : t('ثبت تصمیم گرداننده', 'Record moderator ruling')}
          </Button>
        </div>
        {previewState.loading && <p role="status">{t('در حال محاسبه…', 'Calculating…')}</p>}
        {preview && (
          <div className="resolution-preview">
            <Badge tone={preview.status === 'ready' ? 'good' : 'warn'}>
              {preview.status === 'ready'
                ? t('آماده ثبت', 'Ready to record')
                : t('نیازمند تصمیم گرداننده', 'Moderator decision required')}
            </Badge>
            {preview.issues.map((issue, i) => (
              <div key={i}>
                <p>
                  {engineMessage(issue.code, prefs.language)}{' '}
                  <strong>{issueContext(issue, game.scenario, game, prefs.language)}</strong>
                </p>
                <details>
                  <summary>{t('جزئیات فنی', 'Technical details')}</summary>
                  <code>{issue.code}</code>
                </details>
              </div>
            ))}
            {preview.effects.map((effect, i) => (
              <div key={effect.id}>
                {n(i + 1)}.{' '}
                {effect.targetId && <bdi>{game.players.find((p) => p.id === effect.targetId)?.name}: </bdi>}
                {engineMessage(effect.explanationKey, prefs.language)}
              </div>
            ))}
            {preview.status === 'ready' && (
              <Button disabled={app.saving} onClick={() => void app.command(game, { type: 'resolve-phase' })}>
                {t('ثبت نتیجه محاسبه‌شده', 'Commit computed result')}
              </Button>
            )}
          </div>
        )}
      </section>
      {game.phaseResolution && (
        <section className="panel">
          <h2>{t('اثرهای ثبت‌شده این مرحله', 'Recorded effects in this phase')}</h2>
          <ol>
            {game.phaseResolution.effects.map((effect) => (
              <li key={effect.id}>
                {effect.targetId && (
                  <bdi>{game.players.find((player) => player.id === effect.targetId)?.name}: </bdi>
                )}
                {engineMessage(effect.explanationKey, prefs.language)}
              </li>
            ))}
          </ol>
        </section>
      )}
      {game.observations.length > 0 && (
        <section className="panel">
          <h2>{t('پاسخ‌های محرمانه بازیکنان', 'Private observations for players')}</h2>
          <p className="help-text">
            {t(
              'پاسخ فقط به بازیکن مربوط نمایش داده می‌شود. پس از نمایش، نمی‌توان اقدامات قبل از آن را بازگرداند.',
              'The result is shown only to its recipient. Showing it prevents undoing earlier actions.',
            )}
          </p>
          <div className="stack-tight">
            {game.observations.map((observation) => (
              <div className="observation-row" key={observation.id}>
                <strong>{game.players.find((player) => player.id === observation.playerId)?.name}</strong>
                <span>
                  {t('درباره', 'About')}{' '}
                  {game.players.find((player) => player.id === observation.subjectPlayerId)?.name ||
                    t('نامعلوم', 'Unknown')}
                </span>
                <Button
                  variant="secondary"
                  icon="eye"
                  onClick={() => onObservation(observation.id)}
                  disabled={!['active', 'paused'].includes(game.lifecycle)}
                >
                  {t('نمایش خصوصی پاسخ', 'Reveal private observation')}
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function VotingPanel({ game }: { game: GameState }) {
  const app = useApp();
  const { t, n } = usePrefs();
  const phase = game.scenario.phases.find((p) => p.id === game.phase?.phaseId);
  if (phase?.voting)
    return (
      <PolicyVotingPanel
        key={`${game.phase?.id}:${game.voting?.id || 'new'}:${game.voting?.closedAt || 'open'}`}
        game={game}
      />
    );
  const eligible = game.players.filter((p) => p.status === 'alive' && p.rights.mayVote);
  const votes = game.votes.filter((v) => v.phaseInstanceId === game.phase?.id);
  const counts = game.players
    .map((p) => ({ player: p, count: votes.filter((v) => v.targetId === p.id).length }))
    .filter((p) => p.count > 0)
    .sort((a, b) => b.count - a.count);
  const canVote =
    ['day', 'vote'].includes(phase?.kind || '') && game.lifecycle === 'active' && !game.phase?.resolved;
  return (
    <div className="stack">
      <section className="panel">
        <div className="section-heading">
          <Icon name="vote" />
          <h2>{t('ثبت آرای این مرحله', 'Votes in this phase')}</h2>
          <Badge>
            {n(votes.length)} / {n(eligible.length)}
          </Badge>
        </div>
        <p className="help-text">
          {t(
            'هر رای‌دهنده یک رای ثبت‌شده دارد؛ انتخاب دوباره، همان رای را اصلاح می‌کند. حدنصاب، تساوی و حذف در حالت دستی به تصمیم مستند گرداننده نیاز دارند.',
            'Each voter has one recorded vote; another selection edits that vote. Quorum, ties and elimination require a documented moderator ruling in manual mode.',
          )}
        </p>
        {!canVote && (
          <div className="info-callout">
            <p>
              {t(
                'ثبت رای فقط در مرحله روز یا رای‌گیری فعال و حل‌نشده مجاز است.',
                'Votes can be recorded in an active, unresolved day or voting phase.',
              )}
            </p>
          </div>
        )}
        <div className="voting-list">
          {eligible.map((p) => (
            <label className="vote-row" key={p.id}>
              <span>
                <b className="seat-number">{n(game.seats.find((s) => s.playerId === p.id)!.number)}</b>
                <bdi>{p.name}</bdi>
              </span>
              <select
                aria-label={`${t('رای', 'Vote')}: ${p.name}`}
                value={
                  votes.find((v) => v.voterId === p.id)?.targetId ??
                  (votes.some((v) => v.voterId === p.id) ? 'abstain' : 'unrecorded')
                }
                disabled={!canVote || app.saving}
                onChange={(e) => {
                  if (e.target.value !== 'unrecorded')
                    void app.command(game, {
                      type: 'record-vote',
                      voterId: p.id,
                      targetId: e.target.value === 'abstain' ? null : e.target.value,
                    });
                }}
              >
                <option value="unrecorded">{t('ثبت نشده', 'Not recorded')}</option>
                <option value="abstain">{t('رای ممتنع', 'Abstain')}</option>
                {game.players.map((target) => (
                  <option key={target.id} value={target.id}>
                    {game.seats.find((s) => s.playerId === target.id)!.number}. {target.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </section>
      <section className="panel">
        <h2>{t('شمارش آرا', 'Vote count')}</h2>
        {counts.length ? (
          counts.map(({ player, count }) => (
            <div className="vote-count" key={player.id}>
              <bdi>{player.name}</bdi>
              <div className="vote-bar">
                <span style={{ width: `${(count / Math.max(eligible.length, 1)) * 100}%` }} />
              </div>
              <strong>{n(count)}</strong>
            </div>
          ))
        ) : (
          <p className="muted">
            {t('هنوز رای به بازیکنی ثبت نشده است.', 'No player has a recorded vote yet.')}
          </p>
        )}
        <p>
          {t('ممتنع', 'Abstentions')}: {n(votes.filter((v) => v.targetId === null).length)}
        </p>
        <p className="help-text">
          {t(
            'نتیجه شمارش به‌تنهایی فرمان حذف بازیکن نیست.',
            'The vote count does not automatically eliminate a player.',
          )}
        </p>
      </section>
    </div>
  );
}

export function FinishGameDialog({
  game,
  onClose,
  correction = false,
}: {
  game: GameState;
  onClose: () => void;
  correction?: boolean;
}) {
  const app = useApp();
  const { t, prefs } = usePrefs();
  const [kind, setKind] = useState<GameOutcome['kind']>(
      correction ? game.outcome?.kind || 'winners' : 'winners',
    ),
    [teams, setTeams] = useState<string[]>(correction ? [...(game.outcome?.winnerTeamIds || [])] : []),
    [players, setPlayers] = useState<string[]>(correction ? [...(game.outcome?.winnerPlayerIds || [])] : []),
    [reason, setReason] = useState('');
  const evaluationState = useGameCalculation(game, 'evaluateWin', !correction),
    evaluation = evaluationState.value;
  const save = async (outcome: GameOutcome) => {
    const command = correction
      ? { type: 'correct-outcome' as const, outcome, reason }
      : { type: 'finish-game' as const, outcome };
    if (await app.command(game, command)) onClose();
  };
  return (
    <Modal
      title={
        correction
          ? t('اصلاح نتیجه نهایی', 'Correct final result')
          : t('ثبت نتیجه نهایی', 'Record final result')
      }
      onClose={onClose}
    >
      <p>
        {correction
          ? t(
              'نتیجه قبلی در تاریخچه حفظ می‌شود. نتیجه تازه و برندگان بلافاصله در آمار و نمای عمومی اعمال می‌شوند. دلیل اصلاح محرمانه می‌ماند.',
              'The previous result stays in history. The new result and winners immediately update statistics and the public display. The correction reason stays private.',
            )
          : t(
              'پایان بازی و نام برندگان در نمای عمومی دیده می‌شود. دلیل تصمیم در تاریخچه خصوصی می‌ماند.',
              'Completion and winners are public. Your decision reason remains in private history.',
            )}
      </p>
      {!correction && evaluation?.status === 'resolved' && (
        <div className="info-callout">
          <p>{t('شرط برد تعریف‌شده برقرار است.', 'A defined victory condition is satisfied.')}</p>
          <Button onClick={() => void save(evaluation.outcome)} disabled={app.saving}>
            {t('ثبت برد بر اساس قاعده', 'Record rule-based result')}
          </Button>
        </div>
      )}
      {!correction && evaluation?.status === 'needs-ruling' && (
        <p className="help-text">
          {t(
            'قواعد برد برای تصمیم خودکار کافی نیستند. نتیجه را با دلیل ثبت کن.',
            'The rules are insufficient for an automatic victory decision. Record the result with a reason.',
          )}
        </p>
      )}
      {!correction && evaluationState.loading && (
        <p role="status">{t('بررسی شرط‌های برد…', 'Checking victory conditions…')}</p>
      )}
      <Field label={t('نوع نتیجه', 'Result type')}>
        <select value={kind} onChange={(e) => setKind(e.target.value as GameOutcome['kind'])}>
          <option value="winners">{t('پیروزی تیم یا بازیکن', 'Team or player victory')}</option>
          <option value="draw">{t('مساوی', 'Draw')}</option>
          <option value="no-winner">{t('بدون برنده', 'No winner')}</option>
          <option value="cancelled">{t('لغو بازی', 'Cancelled')}</option>
        </select>
      </Field>
      {kind === 'winners' && (
        <>
          <h3>{t('تیم‌های برنده', 'Winning teams')}</h3>
          <div className="checks-grid">
            {game.scenario.teams.map((team) => (
              <label className="check-field" key={team.id}>
                <input
                  type="checkbox"
                  checked={teams.includes(team.id)}
                  onChange={(e) =>
                    setTeams((current) =>
                      e.target.checked ? [...current, team.id] : current.filter((id) => id !== team.id),
                    )
                  }
                />
                <TeamSymbol symbol={team.symbol} /> {team.name[prefs.language]}
              </label>
            ))}
          </div>
          <Field label={t('برندگان مستقل یا شخصی (اختیاری)', 'Individual or independent winners (optional)')}>
            <select
              multiple
              value={players}
              onChange={(e) => setPlayers(Array.from(e.target.selectedOptions, (o) => o.value))}
            >
              {game.players.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
        </>
      )}
      <Field
        label={
          correction
            ? t('دلیل اصلاح (محرمانه)', 'Correction reason (private)')
            : t('دلیل نتیجه (محرمانه)', 'Result reason (private)')
        }
      >
        <textarea value={reason} maxLength={5000} rows={3} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <Button
        icon="check"
        disabled={app.saving || !reason.trim() || (kind === 'winners' && !teams.length && !players.length)}
        onClick={() =>
          void save({
            kind,
            winnerTeamIds: kind === 'winners' ? teams : [],
            winnerPlayerIds: kind === 'winners' ? players : [],
            basis: 'manual',
            reason,
            ruleRefs: [],
          })
        }
      >
        {correction
          ? t('ثبت اصلاح نتیجه', 'Record correction')
          : t('ثبت و پایان بازی', 'Record & finish game')}
      </Button>
    </Modal>
  );
}

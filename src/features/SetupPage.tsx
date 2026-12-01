import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, type Preset } from '../app/AppProvider';
import { useDraft } from '../app/useDraft';
import { countRoles, defaultCounts, makeAllocation } from '../app/setup';
import { newId } from '../app/utilities';
import { manualScenario } from '../data/manual-scenario';
import { validateSetup } from '../domain';
import type { GameMode, PlayerInput, ScenarioDefinition } from '../domain/types';
import type { StoredDocument } from '../storage/types';
import { Badge, Button, Field, PageTitle } from '../ui/components';
import { Icon, TeamSymbol } from '../ui/Icons';
import { usePrefs } from '../ui/preferences';
import { engineMessage, issueContext } from '../ui/engineMessages';
import { RolePicker } from './setup/RolePicker';
import { findProjectScenario } from './catalog/builtins';

interface SetupDraft {
  name: string;
  scenarioKey: string;
  mode: GameMode;
  presetId: string | null;
  players: PlayerInput[];
  counts: Record<string, number>;
  method: 'random' | 'ordered';
  favoriteId?: string | null;
  favoriteRevision?: number | null;
}
function validDraft(value: unknown): value is SetupDraft {
  const d = value as SetupDraft;
  return (
    !!d &&
    typeof d.name === 'string' &&
    typeof d.scenarioKey === 'string' &&
    ['standard', 'custom', 'distributor'].includes(d.mode) &&
    Array.isArray(d.players) &&
    d.players.length <= 1000 &&
    d.players.every((p) => typeof p.id === 'string' && typeof p.name === 'string') &&
    !!d.counts &&
    Object.values(d.counts).every((v) => Number.isSafeInteger(v) && v >= 0 && v <= 1000) &&
    ['random', 'ordered'].includes(d.method) &&
    (d.favoriteId === undefined || d.favoriteId === null || typeof d.favoriteId === 'string') &&
    (d.favoriteRevision === undefined ||
      d.favoriteRevision === null ||
      (Number.isSafeInteger(d.favoriteRevision) && d.favoriteRevision > 0))
  );
}
const keyOf = (s: ScenarioDefinition) => `${s.id}@${s.version}`;

export function SetupPage({
  navigate,
  copyId,
  favoriteId,
}: {
  navigate: (path: string) => void;
  copyId?: string;
  favoriteId?: string;
}) {
  const app = useApp();
  const { t, n, prefs } = usePrefs();
  const source = app.games.find((g) => g.id === copyId);
  const requestedFavorite =
    !copyId && favoriteId ? app.presets.find((preset) => preset.id === favoriteId) : undefined;
  const draft = useDraft<SetupDraft>(
    `draft.setup.${copyId || (favoriteId ? `favorite.${favoriteId}` : 'new')}`,
    () => ({
      name: source
        ? `${t('کپی', 'Copy')} ${source.name}`
        : requestedFavorite?.value.name || t('بازی جدید', 'New game'),
      scenarioKey: source
        ? keyOf(source.scenario)
        : requestedFavorite
          ? `${requestedFavorite.value.scenarioId}@${requestedFavorite.value.scenarioVersion}`
          : keyOf(manualScenario),
      mode: source?.mode || 'custom',
      presetId: source?.presetId || null,
      players: source
        ? source.players.map(({ id, name }) => ({ id, name }))
        : Array.from({ length: requestedFavorite?.value.playerCount ?? 10 }, (_, i) => ({
            id: newId('player'),
            name: `${t('بازیکن', 'Player')} ${i + 1}`,
          })),
      counts: source
        ? countRoles(source.players)
        : requestedFavorite
          ? { ...requestedFavorite.value.roleCounts }
          : { citizen: 7, mafia: 3, independent: 0 },
      method: 'random',
      favoriteId: requestedFavorite?.id ?? null,
      favoriteRevision: requestedFavorite?.revision ?? null,
    }),
    validDraft,
  );
  const [busy, setBusy] = useState(false);
  const scope = useMemo(() => ({ store: app.store, session: app.session }), [app.store, app.session]);
  const current = useRef(scope),
    mounted = useRef(true),
    inFlight = useRef(false);
  current.current = scope;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const isCurrent = () => mounted.current && current.current === scope;
  const d = draft.value;
  const available = useMemo(() => {
    // A recovered draft keeps its exact definition and deck. Retired exercises
    // are not offered when creating a fresh game and never replace user data.
    const retained = findProjectScenario(d.scenarioKey);
    const map = new Map(
      [
        manualScenario,
        ...(retained ? [retained] : []),
        ...app.scenarios.map((entry) => entry.value),
        ...(source ? [source.scenario] : []),
      ].map((definition) => [keyOf(definition), definition]),
    );
    return [...map.values()];
  }, [app.scenarios, source, d.scenarioKey]);
  const scenario = available.find((entry) => keyOf(entry) === d.scenarioKey) || manualScenario;
  const scenarioMissing = keyOf(scenario) !== d.scenarioKey;
  const favorite = app.presets.find((preset) => preset.id === d.favoriteId);
  const favoriteStale = !!d.favoriteId && (!favorite || favorite.revision !== d.favoriteRevision);
  const requestedMissing = !!favoriteId && !copyId && !requestedFavorite && !d.favoriteId;
  const set = (change: Partial<SetupDraft>) => draft.update({ ...d, ...change });
  const count = d.players.length,
    total = Object.values(d.counts).reduce((a, b) => a + b, 0);
  const allocation = useMemo(() => {
    try {
      return makeAllocation(d.players, d.counts, 'ordered');
    } catch {
      return [];
    }
  }, [d.players, d.counts]);
  const seats = d.players.map((p, i) => ({ number: i + 1, playerId: p.id }));
  const validation = validateSetup(scenario, {
    mode: d.mode,
    presetId: d.presetId,
    players: d.players,
    seats,
    allocation,
  });
  const creationBlocked =
    busy ||
    app.saving ||
    draft.conflict ||
    requestedMissing ||
    scenarioMissing ||
    !d.name.trim() ||
    !validation.valid ||
    total !== count;
  const changeCount = (value: number) => {
    if (!Number.isSafeInteger(value) || value < 1 || value > 1000) return;
    const players = d.players.slice(0, value);
    while (players.length < value)
      players.push({ id: newId('player'), name: `${t('بازیکن', 'Player')} ${players.length + 1}` });
    set({ players });
  };
  const selectScenario = (key: string) => {
    const next = available.find((s) => keyOf(s) === key);
    if (!next) return;
    const matchingPreset = next.presets.find((preset) => preset.playerCount === count);
    if (matchingPreset) {
      applyStandard(matchingPreset.id, next);
      return;
    }
    set({
      scenarioKey: key,
      presetId: null,
      mode: d.mode === 'standard' ? 'custom' : d.mode,
      counts: defaultCounts(next, count),
      favoriteId: null,
      favoriteRevision: null,
    });
  };
  const applyStandard = (id: string, definition = scenario) => {
    const preset = definition.presets.find((p) => p.id === id);
    if (!preset) return;
    const players = d.players.slice(0, preset.playerCount);
    while (players.length < preset.playerCount)
      players.push({ id: newId('player'), name: `${t('بازیکن', 'Player')} ${players.length + 1}` });
    set({
      scenarioKey: keyOf(definition),
      presetId: id,
      mode: 'standard',
      players,
      counts: Object.fromEntries(preset.roles.map((r) => [r.roleId, r.count])),
      favoriteId: null,
      favoriteRevision: null,
    });
  };
  const create = async () => {
    if (creationBlocked || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      if (!(await draft.flush()) || !isCurrent()) return;
      const game = await app.create({
        name: d.name,
        scenario,
        mode: d.mode,
        presetId: d.presetId,
        players: d.players,
        seats,
      });
      if (!game) return;
      const assigned = await app.command(game, {
        type: 'set-allocation',
        allocation: makeAllocation(d.players, d.counts, d.method),
        method: d.method,
      });
      if (isCurrent()) navigate(`/game/${(assigned || game).id}`);
    } finally {
      inFlight.current = false;
      if (isCurrent()) setBusy(false);
    }
  };
  const applyFavorite = (record: StoredDocument<Preset>) => {
    const players = d.players.slice(0, record.value.playerCount);
    while (players.length < record.value.playerCount)
      players.push({ id: newId('player'), name: `${t('بازیکن', 'Player')} ${players.length + 1}` });
    set({
      name: record.value.name,
      scenarioKey: `${record.value.scenarioId}@${record.value.scenarioVersion}`,
      players,
      counts: { ...record.value.roleCounts },
      mode: 'custom',
      presetId: null,
      favoriteId: record.id,
      favoriteRevision: record.revision,
    });
  };
  const savePreset = async (update = false) => {
    if (creationBlocked || inFlight.current || (update && (!favorite || favoriteStale))) return;
    inFlight.current = true;
    setBusy(true);
    const preset: Preset = {
      id: update ? favorite!.id : newId('preset'),
      name: d.name,
      scenarioId: scenario.id,
      scenarioVersion: scenario.version,
      roleCounts: { ...d.counts },
      playerCount: count,
    };
    const expected = update ? d.favoriteRevision! : null;
    try {
      if (!(await draft.flush()) || !isCurrent()) return;
      if (await app.saveDocument('presets', preset.id, preset, expected)) {
        if (!isCurrent()) return;
        draft.update({ ...d, favoriteId: preset.id, favoriteRevision: (expected ?? 0) + 1 });
        const settled = await draft.flush();
        if (!isCurrent()) return;
        app.notify(
          settled ? 'ترکیب محبوب ذخیره شد.' : 'ترکیب ذخیره شد، اما پیش‌نویس نیاز به بررسی دارد.',
          settled ? 'Favorite composition saved.' : 'The composition was saved, but the draft needs review.',
          settled ? 'good' : 'warn',
        );
      }
    } catch (error) {
      if (isCurrent()) app.report(error);
    } finally {
      inFlight.current = false;
      if (isCurrent()) setBusy(false);
    }
  };
  const replaceFavorite = async (record: StoredDocument<Preset>) => {
    if (inFlight.current || draft.pending || app.saving) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const reloaded = await draft.reload();
      if (!isCurrent() || !reloaded?.ready || reloaded.conflict) return;
      applyFavorite(record);
      await draft.flush();
    } finally {
      inFlight.current = false;
      if (isCurrent()) setBusy(false);
    }
  };
  if (!draft.ready)
    return (
      <div className="loading-state" role="status">
        {draft.conflict
          ? t(
              'پیش‌نویس قابل خواندن نیست؛ برای بازیابی به تنظیمات برو.',
              'This draft could not be read. Open settings for recovery.',
            )
          : t('بازیابی پیش‌نویس…', 'Restoring draft…')}
      </div>
    );
  return (
    <div className="setup-page">
      {draft.conflict && (
        <div className="notice notice-warn" role="alert">
          <p>
            {t(
              'پیش‌نویس در تب دیگری تغییر کرده است. متن فعلی را پیش از جایگزینی نگه دار؛ با انتخاب زیر، نسخه ذخیره‌شده دوباره باز می‌شود.',
              'Another tab changed this draft. Preserve your current text before replacing it; the action below opens the stored draft again.',
            )}
          </p>
          <Button
            variant="secondary"
            disabled={busy || app.saving || draft.pending}
            onClick={() => void draft.reload()}
          >
            {t('جایگزینی پیش‌نویس با نسخه ذخیره‌شده', 'Replace draft with stored version')}
          </Button>
        </div>
      )}
      {requestedMissing && (
        <div className="notice notice-warn" role="alert">
          <p>
            {t(
              'ترکیب انتخاب‌شده در این فضای محلی پیدا نشد.',
              'The selected composition was not found in this workspace.',
            )}
          </p>
          <Button variant="secondary" onClick={() => navigate('/new')}>
            {t('ساخت بازی جداگانه', 'Start a separate game')}
          </Button>
        </div>
      )}
      {scenarioMissing && (
        <p className="notice notice-warn" role="alert">
          {t(
            'نسخه سناریوی این ترکیب موجود نیست. همان نسخه را وارد کن یا سناریوی دیگری انتخاب کن.',
            'This composition’s scenario version is unavailable. Import that version or select another scenario.',
          )}
        </p>
      )}
      {favoriteStale && (
        <div className="notice notice-warn" role="alert">
          <p>
            {t(
              'ترکیب ذخیره‌شده تغییر کرده یا حذف شده است. ویرایش شما حفظ می‌شود؛ ذخیره روی نسخه قدیمی مجاز نیست.',
              'The stored composition changed or was deleted. Your edits are retained; the old revision cannot be overwritten.',
            )}
          </p>
          {favorite && (
            <Button
              variant="secondary"
              disabled={busy || app.saving || draft.conflict}
              onClick={() => void replaceFavorite(favorite)}
            >
              {t('جایگزینی با نسخه ذخیره‌شده', 'Replace with stored version')}
            </Button>
          )}
        </div>
      )}
      <PageTitle
        title={t('بازی جدید', 'New game')}
        description={t(
          'بازیکنان و نقش‌ها را مشخص کن؛ بعد از ساخت، وارد پنل گرداننده می‌شوی.',
          'Choose the players and roles, then open your moderator dashboard.',
        )}
        actions={
          <>
            {(draft.conflict || draft.pending) && (
              <Badge tone={draft.conflict ? 'danger' : 'warn'}>
                {draft.conflict
                  ? t('پیش‌نویس نیاز به بررسی دارد', 'Review draft changes')
                  : t('در حال ذخیره…', 'Saving…')}
              </Badge>
            )}
            <Button icon="plus" onClick={() => void create()} disabled={creationBlocked}>
              {busy ? t('در حال ساخت…', 'Creating…') : t('ساخت بازی', 'Create game')}
            </Button>
          </>
        }
      />
      <fieldset disabled={busy} className="setup-grid setup-fieldset">
        <div className="stack">
          <section className="panel">
            <div className="section-heading">
              <Icon name="cards" size={21} />
              <h2>{t('مشخصات بازی', 'Game details')}</h2>
            </div>
            <Field label={t('نام بازی', 'Game name')}>
              <input
                value={d.name}
                required
                maxLength={160}
                placeholder={t('مثلا مافیای جمعه با دوستان', 'e.g. Friday night with friends')}
                onChange={(e) => set({ name: e.target.value })}
              />
            </Field>
            <Field label={t('سناریو', 'Scenario')}>
              <select value={d.scenarioKey} onChange={(e) => selectScenario(e.target.value)}>
                {available.map((s) => (
                  <option key={keyOf(s)} value={keyOf(s)}>
                    {s.name[prefs.language]} · {s.version}
                  </option>
                ))}
              </select>
            </Field>
            <p className="help-text">
              {scenario.execution === 'manual'
                ? t(
                    'نتیجه‌ها و تصمیم‌های بازی را گرداننده ثبت می‌کند.',
                    'The moderator records decisions and results.',
                  )
                : t(
                    'اجرای توانایی‌ها به قواعد و مراحل تعریف‌شده این سناریو بستگی دارد.',
                    'Ability resolution follows this scenario’s defined rules and phases.',
                  )}
            </p>
            {scenario.presets.length > 0 && (
              <div className="setup-presets">
                <strong>{t('شروع با ترکیب آماده', 'Start with a preset')}</strong>
                <div
                  className="setup-preset-options"
                  role="group"
                  aria-label={t('ترکیب‌های آماده سناریو', 'Scenario compositions')}
                >
                  {scenario.presets.map((preset) => (
                    <button
                      type="button"
                      className="setup-preset-button"
                      key={preset.id}
                      title={preset.name[prefs.language]}
                      aria-label={preset.name[prefs.language]}
                      aria-pressed={d.mode === 'standard' && d.presetId === preset.id}
                      onClick={() => applyStandard(preset.id)}
                    >
                      <Icon name="users" size={17} />
                      <strong>{n(preset.playerCount)}</strong>
                      <span>{t('نفر', 'players')}</span>
                      {scenario.presets.filter((entry) => entry.playerCount === preset.playerCount).length >
                        1 && <span className="setup-preset-name">{preset.name[prefs.language]}</span>}
                    </button>
                  ))}
                </div>
                <p className="setup-preset-note help-text">
                  {d.mode === 'standard'
                    ? t(
                        'تعداد بازیکنان و نقش‌ها با ترکیب آماده هماهنگ شده است.',
                        'Player and role counts now match this preset.',
                      )
                    : t(
                        'با یک انتخاب، تعداد بازیکنان و کارت‌ها تنظیم می‌شود.',
                        'Choose once to set both player and role counts.',
                      )}
                </p>
                {d.mode === 'standard' && (
                  <Button variant="ghost" icon="edit" onClick={() => set({ mode: 'custom', presetId: null })}>
                    {t('ویرایش این ترکیب', 'Customize this composition')}
                  </Button>
                )}
              </div>
            )}
            <details className="setup-options">
              <summary>{t('تنظیمات بیشتر', 'More options')}</summary>
              <div className="stack-tight">
                <Field label={t('حالت اجرا', 'Game mode')}>
                  <select
                    value={d.mode}
                    onChange={(e) => {
                      const mode = e.target.value as GameMode;
                      if (mode === 'standard') {
                        const preset =
                          scenario.presets.find((entry) => entry.playerCount === count) ||
                          scenario.presets[0];
                        if (preset) applyStandard(preset.id);
                      } else set({ mode, presetId: null });
                    }}
                  >
                    <option value="custom">{t('گردانندگی با ترکیب آزاد', 'Moderate a custom game')}</option>
                    <option value="distributor">{t('تقسیم نقش', 'Role distributor')}</option>
                    {scenario.presets.length > 0 && (
                      <option value="standard">{t('ترکیب آماده سناریو', 'Scenario preset')}</option>
                    )}
                  </select>
                </Field>
                <Field label={t('روش تقسیم نقش', 'Dealing method')}>
                  <select
                    value={d.method}
                    onChange={(e) => set({ method: e.target.value as 'random' | 'ordered' })}
                  >
                    <option value="random">{t('تصادفی', 'Random')}</option>
                    <option value="ordered">{t('به ترتیب صندلی‌ها', 'In seat order')}</option>
                  </select>
                </Field>
                <p className="help-text">{scenario.description[prefs.language]}</p>
                <p className="help-text">
                  {t(
                    'پیش از شروع، قوانین و ترکیب انتخابی را با بازیکنان هماهنگ کن.',
                    'Agree on the selected rules and composition with your players before starting.',
                  )}
                </p>
              </div>
            </details>
          </section>
          <section className="panel">
            <div className="section-heading">
              <Icon name="users" size={21} />
              <h2>{t('بازیکنان', 'Players')}</h2>
              <Badge>
                {n(count)} {t('نفر', 'players')}
              </Badge>
            </div>
            <div className="form-grid">
              <Field
                label={t('تعداد بازیکنان', 'Player count')}
                hint={t(
                  'تعداد کارت‌ها هم باید با این عدد برابر باشد.',
                  'The total number of role cards must match this count.',
                )}
              >
                <input
                  type="number"
                  min="1"
                  max="1000"
                  value={count}
                  disabled={d.mode === 'standard'}
                  onChange={(e) => changeCount(Number(e.target.value))}
                />
              </Field>
              <Field label={t('گروه ذخیره‌شده', 'Saved group')}>
                <select
                  value=""
                  disabled={d.mode === 'standard'}
                  onChange={(e) => {
                    const group = app.groups.find((g) => g.id === e.target.value);
                    if (group) set({ players: group.value.players.map((p) => ({ ...p })) });
                  }}
                >
                  <option value="">{t('انتخاب گروه', 'Select a group')}</option>
                  {app.groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.value.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="players-editor">
              {d.players.map((p, i) => (
                <div className="player-input" key={p.id}>
                  <span className="seat-number">{n(i + 1)}</span>
                  <input
                    aria-label={`${t('بازیکن صندلی', 'Player at seat')} ${i + 1}`}
                    value={p.name}
                    maxLength={100}
                    dir="auto"
                    placeholder={t(`نام بازیکن صندلی ${n(i + 1)}`, `Name at seat ${n(i + 1)}`)}
                    onChange={(e) =>
                      set({
                        players: d.players.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)),
                      })
                    }
                  />
                  <button
                    type="button"
                    className="icon-button"
                    disabled={i === 0}
                    aria-label={`${t('جابه‌جایی با صندلی قبلی', 'Move to previous seat')}: ${p.name}`}
                    onClick={() => {
                      const players = [...d.players];
                      [players[i - 1], players[i]] = [players[i], players[i - 1]];
                      set({ players });
                    }}
                  >
                    {t('بالا', 'Up')}
                  </button>
                </div>
              ))}
            </div>
            <small className="muted">
              {t('ترتیب این فهرست، ترتیب صندلی‌هاست.', 'This list follows the seating order.')}
            </small>
          </section>
        </div>
        <aside className="stack">
          <section className="panel sticky-panel">
            <div className="section-heading">
              <Icon name="mask" size={21} />
              <h2>{t('ترکیب نقش‌ها', 'Roles')}</h2>
            </div>
            {app.presets.some(
              (p) => p.value.scenarioId === scenario.id && p.value.scenarioVersion === scenario.version,
            ) && (
              <Field label={t('ترکیب محبوب', 'Favorite composition')}>
                <select
                  value={d.favoriteId || ''}
                  onChange={(e) => {
                    const p = app.presets.find((p) => p.id === e.target.value);
                    if (p) applyFavorite(p);
                  }}
                >
                  <option value="">{t('انتخاب ترکیب', 'Choose a composition')}</option>
                  {app.presets
                    .filter(
                      (p) =>
                        p.value.scenarioId === scenario.id && p.value.scenarioVersion === scenario.version,
                    )
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.value.name} · {n(p.value.playerCount)}
                      </option>
                    ))}
                </select>
              </Field>
            )}
            <RolePicker
              key={keyOf(scenario)}
              scenario={scenario}
              counts={d.counts}
              playerCount={count}
              locked={d.mode === 'standard'}
              onChange={(roleId, value) => set({ counts: { ...d.counts, [roleId]: value } })}
            />
            <div className="team-summary">
              {scenario.teams.map((team) => (
                <span key={team.id}>
                  <TeamSymbol symbol={team.symbol} /> {team.name[prefs.language]}{' '}
                  <strong>
                    {n(
                      scenario.roles
                        .filter((r) => r.teamId === team.id)
                        .reduce((sum, r) => sum + (d.counts[r.id] || 0), 0),
                    )}
                  </strong>
                </span>
              ))}
            </div>
            <p className="help-text">
              {t(
                'ترکیب را با قواعد سناریو و تجربه گروه هماهنگ کن.',
                'Choose a composition that fits the scenario and your group.',
              )}
            </p>
            {validation.issues.length > 0 && (
              <div className="validation-list" role="status">
                {validation.issues.map((issue, i) => (
                  <div key={i}>
                    <Badge tone={issue.severity === 'error' ? 'danger' : 'warn'}>
                      {issue.severity === 'error'
                        ? t('نیاز به اصلاح', 'Review required')
                        : t('هشدار', 'Warning')}
                    </Badge>
                    <span>
                      {engineMessage(issue.code, prefs.language)}{' '}
                      {issueContext(issue, scenario, undefined, prefs.language)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="stack-tight">
              <Button icon="cards" onClick={() => void create()} disabled={creationBlocked}>
                {busy ? t('در حال ساخت…', 'Creating…') : t('ساخت بازی و ورود', 'Create and open game')}
              </Button>
              <Button
                variant="ghost"
                icon="star"
                onClick={() => void savePreset()}
                disabled={creationBlocked}
              >
                {d.favoriteId
                  ? t('ذخیره به عنوان ترکیب جدید', 'Save as a new composition')
                  : t('ذخیره ترکیب محبوب', 'Save favorite composition')}
              </Button>
              {d.favoriteId && (
                <Button
                  variant="secondary"
                  icon="edit"
                  disabled={creationBlocked || favoriteStale}
                  onClick={() => void savePreset(true)}
                >
                  {t('ذخیره تغییرات همین ترکیب', 'Update this composition')}
                </Button>
              )}
            </div>
            <small className="muted">
              {t(
                'در صفحه بعد، کارت‌ها را نشان بده و بازی را شروع کن. پیش از نمایش، امکان جابه‌جایی نقش‌ها هست.',
                'Next, reveal the cards and start the game. You can swap roles before revealing them.',
              )}
            </small>
          </section>
          <button className="builder-link" onClick={() => navigate('/builder')}>
            <Icon name="spark" />
            <span>
              {t('نقش دیگری نیاز داری؟', 'Need another role?')}
              <strong>{t('ساخت سناریو', 'Create a scenario')}</strong>
            </span>
          </button>
        </aside>
      </fieldset>
    </div>
  );
}

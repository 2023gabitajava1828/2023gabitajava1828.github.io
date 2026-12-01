import { useMemo, useState } from 'react';
import { useApp, type Preset } from '../app/AppProvider';
import { useDraft } from '../app/useDraft';
import { countRoles, defaultCounts, makeAllocation } from '../app/setup';
import { newId } from '../app/utilities';
import { manualScenario } from '../data/manual-scenario';
import { validateSetup } from '../domain';
import type { GameMode, PlayerInput, ScenarioDefinition } from '../domain/types';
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
    ['random', 'ordered'].includes(d.method)
  );
}
const keyOf = (s: ScenarioDefinition) => `${s.id}@${s.version}`;

export function SetupPage({ navigate, copyId }: { navigate: (path: string) => void; copyId?: string }) {
  const app = useApp();
  const { t, n, prefs } = usePrefs();
  const source = app.games.find((g) => g.id === copyId);
  const draft = useDraft<SetupDraft>(
    `draft.setup.${copyId || 'new'}`,
    () => ({
      name: source ? `${t('کپی', 'Copy')} ${source.name}` : t('بازی جدید', 'New game'),
      scenarioKey: keyOf(source?.scenario || manualScenario),
      mode: source?.mode || 'custom',
      presetId: source?.presetId || null,
      players: source
        ? source.players.map(({ id, name }) => ({ id, name }))
        : Array.from({ length: 10 }, (_, i) => ({
            id: newId('player'),
            name: `${t('بازیکن', 'Player')} ${i + 1}`,
          })),
      counts: source ? countRoles(source.players) : { citizen: 7, mafia: 3, independent: 0 },
      method: 'random',
    }),
    validDraft,
  );
  const [busy, setBusy] = useState(false);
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
    busy || app.saving || draft.conflict || !d.name.trim() || !validation.valid || total !== count;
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
    });
  };
  const create = async () => {
    if (creationBlocked) return;
    setBusy(true);
    try {
      if (!(await draft.flush())) return;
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
      navigate(`/game/${(assigned || game).id}`);
    } finally {
      setBusy(false);
    }
  };
  const savePreset = async () => {
    const preset: Preset = {
      id: newId('preset'),
      name: d.name,
      scenarioId: scenario.id,
      scenarioVersion: scenario.version,
      roleCounts: d.counts,
      playerCount: count,
    };
    if (await app.saveDocument('presets', preset.id, preset, null))
      app.notify('ترکیب در علاقه‌مندی‌ها ذخیره شد.', 'Composition saved to favorites.');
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
                  value=""
                  onChange={(e) => {
                    const p = app.presets.find((p) => p.id === e.target.value);
                    if (p) {
                      const players = d.players.slice(0, p.value.playerCount);
                      while (players.length < p.value.playerCount)
                        players.push({
                          id: newId('player'),
                          name: `${t('بازیکن', 'Player')} ${players.length + 1}`,
                        });
                      set({ players, counts: p.value.roleCounts, mode: 'custom', presetId: null });
                    }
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
                disabled={app.saving || total !== count}
              >
                {t('ذخیره ترکیب محبوب', 'Save favorite composition')}
              </Button>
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

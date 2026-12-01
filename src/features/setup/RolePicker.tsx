import { useEffect, useMemo, useState } from 'react';
import type { ScenarioDefinition } from '../../domain/types';
import { Icon, TeamSymbol } from '../../ui/Icons';
import { RoleGlyph } from '../../ui/RoleGlyph';
import { usePrefs } from '../../ui/preferences';

interface RolePickerProps {
  scenario: ScenarioDefinition;
  counts: Readonly<Record<string, number>>;
  playerCount: number;
  locked: boolean;
  onChange: (roleId: string, count: number) => void;
}

const normalizeSearch = (value: string) =>
  value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u064b-\u065f\u0670\u200c]/g, '')
    .trim();

function excerpt(value: string): string {
  if (value.length <= 145) return value;
  const clipped = value.slice(0, 138);
  const wordEnd = clipped.lastIndexOf(' ');
  return `${clipped.slice(0, wordEnd > 80 ? wordEnd : clipped.length)}…`;
}

/** Only runtime roles from the selected scenario are selectable here. */
export function RolePicker({ scenario, counts, playerCount, locked, onChange }: RolePickerProps) {
  const { t, n, prefs } = usePrefs();
  const [query, setQuery] = useState('');
  const [teamId, setTeamId] = useState('all');
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [countEntries, setCountEntries] = useState<Record<string, { value: string; count: number }>>({});
  // A temporary edit may be empty or below the minimum while a user types.
  // Only complete, valid integers reach the deck; external changes reset edits.
  useEffect(() => {
    setCountEntries((current) => {
      const entries = Object.entries(current);
      if (!entries.length) return current;
      const retained = locked ? [] : entries.filter(([id, entry]) => entry.count === (counts[id] || 0));
      return retained.length === entries.length ? current : Object.fromEntries(retained);
    });
  }, [counts, locked]);
  const finishCountEntry = (id: string) => {
    setCountEntries((current) => {
      if (!Object.hasOwn(current, id)) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
  };
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const remaining = playerCount - total;
  const teams = useMemo(() => new Map(scenario.teams.map((team) => [team.id, team])), [scenario]);
  const searchableRoles = useMemo(
    () =>
      scenario.roles.map((role) => ({
        role,
        search: normalizeSearch(
          [role.name.fa, role.name.en, role.description.fa, role.description.en].join(' '),
        ),
      })),
    [scenario],
  );
  const search = normalizeSearch(query);
  const visibleRoles = searchableRoles.filter(
    ({ role, search: text }) =>
      (teamId === 'all' || role.teamId === teamId) &&
      (!selectedOnly || (counts[role.id] || 0) > 0) &&
      (!search || text.includes(search)),
  );

  return (
    <div className="role-picker">
      <div
        className="role-picker-status"
        data-state={remaining === 0 ? 'complete' : remaining < 0 ? 'over' : 'under'}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        <div className="deck-total">
          <span>{t('کارت‌های انتخاب‌شده', 'Selected cards')}</span>
          <strong>
            {n(total)} / {n(playerCount)}
          </strong>
        </div>
        <progress
          className="role-picker-progress"
          value={Math.min(total, playerCount)}
          max={Math.max(1, playerCount)}
          aria-label={t('تعداد کارت‌ها نسبت به بازیکنان', 'Role cards for players')}
        />
        <p>
          <Icon name={remaining === 0 ? 'check' : 'cards'} size={16} />
          {remaining === 0
            ? t('برای هر بازیکن یک کارت آماده است.', 'One card is ready for every player.')
            : remaining > 0
              ? t(
                  `${n(remaining)} کارت دیگر اضافه کن.`,
                  `Add ${n(remaining)} more ${remaining === 1 ? 'card' : 'cards'}.`,
                )
              : t(
                  `${n(-remaining)} کارت اضافه را کم کن.`,
                  `Remove ${n(-remaining)} extra ${remaining === -1 ? 'card' : 'cards'}.`,
                )}
        </p>
      </div>

      {scenario.roles.length > 4 && (
        <div className="role-picker-toolbar">
          <label className="field role-picker-search">
            <span>{t('جست‌وجوی نقش', 'Find a role')}</span>
            <input
              type="search"
              value={query}
              placeholder={t('نام نقش یا توانایی آن…', 'Search by role or ability…')}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="role-team-filters" role="group" aria-label={t('فیلتر نقش‌ها', 'Filter roles')}>
            <button
              type="button"
              className="role-team-filter"
              aria-pressed={teamId === 'all'}
              onClick={() => setTeamId('all')}
            >
              {t('همه تیم‌ها', 'All teams')}
            </button>
            {scenario.teams.map((team) => (
              <button
                key={team.id}
                type="button"
                className="role-team-filter"
                aria-pressed={teamId === team.id}
                onClick={() => setTeamId(team.id)}
              >
                <TeamSymbol symbol={team.symbol} />
                {team.name[prefs.language]}
              </button>
            ))}
            <button
              type="button"
              className="role-team-filter"
              aria-pressed={selectedOnly}
              onClick={() => setSelectedOnly(!selectedOnly)}
            >
              <Icon name="check" size={16} />
              {t('انتخاب‌شده‌ها', 'Selected only')}
            </button>
          </div>
        </div>
      )}

      <div className="role-choice-grid">
        {visibleRoles.map(({ role }) => {
          const count = counts[role.id] || 0;
          const team = teams.get(role.teamId);
          const name = role.name[prefs.language];
          const description = role.description[prefs.language];
          const preview = excerpt(description);
          // The engine enforces copy limits in custom and standard modes alike.
          const minimum = role.minCopies;
          const maximum = Math.min(1000, role.maxCopies ?? 1000);
          const decrement = Math.max(minimum, Math.min(maximum, count - 1));
          const increment = Math.min(maximum, Math.max(minimum, count + 1));
          const entry = countEntries[role.id];
          const entryValue = entry?.count === count && !locked ? entry.value : String(count);
          const isAllowed = (next: number) =>
            Number.isSafeInteger(next) && next >= minimum && next <= maximum;
          const change = (next: number) => {
            if (locked || !isAllowed(next)) return;
            onChange(role.id, next);
          };
          return (
            <div
              key={role.id}
              className={`role-choice ${count > 0 ? 'is-selected' : ''}`}
              data-team={team?.symbol || role.teamId}
            >
              <div className="role-choice-heading">
                <span className="role-token">
                  <RoleGlyph
                    name={`${role.name.fa} ${role.name.en}`}
                    iconId={role.iconId}
                    team={role.teamId}
                    versionKey={`${scenario.id}@${scenario.version}:${role.id}`}
                    size={52}
                  />
                </span>
                <div className="role-choice-copy">
                  <strong>{name}</strong>
                  <span className="role-choice-team">
                    {team && <TeamSymbol symbol={team.symbol} size={13} />}
                    {team?.name[prefs.language]}
                  </span>
                </div>
                <div className="role-stepper" role="group" aria-label={`${t('تعداد', 'Count')}: ${name}`}>
                  <button
                    type="button"
                    className="role-stepper-button"
                    disabled={locked || minimum > maximum || count <= minimum}
                    aria-label={`${
                      count > maximum
                        ? t('اصلاح تعداد کارت', 'Set allowed card count')
                        : t('کم کردن یک کارت', 'Remove one card')
                    }: ${name}`}
                    onClick={() => change(decrement)}
                  >
                    <span aria-hidden="true">−</span>
                  </button>
                  <input
                    type="number"
                    inputMode="numeric"
                    aria-label={`${t('تعداد نقش', 'Role count')}: ${name}`}
                    min={minimum}
                    max={maximum}
                    step={1}
                    value={entryValue}
                    disabled={locked}
                    aria-invalid={entryValue !== '' && !isAllowed(Number(entryValue))}
                    onChange={(event) => {
                      if (locked) return;
                      const value = event.target.value;
                      const next = Number(value);
                      const valid = value.trim() !== '' && isAllowed(next);
                      setCountEntries((current) => ({
                        ...current,
                        [role.id]: { value, count: valid ? next : count },
                      }));
                      if (valid) change(next);
                    }}
                    onBlur={() => finishCountEntry(role.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === 'Escape') {
                        event.preventDefault();
                        finishCountEntry(role.id);
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="role-stepper-button"
                    disabled={locked || minimum > maximum || count >= maximum}
                    aria-label={`${
                      count + 1 < minimum
                        ? t('اصلاح تعداد کارت', 'Set allowed card count')
                        : t('افزودن یک کارت', 'Add one card')
                    }: ${name}`}
                    onClick={() => change(increment)}
                  >
                    <Icon name="plus" size={17} />
                  </button>
                </div>
              </div>
              {description && <p className="role-choice-description">{preview}</p>}
              {preview !== description && (
                <details className="role-choice-details">
                  <summary>{t('توضیح کامل نقش', 'Full role details')}</summary>
                  <p>{description}</p>
                </details>
              )}
              {(role.minCopies > 0 || role.maxCopies !== null) && (
                <small className="role-choice-limit">
                  {role.minCopies === role.maxCopies
                    ? t(
                        `تعداد مجاز: ${n(role.minCopies)} کارت`,
                        `Required: ${n(role.minCopies)} ${role.minCopies === 1 ? 'card' : 'cards'}`,
                      )
                    : role.maxCopies === null
                      ? t(`حداقل ${n(role.minCopies)} کارت`, `At least ${n(role.minCopies)} cards`)
                      : t(
                          `تعداد مجاز: ${n(role.minCopies)} تا ${n(role.maxCopies)} کارت`,
                          `Allowed: ${n(role.minCopies)}–${n(role.maxCopies)} cards`,
                        )}
                </small>
              )}
            </div>
          );
        })}
      </div>
      {visibleRoles.length === 0 && (
        <div className="role-picker-empty" role="status">
          <Icon name="search" size={26} />
          <p>{t('نقشی با این فیلترها پیدا نشد.', 'No roles match these filters.')}</p>
          <button
            type="button"
            className="button button-ghost"
            onClick={() => {
              setQuery('');
              setTeamId('all');
              setSelectedOnly(false);
            }}
          >
            {t('نمایش همه نقش‌ها', 'Show all roles')}
          </button>
        </div>
      )}
    </div>
  );
}

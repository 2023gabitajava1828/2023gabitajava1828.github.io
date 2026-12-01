import type {
  AbilityDefinition,
  EffectDefinition,
  LocalizedText,
  PhaseDefinition,
  Predicate,
  ScenarioDefinition,
  TeamDefinition,
} from '../../domain/types';
import { Button, Field } from '../../ui/components';
import { usePrefs } from '../../ui/preferences';

export function LocalizedFields({
  label,
  value,
  onChange,
  long = false,
  placeholder,
}: {
  label: [string, string];
  value: LocalizedText;
  onChange: (v: LocalizedText) => void;
  long?: boolean;
  placeholder?: LocalizedText;
}) {
  const { t } = usePrefs();
  return (
    <div className="builder-grid">
      {(['fa', 'en'] as const).map((lang) => (
        <Field
          key={lang}
          label={`${t(...label)} · ${lang === 'fa' ? t('فارسی', 'Persian') : t('انگلیسی', 'English')}`}
        >
          {long ? (
            <textarea
              dir={lang === 'fa' ? 'rtl' : 'ltr'}
              value={value[lang]}
              placeholder={placeholder?.[lang]}
              maxLength={20000}
              onChange={(e) => onChange({ ...value, [lang]: e.target.value })}
            />
          ) : (
            <input
              dir={lang === 'fa' ? 'rtl' : 'ltr'}
              value={value[lang]}
              placeholder={placeholder?.[lang]}
              maxLength={300}
              onChange={(e) => onChange({ ...value, [lang]: e.target.value })}
            />
          )}
        </Field>
      ))}
    </div>
  );
}
export function PublicLabelEditor({
  value,
  onChange,
}: {
  value: PhaseDefinition;
  onChange: (v: PhaseDefinition) => void;
}) {
  const { t } = usePrefs();
  const mode = value.publicLabel === undefined ? 'kind' : value.publicLabel === null ? 'hidden' : 'custom';
  return (
    <div className="builder-item">
      <Field
        label={t('عنوان مرحله در نمایش عمومی', 'Phase title in public display')}
        hint={t(
          'نام بالایی مخصوص گرداننده است؛ این انتخاب فقط عنوان عمومی را تعیین می‌کند.',
          'The name above is for the moderator; this choice controls only the public title.',
        )}
      >
        <select
          value={mode}
          onChange={(e) => {
            if (e.target.value === 'kind') {
              const { publicLabel: _label, ...rest } = value;
              onChange(rest);
            } else
              onChange({
                ...value,
                publicLabel: e.target.value === 'hidden' ? null : { fa: 'مرحله بازی', en: 'Game phase' },
              });
          }}
        >
          <option value="kind">{t('عنوان عمومی از نوع مرحله', 'Generic label from phase type')}</option>
          <option value="hidden">{t('بدون عنوان عمومی', 'No public title')}</option>
          <option value="custom">{t('عنوان عمومی جداگانه', 'Separate public title')}</option>
        </select>
      </Field>
      {mode === 'custom' && value.publicLabel && (
        <LocalizedFields
          label={['عنوان قابل مشاهده برای جمع', 'Title visible to the group']}
          value={value.publicLabel}
          onChange={(publicLabel) => onChange({ ...value, publicLabel })}
        />
      )}
    </div>
  );
}
export function Choices({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { id: string; label: string }[];
  value: readonly string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="builder-choices">
        {options.map((o) => (
          <label key={o.id}>
            <input
              type="checkbox"
              checked={value.includes(o.id)}
              onChange={(e) =>
                onChange(e.target.checked ? [...value, o.id] : value.filter((v) => v !== o.id))
              }
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export function OrderEditor({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { id: string; label: string }[];
  value: readonly string[];
  onChange: (v: string[]) => void;
}) {
  const { t, n } = usePrefs();
  const move = (index: number, delta: number) => {
    const next = [...value];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    onChange(next);
  };
  return (
    <fieldset>
      <legend>{label}</legend>
      <ol className="builder-order">
        {value.map((id, i) => (
          <li key={`${id}-${i}`}>
            <span>
              {n(i + 1)}. {options.find((o) => o.id === id)?.label ?? id}
            </span>
            <Button
              type="button"
              variant="ghost"
              disabled={i === 0}
              onClick={() => move(i, -1)}
              aria-label={`${t('بالا بردن', 'Move up')} ${options.find((o) => o.id === id)?.label ?? id}`}
            >
              {t('بالا', 'Up')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={i === value.length - 1}
              onClick={() => move(i, 1)}
              aria-label={`${t('پایین بردن', 'Move down')} ${options.find((o) => o.id === id)?.label ?? id}`}
            >
              {t('پایین', 'Down')}
            </Button>
            <Button type="button" variant="ghost" onClick={() => onChange(value.filter((_, k) => k !== i))}>
              {t('برداشتن', 'Remove')}
            </Button>
          </li>
        ))}
      </ol>
      <Field label={t('افزودن به ترتیب', 'Append to order')}>
        <select
          value=""
          onChange={(e) => {
            if (e.target.value) onChange([...value, e.target.value]);
          }}
        >
          <option value="">{t('انتخاب کنید', 'Choose')}</option>
          {options
            .filter((o) => !value.includes(o.id))
            .map((o) => (
              <option value={o.id} key={o.id}>
                {o.label}
              </option>
            ))}
        </select>
      </Field>
    </fieldset>
  );
}

const compareOptions = [
  ['eq', 'برابر', 'equals'],
  ['lt', 'کمتر', 'less than'],
  ['lte', 'کمتر یا برابر', 'at most'],
  ['gt', 'بیشتر', 'greater than'],
  ['gte', 'بیشتر یا برابر', 'at least'],
] as const;
export function PredicateEditor({
  value,
  onChange,
  teams,
  depth = 0,
}: {
  value: Predicate;
  onChange: (v: Predicate) => void;
  teams: readonly TeamDefinition[];
  depth?: number;
}) {
  const { t, prefs } = usePrefs();
  const label = (x: LocalizedText) => x[prefs.language] || x.fa || x.en;
  const changeKind = (op: string) => {
    switch (op) {
      case 'literal':
        onChange({ op: 'literal', value: false });
        break;
      case 'phase-resolved':
        onChange({ op: 'phase-resolved', value: true });
        break;
      case 'count-players':
        onChange({ op, teamId: teams[0]?.id ?? null, status: 'alive', compare: 'eq', value: 0 });
        break;
      case 'compare-team-counts':
        if (teams.length)
          onChange({
            op,
            leftTeamId: teams[0].id,
            rightTeamId: teams[1]?.id ?? teams[0].id,
            status: 'alive',
            compare: 'gte',
          });
        break;
      case 'all':
      case 'any':
        onChange({ op, args: [{ op: 'literal', value: false }] });
        break;
      case 'not':
        onChange({ op, arg: { op: 'literal', value: false } });
        break;
    }
  };
  return (
    <div className="builder-predicate">
      <Field label={t('نوع شرط', 'Condition type')}>
        <select value={value.op} onChange={(e) => changeKind(e.target.value)}>
          <option value="literal">{t('مقدار ثابت', 'Constant')}</option>
          <option value="phase-resolved">{t('وضعیت حل فاز جاری', 'Current phase resolution')}</option>
          <option value="count-players">{t('تعداد بازیکنان', 'Player count')}</option>
          <option value="compare-team-counts">{t('مقایسه دو تیم', 'Compare teams')}</option>
          {depth < 6 && (
            <>
              <option value="all">{t('همه شرط‌ها', 'All conditions')}</option>
              <option value="any">{t('یکی از شرط‌ها', 'Any condition')}</option>
              <option value="not">{t('نقیض شرط', 'Negate condition')}</option>
            </>
          )}
          {(value.op === 'player-status' || value.op === 'player-team') && (
            <option value={value.op}>{t('شرط بازیکن واردشده', 'Imported player condition')}</option>
          )}
        </select>
      </Field>
      {(value.op === 'literal' || value.op === 'phase-resolved') && (
        <Field label={t('مقدار', 'Value')}>
          <select
            value={String(value.value)}
            onChange={(e) => onChange({ ...value, value: e.target.value === 'true' })}
          >
            <option value="false">{t('نادرست', 'False')}</option>
            <option value="true">{t('درست', 'True')}</option>
          </select>
        </Field>
      )}
      {value.op === 'phase-resolved' && (
        <p>
          {t(
            'درست: فاز موجود و حل‌شده؛ نادرست: فاز موجود و حل‌نشده. نبود فاز برای هر دو مقدار نادرست است.',
            'True means an existing resolved phase; false means an existing unresolved phase. With no current phase, either condition is false.',
          )}
        </p>
      )}
      {value.op === 'count-players' && (
        <div className="builder-grid">
          <Field label={t('تیم شمارش‌شده', 'Counted team')}>
            <select
              value={value.teamId ?? ''}
              onChange={(e) => onChange({ ...value, teamId: e.target.value || null })}
            >
              <option value="">{t('همه تیم‌ها', 'All teams')}</option>
              {teams.map((team) => (
                <option value={team.id} key={team.id}>
                  {label(team.name)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('وضعیت', 'Status')}>
            <select
              value={value.status ?? ''}
              onChange={(e) =>
                onChange({ ...value, status: (e.target.value || null) as typeof value.status })
              }
            >
              <option value="">{t('هر وضعیت', 'Any status')}</option>
              <option value="alive">{t('زنده', 'Alive')}</option>
              <option value="eliminated">{t('حذف‌شده', 'Eliminated')}</option>
              <option value="inactive">{t('غیرفعال', 'Inactive')}</option>
            </select>
          </Field>
          <Field label={t('مقایسه', 'Comparison')}>
            <select
              value={value.compare}
              onChange={(e) => onChange({ ...value, compare: e.target.value as typeof value.compare })}
            >
              {compareOptions.map(([id, fa, en]) => (
                <option key={id} value={id}>
                  {t(fa, en)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('تعداد', 'Count')}>
            <input
              type="number"
              min={0}
              max={10000}
              value={value.value}
              onChange={(e) => onChange({ ...value, value: Number(e.target.value) })}
            />
          </Field>
        </div>
      )}
      {value.op === 'compare-team-counts' && (
        <div className="builder-grid">
          {(['leftTeamId', 'rightTeamId'] as const).map((key, i) => (
            <Field key={key} label={i === 0 ? t('تیم اول', 'First team') : t('تیم دوم', 'Second team')}>
              <select value={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.value })}>
                {teams.map((team) => (
                  <option value={team.id} key={team.id}>
                    {label(team.name)}
                  </option>
                ))}
              </select>
            </Field>
          ))}
          <Field label={t('مقایسه', 'Comparison')}>
            <select
              value={value.compare}
              onChange={(e) => onChange({ ...value, compare: e.target.value as typeof value.compare })}
            >
              {compareOptions.map(([id, fa, en]) => (
                <option key={id} value={id}>
                  {t(fa, en)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('وضعیت شمارش', 'Count status')}>
            <select
              value={value.status}
              onChange={(e) => onChange({ ...value, status: e.target.value as typeof value.status })}
            >
              <option value="alive">{t('زنده', 'Alive')}</option>
              <option value="eliminated">{t('حذف‌شده', 'Eliminated')}</option>
              <option value="inactive">{t('غیرفعال', 'Inactive')}</option>
            </select>
          </Field>
        </div>
      )}
      {(value.op === 'all' || value.op === 'any') && (
        <div>
          {value.args.map((arg, i) => (
            <div key={i} className="builder-item">
              <PredicateEditor
                teams={teams}
                value={arg}
                depth={depth + 1}
                onChange={(next) =>
                  onChange({ ...value, args: value.args.map((a, k) => (k === i ? next : a)) })
                }
              />
              <Button
                type="button"
                variant="ghost"
                disabled={value.args.length <= 1}
                onClick={() => onChange({ ...value, args: value.args.filter((_, k) => k !== i) })}
              >
                {t('حذف شرط', 'Remove condition')}
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="secondary"
            disabled={depth >= 6 || value.args.length >= 20}
            onClick={() => onChange({ ...value, args: [...value.args, { op: 'literal', value: false }] })}
          >
            {t('افزودن شرط', 'Add condition')}
          </Button>
        </div>
      )}
      {value.op === 'not' && (
        <PredicateEditor
          teams={teams}
          value={value.arg}
          depth={depth + 1}
          onChange={(arg) => onChange({ ...value, arg })}
        />
      )}
      {(value.op === 'player-status' || value.op === 'player-team') && (
        <p>
          {t(
            'این شرط به شناسه بازیکن وابسته است؛ برای تغییر آن نوع شرط دیگری انتخاب کنید.',
            'This imported condition refers to a player ID. Choose another condition type to replace it.',
          )}{' '}
          <bdi>{value.playerId}</bdi>
        </p>
      )}
    </div>
  );
}

export function AbilityEditor({
  value,
  onChange,
  scenario,
}: {
  value: AbilityDefinition;
  onChange: (v: AbilityDefinition) => void;
  scenario: ScenarioDefinition;
}) {
  const { t, prefs, n } = usePrefs();
  const label = (x: LocalizedText) => x[prefs.language] || x.fa || x.en;
  const patch = (p: Partial<AbilityDefinition>) => onChange({ ...value, ...p });
  const effectDefault = (kind: string): EffectDefinition =>
    kind === 'manual'
      ? {
          kind: 'manual',
          instruction: { fa: 'نتیجه را با دلیل ثبت کنید.', en: 'Record the outcome with a reason.' },
        }
      : kind === 'change-team'
        ? { kind: 'change-team', target: 'selected', teamId: scenario.teams[0]?.id ?? 'team' }
        : kind === 'observe'
          ? { kind: 'observe', target: 'selected', observation: 'team' }
          : kind === 'protect'
            ? {
                kind: 'protect',
                target: 'selected',
                against: ['eliminate'],
                limit: 'one-effect',
                duration: 'phase',
                stacking: 'queue',
              }
            : kind === 'block'
              ? { kind: 'block', target: 'selected', abilityIds: null, duration: 'phase' }
              : { kind: kind as 'eliminate' | 'revive', target: 'selected' };
  const effectChange = (i: number, e: EffectDefinition) =>
    patch({ effects: value.effects.map((old, k) => (k === i ? e : old)) });
  return (
    <div>
      <LocalizedFields
        label={['نام توانایی', 'Ability name']}
        value={value.name}
        onChange={(name) => patch({ name })}
      />
      <LocalizedFields
        label={['شرح و استثناها', 'Description and exceptions']}
        long
        value={value.description}
        onChange={(description) => patch({ description })}
      />
      <Choices
        label={t('مراحل مجاز', 'Allowed phases')}
        options={scenario.phases.map((p) => ({ id: p.id, label: label(p.name) }))}
        value={value.phaseIds}
        onChange={(phaseIds) => patch({ phaseIds })}
      />
      <div className="builder-grid">
        <Field label={t('حداقل هدف', 'Minimum targets')}>
          <input
            type="number"
            min={0}
            max={10000}
            value={value.targets.min}
            onChange={(e) => patch({ targets: { ...value.targets, min: Number(e.target.value) } })}
          />
        </Field>
        <Field label={t('حداکثر هدف', 'Maximum targets')}>
          <input
            type="number"
            min={0}
            max={10000}
            value={value.targets.max}
            onChange={(e) => patch({ targets: { ...value.targets, max: Number(e.target.value) } })}
          />
        </Field>
        <Field label={t('انتخاب خود', 'Self targeting')}>
          <select
            value={value.targets.self}
            onChange={(e) =>
              patch({ targets: { ...value.targets, self: e.target.value as typeof value.targets.self } })
            }
          >
            <option value="forbidden">{t('ممنوع', 'Forbidden')}</option>
            <option value="allowed">{t('مجاز', 'Allowed')}</option>
            <option value="only">{t('فقط خود', 'Self only')}</option>
          </select>
        </Field>
        <Field label={t('تکرار هدف', 'Repeat target')}>
          <select
            value={value.targets.repeat}
            onChange={(e) =>
              patch({ targets: { ...value.targets, repeat: e.target.value as typeof value.targets.repeat } })
            }
          >
            <option value="allowed">{t('مجاز', 'Allowed')}</option>
            <option value="not-consecutive">{t('غیرمتوالی', 'Not consecutive')}</option>
            <option value="never">{t('هرگز', 'Never')}</option>
          </select>
        </Field>
        <Field label={t('زمان بررسی هدف', 'Target check')}>
          <select
            value={value.targets.recheck}
            onChange={(e) =>
              patch({
                targets: { ...value.targets, recheck: e.target.value as typeof value.targets.recheck },
              })
            }
          >
            <option value="submission">{t('هنگام ثبت', 'On submission')}</option>
            <option value="resolution">{t('هنگام حل', 'On resolution')}</option>
            <option value="both">{t('هر دو', 'Both')}</option>
          </select>
        </Field>
        <Field label={t('سقف استفاده؛ خالی یعنی نامحدود', 'Use limit; empty means unlimited')}>
          <input
            type="number"
            min={0}
            max={10000}
            value={value.maxUses ?? ''}
            onChange={(e) => patch({ maxUses: e.target.value === '' ? null : Number(e.target.value) })}
          />
        </Field>
        <Field label={t('زمان مصرف', 'Consumption point')}>
          <select
            value={value.consumeOn}
            onChange={(e) => patch({ consumeOn: e.target.value as typeof value.consumeOn })}
          >
            <option value="manual">{t('داوری دستی', 'Manual ruling')}</option>
            <option value="submission">{t('ثبت', 'Submission')}</option>
            <option value="attempt">{t('تلاش', 'Attempt')}</option>
            <option value="success">{t('موفقیت', 'Success')}</option>
          </select>
        </Field>
      </div>
      <label className="builder-check">
        <input
          type="checkbox"
          checked={value.targets.unique}
          onChange={(e) => patch({ targets: { ...value.targets, unique: e.target.checked } })}
        />
        {t('هدف‌ها در هر اقدام یکتا باشند', 'Targets must be unique within an action')}
      </label>
      <Choices
        label={t('وضعیت مجاز هدف', 'Allowed target status')}
        options={[
          { id: 'alive', label: t('زنده', 'Alive') },
          { id: 'eliminated', label: t('حذف‌شده', 'Eliminated') },
          { id: 'inactive', label: t('غیرفعال', 'Inactive') },
        ]}
        value={value.targets.statuses}
        onChange={(statuses) =>
          patch({ targets: { ...value.targets, statuses: statuses as typeof value.targets.statuses } })
        }
      />
      <label className="builder-check">
        <input
          type="checkbox"
          checked={value.targets.teams === null}
          onChange={(e) => patch({ targets: { ...value.targets, teams: e.target.checked ? null : [] } })}
        />
        {t('هدف از هر تیم مجاز است', 'Allow targets from any team')}
      </label>
      {value.targets.teams !== null && (
        <Choices
          label={t('تیم‌های هدف', 'Target teams')}
          options={scenario.teams.map((team) => ({ id: team.id, label: label(team.name) }))}
          value={value.targets.teams}
          onChange={(teams) => patch({ targets: { ...value.targets, teams } })}
        />
      )}
      <Choices
        label={t('منابع این توانایی', 'Sources for this ability')}
        options={scenario.provenance.sources.map((source) => ({
          id: source.id,
          label: source.title || source.id,
        }))}
        value={value.ruleRefs}
        onChange={(ruleRefs) => patch({ ruleRefs })}
      />
      <h4>{t('اثرها و ترتیب اجرای آن‌ها', 'Effects and their execution order')}</h4>
      <p>
        {t(
          'اثرها طبق ترتیب اجرای همین نسخه حل می‌شوند. حفاظت و بلاک از جای خود در ترتیب تا پایان همین مرحله اعمال می‌شوند. اجرای هم‌زمان و قواعد مجهول به داوری نیاز دارند.',
          'Effects follow this version’s execution order. Protection and blocking apply from their position in that order until this phase ends. Simultaneous resolution and unresolved rules need a ruling.',
        )}
      </p>
      {value.effects.map((effect, i) => (
        <div key={i} className="builder-item">
          <Field label={`${t('اثر', 'Effect')} ${n(i + 1)}`}>
            <select value={effect.kind} onChange={(e) => effectChange(i, effectDefault(e.target.value))}>
              <option value="manual">{t('دستور دستی', 'Manual instruction')}</option>
              <option value="eliminate">{t('حذف', 'Eliminate')}</option>
              <option value="revive">{t('احیا', 'Revive')}</option>
              <option value="change-team">{t('تغییر تیم', 'Change team')}</option>
              <option value="observe">{t('مشاهده خصوصی', 'Private observation')}</option>
              <option value="protect">{t('حفاظت', 'Protection')}</option>
              <option value="block">{t('بلاک توانایی', 'Ability block')}</option>
            </select>
          </Field>
          {effect.kind === 'manual' ? (
            <LocalizedFields
              label={['دستور گرداننده', 'Moderator instruction']}
              long
              value={effect.instruction}
              onChange={(instruction) => effectChange(i, { ...effect, instruction })}
            />
          ) : (
            <div className="builder-grid">
              {effect.kind !== 'observe' && (
                <Field label={t('گیرنده اثر', 'Effect recipient')}>
                  <select
                    value={effect.target}
                    onChange={(e) =>
                      effectChange(i, { ...effect, target: e.target.value as 'selected' | 'actor' })
                    }
                  >
                    <option value="selected">{t('هدف انتخابی', 'Selected target')}</option>
                    <option value="actor">{t('اجراکننده', 'Actor')}</option>
                  </select>
                </Field>
              )}
              {effect.kind === 'change-team' && (
                <Field label={t('تیم جدید', 'New team')}>
                  <select
                    value={effect.teamId}
                    onChange={(e) => effectChange(i, { ...effect, teamId: e.target.value })}
                  >
                    {scenario.teams.map((team) => (
                      <option key={team.id} value={team.id}>
                        {label(team.name)}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {effect.kind === 'observe' && (
                <Field label={t('دانسته', 'Observation')}>
                  <select
                    value={effect.observation}
                    onChange={(e) =>
                      effectChange(i, { ...effect, observation: e.target.value as typeof effect.observation })
                    }
                  >
                    <option value="team">{t('تیم', 'Team')}</option>
                    <option value="role">{t('نقش', 'Role')}</option>
                    <option value="status">{t('وضعیت', 'Status')}</option>
                  </select>
                </Field>
              )}
              {effect.kind === 'protect' && (
                <>
                  <Choices
                    label={t('جلوگیری از این اثرها', 'Prevent these effects')}
                    options={[
                      { id: 'eliminate', label: t('حذف', 'Elimination') },
                      { id: 'revive', label: t('احیا', 'Revival') },
                      { id: 'change-team', label: t('تغییر تیم', 'Team change') },
                      { id: 'observe', label: t('مشاهده', 'Observation') },
                    ]}
                    value={effect.against}
                    onChange={(against) =>
                      effectChange(i, { ...effect, against: against as typeof effect.against })
                    }
                  />
                  <Field label={t('ظرفیت حفاظت در این مرحله', 'Protection capacity in this phase')}>
                    <select
                      value={effect.limit}
                      onChange={(e) =>
                        effectChange(i, { ...effect, limit: e.target.value as typeof effect.limit })
                      }
                    >
                      <option value="one-effect">
                        {t('یک اثر روی یک بازیکن', 'One effect on one player')}
                      </option>
                      <option value="all-effects">
                        {t('همه اثرهای انتخاب‌شده', 'All selected effects')}
                      </option>
                    </select>
                  </Field>
                  <p className="help-text">
                    {t(
                      'حفاظت‌های هم‌پوشان به ترتیب ایجاد مصرف می‌شوند. حفاظت بعد از مرگ سازنده تا پایان مرحله باقی می‌ماند.',
                      'Overlapping protections are used in creation order. They remain until the phase ends even if their creator dies.',
                    )}
                  </p>
                </>
              )}
              {effect.kind === 'block' && (
                <>
                  <Field label={t('دامنه بلاک', 'Block scope')}>
                    <select
                      value={effect.abilityIds === null ? 'all' : 'selected'}
                      onChange={(e) =>
                        effectChange(i, {
                          ...effect,
                          abilityIds: e.target.value === 'all' ? null : [value.id],
                        })
                      }
                    >
                      <option value="all">{t('تمام توانایی‌های هدف', 'All target abilities')}</option>
                      <option value="selected">{t('توانایی‌های مشخص', 'Selected abilities')}</option>
                    </select>
                  </Field>
                  {effect.abilityIds !== null && (
                    <Choices
                      label={t('توانایی‌های مسدودشده', 'Blocked abilities')}
                      options={scenario.roles.flatMap((role) =>
                        role.abilities.map((ability) => ({
                          id: ability.id,
                          label: `${label(role.name)}: ${label(ability.name)}`,
                        })),
                      )}
                      value={effect.abilityIds}
                      onChange={(abilityIds) => effectChange(i, { ...effect, abilityIds })}
                    />
                  )}
                  <p className="help-text">
                    {t(
                      'بلاک فقط تصمیم‌های بعدی در همین ترتیب را متوقف می‌کند. مصرف هنگام ثبت پس داده نمی‌شود؛ مصرف هنگام تلاش یا موفقیت برای تصمیم مسدودشده انجام نمی‌شود.',
                      'A block stops later intents in this order. Submission usage stays spent; a blocked intent spends no attempt or success usage.',
                    )}
                  </p>
                </>
              )}
            </div>
          )}
          <Button
            type="button"
            variant="ghost"
            disabled={value.effects.length <= 1}
            onClick={() => patch({ effects: value.effects.filter((_, k) => k !== i) })}
          >
            {t('حذف اثر', 'Remove effect')}
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="secondary"
        onClick={() => patch({ effects: [...value.effects, effectDefault('manual')] })}
      >
        {t('افزودن اثر', 'Add effect')}
      </Button>
    </div>
  );
}

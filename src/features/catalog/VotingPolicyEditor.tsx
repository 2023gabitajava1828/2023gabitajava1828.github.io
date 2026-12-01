import type {
  PhaseDefinition,
  ScenarioDefinition,
  VotingEligibility,
  VotingPolicyV1,
  VotingStageV1,
} from '../../domain/types';
import { newId } from '../../app/utilities';
import { Button, Field } from '../../ui/components';
import { usePrefs } from '../../ui/preferences';
import { Choices, LocalizedFields } from './BuilderControls';

export function createVotingStage(id: string): VotingStageV1 {
  const eligibility = (): VotingEligibility => ({
    statuses: ['alive'],
    teamIds: null,
    roleIds: null,
    requireRight: true,
  });
  return {
    id,
    publicLabel: null,
    voters: eligibility(),
    candidates: eligibility(),
    eligibilityMoment: 'opening',
    selfVote: false,
    abstention: true,
    completeness: 'all-eligible',
    minimumBallots: 1,
    denominator: 'eligible-voters',
    threshold: { minimumVotes: 1, numerator: 1, denominator: 2, comparison: 'gte' },
    selection: 'highest-qualified',
    tie: 'revote',
    maxRounds: 2,
    exhaustedTie: 'no-selection',
    candidateSource: 'explicit',
    resultEffect: 'none',
    visibility: 'moderator',
  };
}

export function votingPhaseHasActions(scenario: ScenarioDefinition, phase: PhaseDefinition): boolean {
  return (
    phase.collectionOrder.length > 0 ||
    phase.effectOrder.length > 0 ||
    scenario.roles.some((role) => role.abilities.some((ability) => ability.phaseIds.includes(phase.id)))
  );
}

/** An explicit form action adds or removes the optional policy and capability. */
export function changeVotingPolicy(
  scenario: ScenarioDefinition,
  phaseId: string,
  voting: VotingPolicyV1 | null,
): ScenarioDefinition {
  const phase = scenario.phases.find((entry) => entry.id === phaseId);
  if (!phase) throw new Error('UNKNOWN_PHASE');
  if (voting && votingPhaseHasActions(scenario, phase))
    throw new Error('VOTING_ACTIONS_REQUIRE_SEPARATE_PHASES');
  const phases: readonly PhaseDefinition[] = scenario.phases.map((entry) => {
    if (entry.id !== phaseId) return entry;
    const { voting: _previous, ...rest } = entry;
    return voting ? { ...rest, resolution: 'manual' as const, voting } : rest;
  });
  const requiredCapabilities = voting
    ? [...new Set([...scenario.requiredCapabilities, 'phase-voting.v1'])]
    : phases.some((entry) => entry.voting)
      ? [...scenario.requiredCapabilities]
      : scenario.requiredCapabilities.filter((capability) => capability !== 'phase-voting.v1');
  return { ...scenario, phases, requiredCapabilities };
}

function EligibilityEditor({
  value,
  onChange,
  scenario,
  kind,
}: {
  value: VotingEligibility;
  onChange: (value: VotingEligibility) => void;
  scenario: ScenarioDefinition;
  kind: 'voters' | 'candidates';
}) {
  const { t, prefs } = usePrefs();
  const label = (name: { fa: string; en: string }) => name[prefs.language] || name.fa || name.en;
  return (
    <fieldset className="builder-item">
      <legend>{kind === 'voters' ? t('رای‌دهندگان', 'Voters') : t('نامزدها', 'Candidates')}</legend>
      <Choices
        label={t('وضعیت‌های مجاز', 'Eligible statuses')}
        options={[
          { id: 'alive', label: t('زنده', 'Alive') },
          { id: 'eliminated', label: t('حذف‌شده', 'Eliminated') },
          { id: 'inactive', label: t('غیرفعال', 'Inactive') },
        ]}
        value={value.statuses}
        onChange={(statuses) => onChange({ ...value, statuses: statuses as VotingEligibility['statuses'] })}
      />
      {!value.statuses.length && (
        <p role="alert">{t('حداقل یک وضعیت را انتخاب کنید.', 'Select at least one status.')}</p>
      )}
      <label className="builder-check">
        <input
          type="checkbox"
          checked={value.requireRight}
          onChange={(event) => onChange({ ...value, requireRight: event.target.checked })}
        />
        {kind === 'voters'
          ? t('داشتن حق رای لازم است', 'Require the right to vote')
          : t('داشتن حق هدف‌شدن لازم است', 'Require the right to be targeted')}
      </label>
      {(['teamIds', 'roleIds'] as const).map((filter) => (
        <div key={filter}>
          <label className="builder-check">
            <input
              type="checkbox"
              checked={value[filter] === null}
              onChange={(event) => onChange({ ...value, [filter]: event.target.checked ? null : [] })}
            />
            {filter === 'teamIds' ? t('از هر تیم', 'Any team') : t('با هر نقش', 'Any role')}
          </label>
          {value[filter] !== null && (
            <>
              <Choices
                label={
                  filter === 'teamIds'
                    ? t('تیم‌های مجاز', 'Eligible teams')
                    : t('نقش‌های مجاز', 'Eligible roles')
                }
                options={(filter === 'teamIds' ? scenario.teams : scenario.roles).map((entry) => ({
                  id: entry.id,
                  label: label(entry.name),
                }))}
                value={value[filter]}
                onChange={(selected) => onChange({ ...value, [filter]: selected })}
              />
              {!value[filter].length && (
                <p role="alert">
                  {t(
                    'حداقل یک مورد انتخاب کنید یا همه را مجاز کنید.',
                    'Select at least one item or allow all.',
                  )}
                </p>
              )}
            </>
          )}
        </div>
      ))}
    </fieldset>
  );
}

function IntegerField({
  label,
  value,
  onChange,
  min = 0,
  max = 10000,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  const { t, n } = usePrefs();
  const invalid = !Number.isSafeInteger(value) || value < min || value > max;
  return (
    <Field label={label}>
      <input
        type="number"
        min={min}
        max={max}
        step={1}
        value={value}
        aria-invalid={invalid || undefined}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {invalid && (
        <span role="alert">
          {t(`عدد صحیح از ${n(min)} تا ${n(max)} لازم است.`, `Enter an integer from ${n(min)} to ${n(max)}.`)}
        </span>
      )}
    </Field>
  );
}

function VotingStageEditor({
  value,
  index,
  count,
  scenario,
  idInvalid,
  onChange,
}: {
  value: VotingStageV1;
  index: number;
  count: number;
  scenario: ScenarioDefinition;
  idInvalid: boolean;
  onChange: (value: VotingStageV1) => void;
}) {
  const { t } = usePrefs();
  const patch = (change: Partial<VotingStageV1>) => onChange({ ...value, ...change });
  return (
    <>
      <Field
        label={t('شناسه ردیف رای', 'Voting stage ID')}
        hint={t(
          'از ۱ تا ۱۲۸ حرف لاتین، عدد یا نماد نقطه، زیرخط، دونقطه و خط تیره؛ شروع با حرف یا عدد.',
          'Use 1 to 128 Latin letters, digits, dots, underscores, colons or hyphens. Start with a letter or digit.',
        )}
      >
        <input
          dir="ltr"
          value={value.id}
          maxLength={128}
          aria-invalid={idInvalid || undefined}
          onChange={(event) => patch({ id: event.target.value })}
        />
      </Field>
      <div className="builder-grid">
        <Field label={t('نمایش این رای‌گیری', 'Ballot visibility')}>
          <select
            value={value.visibility}
            onChange={(event) => patch({ visibility: event.target.value as VotingStageV1['visibility'] })}
          >
            <option value="moderator">{t('فقط گرداننده', 'Moderator only')}</option>
            <option value="public">{t('نمایش عمومی', 'Public display')}</option>
          </select>
        </Field>
        <Field label={t('عنوان عمومی این ردیف', 'Public title for this stage')}>
          <select
            value={value.publicLabel === null ? 'hidden' : 'custom'}
            onChange={(event) =>
              patch({
                publicLabel: event.target.value === 'hidden' ? null : { fa: 'رای‌گیری', en: 'Voting' },
              })
            }
          >
            <option value="hidden">{t('بدون عنوان', 'No title')}</option>
            <option value="custom">{t('عنوان جداگانه', 'Separate title')}</option>
          </select>
        </Field>
      </div>
      {value.publicLabel !== null && (
        <LocalizedFields
          label={['عنوان قابل نمایش رای', 'Visible ballot title']}
          value={value.publicLabel}
          onChange={(publicLabel) => patch({ publicLabel })}
        />
      )}
      <p className="field-hint">
        {t(
          'در حالت عمومی، نامزدها و جمع رای پس از بستن دیده می‌شوند؛ انتخاب هر رای‌دهنده محرمانه می‌ماند.',
          'Public ballots show candidates and the closed aggregate result. Individual choices remain private.',
        )}
      </p>
      <EligibilityEditor
        kind="voters"
        value={value.voters}
        scenario={scenario}
        onChange={(voters) => patch({ voters })}
      />
      <EligibilityEditor
        kind="candidates"
        value={value.candidates}
        scenario={scenario}
        onChange={(candidates) => patch({ candidates })}
      />
      <div className="builder-grid">
        <Field label={t('زمان تعیین واجدان شرایط', 'Eligibility moment')}>
          <select
            value={value.eligibilityMoment}
            onChange={(event) =>
              patch({ eligibilityMoment: event.target.value as VotingStageV1['eligibilityMoment'] })
            }
          >
            <option value="opening">
              {t('هنگام باز کردن رای؛ ثابت برای این دور', 'At opening; fixed for this round')}
            </option>
            <option value="closing">
              {t('با وضعیت جاری هنگام ثبت و بستن', 'Current state at recording and closing')}
            </option>
          </select>
        </Field>
        <Field label={t('نامزدهای این ردیف', 'Candidate source')}>
          <select
            value={value.candidateSource}
            onChange={(event) =>
              patch({ candidateSource: event.target.value as VotingStageV1['candidateSource'] })
            }
          >
            <option value="explicit">{t('انتخاب صریح گرداننده', 'Explicit moderator selection')}</option>
            <option value="previous-selected" disabled={index === 0}>
              {t('برگزیدگان ردیف قبلی', 'Selected in the previous stage')}
            </option>
          </select>
        </Field>
        <Field label={t('کامل بودن رای‌ها', 'Ballot completeness')}>
          <select
            value={value.completeness}
            onChange={(event) => patch({ completeness: event.target.value as VotingStageV1['completeness'] })}
          >
            <option value="all-eligible">
              {t('همه واجدان شرایط باید رای ثبت کنند', 'Every eligible voter must record a ballot')}
            </option>
            <option value="recorded-only">
              {t('فقط رای‌های ثبت‌شده لازم‌اند', 'Only recorded ballots are required')}
            </option>
          </select>
        </Field>
        <IntegerField
          label={t('حداقل تعداد رای ثبت‌شده', 'Minimum recorded ballots')}
          value={value.minimumBallots}
          onChange={(minimumBallots) => patch({ minimumBallots })}
        />
      </div>
      <label className="builder-check">
        <input
          type="checkbox"
          checked={value.selfVote}
          onChange={(event) => patch({ selfVote: event.target.checked })}
        />
        {t('رای به خود مجاز است', 'Allow self voting')}
      </label>
      <label className="builder-check">
        <input
          type="checkbox"
          checked={value.abstention}
          onChange={(event) => patch({ abstention: event.target.checked })}
        />
        {t('ثبت امتناع مجاز است', 'Allow abstention')}
      </label>
      <h5>{t('نصاب انتخاب', 'Selection threshold')}</h5>
      <div className="builder-grid">
        <Field label={t('مبنای شمارش نصاب', 'Threshold population')}>
          <select
            value={value.denominator}
            onChange={(event) => patch({ denominator: event.target.value as VotingStageV1['denominator'] })}
          >
            <option value="eligible-voters">{t('همه رای‌دهندگان واجد شرایط', 'All eligible voters')}</option>
            <option value="cast-ballots">
              {t('همه رای‌های ثبت‌شده، همراه امتناع', 'All recorded ballots, including abstentions')}
            </option>
            <option value="non-abstaining">
              {t('رای‌های ثبت‌شده بدون امتناع', 'Recorded ballots excluding abstentions')}
            </option>
          </select>
        </Field>
        <IntegerField
          label={t('حداقل رای هر نامزد', 'Minimum votes per candidate')}
          min={1}
          value={value.threshold.minimumVotes}
          onChange={(minimumVotes) => patch({ threshold: { ...value.threshold, minimumVotes } })}
        />
        <IntegerField
          label={t('صورت کسر نصاب', 'Threshold numerator')}
          value={value.threshold.numerator}
          onChange={(numerator) => patch({ threshold: { ...value.threshold, numerator } })}
        />
        <IntegerField
          label={t('مخرج کسر نصاب', 'Threshold denominator')}
          min={1}
          value={value.threshold.denominator}
          onChange={(denominator) => patch({ threshold: { ...value.threshold, denominator } })}
        />
        <Field label={t('مقایسه با کسر نصاب', 'Threshold comparison')}>
          <select
            value={value.threshold.comparison}
            onChange={(event) =>
              patch({
                threshold: {
                  ...value.threshold,
                  comparison: event.target.value as VotingStageV1['threshold']['comparison'],
                },
              })
            }
          >
            <option value="gte">{t('بیشتر یا برابر', 'At least')}</option>
            <option value="gt">{t('فقط بیشتر', 'Strictly greater')}</option>
          </select>
        </Field>
      </div>
      <p className="field-hint">
        {t(
          'هر نامزد باید هم حداقل رای و هم شرط کسر را بگذراند. مبنای شمارش صفر، هیچ نامزدی را انتخاب نمی‌کند.',
          'A candidate must meet both the minimum votes and the fraction. A zero threshold population selects nobody.',
        )}
      </p>
      <div className="builder-grid">
        <Field label={t('انتخاب از واجدان نصاب', 'Selection among qualified candidates')}>
          <select
            value={value.selection}
            onChange={(event) => patch({ selection: event.target.value as VotingStageV1['selection'] })}
          >
            <option value="all-qualified">{t('همه واجدان نصاب', 'All qualified')}</option>
            <option value="highest-qualified">
              {t('فقط بیشترین رای واجد نصاب', 'Only the highest qualified count')}
            </option>
          </select>
        </Field>
        <Field label={t('تساوی بیشترین رای', 'Top-count tie')}>
          <select
            value={value.tie}
            onChange={(event) => patch({ tie: event.target.value as VotingStageV1['tie'] })}
          >
            <option value="select-all">{t('انتخاب همه مساوی‌ها', 'Select all tied candidates')}</option>
            <option value="no-selection">{t('بدون انتخاب', 'No selection')}</option>
            <option value="revote">{t('رای دوباره بین مساوی‌ها', 'Revote among tied candidates')}</option>
          </select>
        </Field>
        <IntegerField
          label={t('حداکثر دور همین ردیف', 'Maximum rounds in this stage')}
          min={1}
          max={20}
          value={value.maxRounds}
          onChange={(maxRounds) => patch({ maxRounds })}
        />
        <Field label={t('تساوی پس از آخرین دور', 'Tie after the last round')}>
          <select
            value={value.exhaustedTie}
            onChange={(event) => patch({ exhaustedTie: event.target.value as VotingStageV1['exhaustedTie'] })}
          >
            <option value="no-selection">{t('بدون انتخاب', 'No selection')}</option>
            <option value="select-all">{t('انتخاب همه مساوی‌ها', 'Select all tied candidates')}</option>
          </select>
        </Field>
        <Field label={t('اثر نهایی برگزیدگان', 'Final selection effect')}>
          <select
            value={value.resultEffect}
            onChange={(event) => patch({ resultEffect: event.target.value as VotingStageV1['resultEffect'] })}
          >
            <option value="none">{t('فقط ثبت انتخاب', 'Record the selection only')}</option>
            <option value="eliminate-selected" disabled={index !== count - 1}>
              {t(
                'حذف برگزیدگان زنده؛ فقط ردیف پایانی',
                'Eliminate selected living players; final stage only',
              )}
            </option>
          </select>
        </Field>
      </div>
      {index === 0 && value.candidateSource !== 'explicit' && (
        <p role="alert">
          {t('ردیف اول باید نامزدهای صریح داشته باشد.', 'The first stage must use explicit candidates.')}
        </p>
      )}
      {index !== count - 1 && value.resultEffect !== 'none' && (
        <p role="alert">
          {t(
            'اثر حذف فقط در ردیف پایانی مجاز است؛ آن را تغییر دهید یا ترتیب را اصلاح کنید.',
            'Elimination is allowed only in the final stage. Change the effect or restore the order.',
          )}
        </p>
      )}
      {value.selection === 'all-qualified' && (
        <p className="field-hint">
          {t(
            'با انتخاب همه واجدان نصاب، تنظیم تساوی بیشترین رای اجرا نمی‌شود.',
            'All-qualified selection does not use the top-count tie rule.',
          )}
        </p>
      )}
    </>
  );
}

export function VotingPolicyEditor({
  scenario,
  phaseId,
  onChange,
}: {
  scenario: ScenarioDefinition;
  phaseId: string;
  onChange: (scenario: ScenarioDefinition) => void;
}) {
  const { t, n } = usePrefs();
  const phase = scenario.phases.find((entry) => entry.id === phaseId)!;
  const policy = phase.voting;
  const hasActions = votingPhaseHasActions(scenario, phase);
  const invalidStageId = (stage: VotingStageV1, index: number) =>
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(stage.id) ||
    policy!.stages.some((other, at) => at !== index && other.id === stage.id);
  const update = (voting: VotingPolicyV1 | null) => {
    if (voting && hasActions) return;
    onChange(changeVotingPolicy(scenario, phaseId, voting));
  };
  const stagePatch = (index: number, next: VotingStageV1) =>
    update({ version: 1, stages: policy!.stages.map((stage, at) => (at === index ? next : stage)) });
  const move = (index: number, delta: number) => {
    const stages = [...policy!.stages];
    [stages[index], stages[index + delta]] = [stages[index + delta]!, stages[index]!];
    update({ version: 1, stages });
  };
  return (
    <section className="builder-item voting-policy-editor">
      <h4>{t('قواعد رای‌گیری این مرحله', 'Voting rules for this phase')}</h4>
      <label className="builder-check">
        <input
          type="checkbox"
          checked={!!policy}
          disabled={!policy && hasActions}
          onChange={(event) =>
            update(
              event.target.checked
                ? { version: 1, stages: [createVotingStage(newId('voting-stage'))] }
                : null,
            )
          }
        />
        {t('فعال کردن رای‌گیری نسخه‌دار', 'Enable versioned voting')}
      </label>
      {hasActions && (
        <p role="alert">
          {t(
            'رای‌گیری به مرحله جدا بدون توانایی و ترتیب اکشن نیاز دارد. توانایی‌ها را خودتان به مرحله دیگری منتقل کنید؛ هیچ موردی حذف نمی‌شود.',
            'Voting needs a separate phase without abilities or action orders. Move them to another phase first. Nothing is deleted.',
          )}
        </p>
      )}
      {policy && (
        <>
          <p>
            {t(
              'گرداننده رای را باز می‌کند و هنگام بستن، این قواعد محاسبه می‌شوند. رای‌گیری به روش حل دستی و مرحله جدا از اثرهای توانایی نیاز دارد.',
              'The moderator opens the ballot and these rules are calculated when it closes. Voting requires manual phase resolution and a phase separate from ability effects.',
            )}
          </p>
          <p className="field-hint">
            {t(
              'مقادیر اولیه انتخاب‌های قابل‌ویرایش میز شما هستند؛ قانون یک سناریوی بیرونی نیستند. هر رای‌دهنده یک نامزد انتخاب می‌کند یا در صورت مجاز بودن، امتناع ثبت می‌کند.',
              'The defaults are editable choices for your table. They are not rules of an external scenario. Each voter chooses one candidate or records an abstention when allowed.',
            )}
          </p>
          {scenario.execution === 'manual' && (
            <p role="status">
              {t(
                'برای محاسبه رای، روش مدیریت سناریو را روی محاسبه مرحله‌های سازگار بگذارید. در روش فعلی همه نتایج دستی‌اند.',
                'To calculate ballots, choose compatible-phase calculation for this scenario. The current mode keeps all outcomes manual.',
              )}
            </p>
          )}
          {phase.resolution !== 'manual' && (
            <p role="alert">
              {t(
                'روش حل این مرحله با رای‌گیری سازگار نیست. روش «باز کردن و بستن رای» را انتخاب کنید یا قواعد رای را ویرایش کنید.',
                'This resolution method is incompatible with voting. Choose ballot opening and closing or edit the voting rules.',
              )}
            </p>
          )}
          <p className="field-hint">
            {t(
              'جابه‌جایی یا حذف ردیف، مرجع «ردیف قبلی» را عوض می‌کند. ردیف اول باید صریح و حذف فقط در ردیف پایانی باشد.',
              'Moving or removing stages changes which stage is previous. The first stage must be explicit, and elimination is allowed only in the final stage.',
            )}
          </p>
          <fieldset disabled={hasActions}>
            <legend>{t('ردیف‌های رای‌گیری', 'Voting stages')}</legend>
            {policy.stages.map((stage, index) => (
              <details className="builder-item" key={index} open>
                <summary>
                  {t('ردیف', 'Stage')} {n(index + 1)} · <bdi>{stage.id}</bdi>
                </summary>
                <VotingStageEditor
                  value={stage}
                  index={index}
                  count={policy.stages.length}
                  scenario={scenario}
                  idInvalid={invalidStageId(stage, index)}
                  onChange={(next) => stagePatch(index, next)}
                />
                {invalidStageId(stage, index) && (
                  <p role="alert">
                    {t(
                      'شناسه هر ردیف باید غیرخالی و یکتا باشد و از قالب مجاز پیروی کند.',
                      'Each stage ID must be nonempty and unique, using the permitted letters and symbols.',
                    )}
                  </p>
                )}
                <div className="actions">
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={index === 0}
                    aria-label={`${t('بالا بردن ردیف', 'Move stage up')} ${n(index + 1)}`}
                    onClick={() => move(index, -1)}
                  >
                    {t('بالا بردن ردیف', 'Move stage up')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={index === policy.stages.length - 1}
                    aria-label={`${t('پایین بردن ردیف', 'Move stage down')} ${n(index + 1)}`}
                    onClick={() => move(index, 1)}
                  >
                    {t('پایین بردن ردیف', 'Move stage down')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={policy.stages.length <= 1}
                    aria-label={`${t('حذف ردیف رای', 'Remove voting stage')} ${n(index + 1)}`}
                    onClick={() =>
                      update({ version: 1, stages: policy.stages.filter((_, at) => at !== index) })
                    }
                  >
                    {t('حذف ردیف رای', 'Remove voting stage')}
                  </Button>
                </div>
              </details>
            ))}
            <Button
              type="button"
              variant="secondary"
              disabled={policy.stages.length >= 10}
              onClick={() =>
                update({ version: 1, stages: [...policy.stages, createVotingStage(newId('voting-stage'))] })
              }
            >
              {t('افزودن ردیف رای', 'Add voting stage')}
            </Button>
          </fieldset>
        </>
      )}
    </section>
  );
}

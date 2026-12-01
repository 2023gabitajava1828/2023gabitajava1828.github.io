import { useMemo, useState } from 'react';
import { useApp } from '../app/AppProvider';
import { downloadBlob } from '../app/utilities';
import type { RoleDefinition, ScenarioDefinition } from '../domain/types';
import { Button, Badge, Empty, Field, Modal, PageTitle, Search, Confirm, safeLink } from '../ui/components';
import { Icon } from '../ui/Icons';
import { RoleGlyph, resolveRoleGlyph } from '../ui/RoleGlyph';
import { usePrefs } from '../ui/preferences';
import {
  research,
  matchesSearch,
  scenarioFields,
  roleFields,
  isMissingResearchValue,
} from './catalog/research';
import { exportScenarioPackage, scenarioKey, phaseSupport, supportedPhaseIds } from './catalog/packages';
import { projectScenarios, projectBuilderId } from './catalog/builtins';
import { ResearchDossierPanel } from './catalog/DossierPanel';
import { researchScenarioName, researchRoleName, researchTeamName } from './catalog/displayNames';
import { ResearchQuestionsPanel, ResearchQuestionsOverview } from './catalog/QuestionsPanel';
import { ScenarioGlyph } from './catalog/ScenarioGlyph';
import './catalog/catalog.css';

type Selection = {
  type: 'scenario' | 'role';
  id: string;
  personal: boolean;
  project?: boolean;
  roleId?: string;
};
const researchExcerpt = (value: string) =>
  value
    .replace(/\[[^\]]+\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const researchRoleCounts = new Map(
  research.scenarios.map((scenario) => [
    scenario.id,
    research.roles.filter((role) => role.scenarioId === scenario.id).length,
  ]),
);
function ResearchSources({ ids }: { ids: readonly string[] }) {
  const { t } = usePrefs();
  return (
    <section>
      <h3>{t('منابع و حدود شاهد', 'Sources and evidence limits')}</h3>
      {ids.map((id) => {
        const source = research.sources.find((s) => s.id === id);
        if (!source)
          return (
            <p key={id}>
              {id}: {t('منبع در دفتر موجود نیست', 'Source missing from the register')}
            </p>
          );
        const link = safeLink(source.url);
        return (
          <article key={id} className="catalog-source">
            <h3>
              <bdi>{id}</bdi> · {source.title}
            </h3>
            <dl>
              <dt>{t('ناشر', 'Publisher')}</dt>
              <dd>{source.publisher}</dd>
              <dt>{t('تاریخ منبع', 'Source date')}</dt>
              <dd>{source.sourceDate}</dd>
              <dt>{t('تاریخ دسترسی', 'Access date')}</dt>
              <dd>
                <bdi>{source.accessedAt}</bdi>
              </dd>
              <dt>{t('نوع مشاهده', 'Access type')}</dt>
              <dd>{source.access}</dd>
              <dt>{t('نسبت منبع', 'Relationship')}</dt>
              <dd>{source.relationship}</dd>
              <dt>{t('حدود شاهد', 'Evidence limits')}</dt>
              <dd>{source.limits}</dd>
            </dl>
            {link && (
              <a href={link} target="_blank" rel="noopener noreferrer">
                {t('مشاهده منبع', 'View source')}
              </a>
            )}
          </article>
        );
      })}
    </section>
  );
}
function DefinitionSupport({ scenario }: { scenario: ScenarioDefinition }) {
  const { t } = usePrefs();
  const count = supportedPhaseIds(scenario).length;
  return (
    <Badge tone={count ? 'accent' : 'warn'}>
      {count === 0
        ? t('نیازمند داوری', 'Ruling required')
        : count === scenario.phases.length
          ? t('محاسبه ترتیبی', 'Sequential calculation')
          : t('محاسبه در برخی مراحل', 'Some phases calculated')}
    </Badge>
  );
}
function PersonalRole({ role, scenario }: { role: RoleDefinition; scenario: ScenarioDefinition }) {
  const { t, prefs, n } = usePrefs();
  const label = (x: { fa: string; en: string }) => x[prefs.language] || x.fa || x.en;
  return (
    <div>
      <div className="catalog-role-art">
        <RoleGlyph
          name={`${role.name.fa} ${role.name.en}`}
          iconId={role.iconId}
          team={role.teamId}
          versionKey={`${scenario.id}@${scenario.version}:${role.id}`}
          size={88}
        />
      </div>
      <p>{label(role.description)}</p>
      <p>
        {t('تیم', 'Team')}:{' '}
        {label(
          scenario.teams.find((x) => x.id === role.teamId)?.name ?? { fa: role.teamId, en: role.teamId },
        )}
      </p>
      <p>
        {t('تعداد مجاز', 'Copy range')}: {n(role.minCopies)} –{' '}
        {role.maxCopies === null ? t('بدون سقف نقش', 'No role cap') : n(role.maxCopies)}
      </p>
      <p>
        {t('وابستگی‌ها', 'Requires')}:{' '}
        {role.requiresRoleIds
          .map((id) => label(scenario.roles.find((r) => r.id === id)?.name ?? { fa: id, en: id }))
          .join('، ') || t('ندارد', 'None')}
      </p>
      <p>
        {t('ناسازگاری‌ها', 'Excludes')}:{' '}
        {role.excludesRoleIds
          .map((id) => label(scenario.roles.find((r) => r.id === id)?.name ?? { fa: id, en: id }))
          .join('، ') || t('ندارد', 'None')}
      </p>
      {role.abilities.map((a) => (
        <article className="builder-item" key={a.id}>
          <h4>{label(a.name)}</h4>
          <p>{label(a.description)}</p>
          <p>
            {t('مراحل', 'Phases')}:{' '}
            {a.phaseIds
              .map((id) => label(scenario.phases.find((p) => p.id === id)?.name ?? { fa: id, en: id }))
              .join('، ')}
          </p>
          <p>
            {t('هدف‌ها', 'Targets')}: {n(a.targets.min)}–{n(a.targets.max)} · {t('استفاده', 'Uses')}:{' '}
            {a.maxUses === null ? t('نامحدود', 'Unlimited') : n(a.maxUses)}
          </p>
          <p>
            {t('اثر توانایی', 'Ability effect')}:{' '}
            {a.effects
              .map(
                (e) =>
                  ({
                    manual: t('داوری دستی', 'Manual ruling'),
                    eliminate: t('حذف', 'Eliminate'),
                    revive: t('احیا', 'Revive'),
                    'change-team': t('تغییر تیم', 'Change team'),
                    observe: t('استعلام', 'Investigation'),
                    protect: t('حفاظت', 'Protection'),
                    block: t('بلاک توانایی', 'Ability block'),
                  })[e.kind],
              )
              .join('، ')}
          </p>
          {a.effects
            .filter((e) => e.kind === 'manual')
            .map((e, i) => (
              <p key={i}>{e.kind === 'manual' ? label(e.instruction) : ''}</p>
            ))}
          <Badge
            tone={
              a.phaseIds.some((id) =>
                scenario.phases.some(
                  (p) => p.id === id && phaseSupport(scenario, p).status === 'sequential-candidate',
                ),
              )
                ? 'accent'
                : 'warn'
            }
          >
            {a.phaseIds.some((id) =>
              scenario.phases.some(
                (p) => p.id === id && phaseSupport(scenario, p).status === 'sequential-candidate',
              ),
            )
              ? t('قابل محاسبه در مرحله سازگار', 'Calculated in a compatible phase')
              : t('نیازمند داوری', 'Ruling required')}
          </Badge>
        </article>
      ))}
    </div>
  );
}

export function LibraryPage({
  kind,
  navigate,
}: {
  kind: 'scenarios' | 'roles';
  navigate: (path: string) => void;
}) {
  const { scenarios, session, deleteDocument, saving, report } = useApp();
  const { t, n, prefs } = usePrefs();
  const [query, setQuery] = useState(''),
    [origin, setOrigin] = useState('all'),
    [scenarioFilter, setScenarioFilter] = useState('all'),
    [teamFilter, setTeamFilter] = useState('all');
  const [pageWindow, setPageWindow] = useState({ key: '', limit: 24 });
  const [selected, setSelected] = useState<Selection | null>(null),
    [deleteId, setDeleteId] = useState<string | null>(null);
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const label = (x: { fa: string; en: string }) => x[prefs.language] || x.fa || x.en;
  const personalScenarios = useMemo(
    () =>
      scenarios.filter((s) =>
        matchesSearch(query, label(s.value.name), label(s.value.description), s.value.id, s.value.version),
      ),
    [scenarios, query, prefs.language],
  );
  const researchScenarios = useMemo(
    () => research.scenarios.filter((s) => matchesSearch(query, s.name, s.creator, s.id)),
    [query],
  );
  const personalRoles = scenarios
    .flatMap((s) => s.value.roles.map((role) => ({ doc: s, role })))
    .filter(
      ({ doc, role }) =>
        (scenarioFilter === 'all' || doc.value.id === scenarioFilter) &&
        (teamFilter === 'all' || role.teamId === teamFilter) &&
        matchesSearch(
          query,
          role.name.fa,
          role.name.en,
          role.description.fa,
          role.description.en,
          doc.value.name.fa,
          doc.value.name.en,
        ),
    );
  const researchRoles = research.roles.filter(
    (r) =>
      (scenarioFilter === 'all' || r.scenarioId === scenarioFilter) &&
      (teamFilter === 'all' || r.team === teamFilter) &&
      matchesSearch(
        query,
        r.name,
        r.english,
        r.description,
        research.scenarios.find((s) => s.id === r.scenarioId)?.name ?? '',
      ),
  );
  const matchingProjects = projectScenarios.filter((s) =>
    matchesSearch(query, s.name.fa, s.name.en, s.description.fa, s.description.en, s.id),
  );
  const projectRoles = projectScenarios
    .flatMap((s) => s.roles.map((role) => ({ scenario: s, role })))
    .filter(
      ({ scenario: s, role }) =>
        (scenarioFilter === 'all' || s.id === scenarioFilter) &&
        (teamFilter === 'all' || role.teamId === teamFilter) &&
        matchesSearch(
          query,
          role.name.fa,
          role.name.en,
          role.description.fa,
          role.description.en,
          s.name.fa,
          s.name.en,
        ),
    );
  const showResearch = origin === 'all' || origin === 'research',
    showPersonal = origin === 'all' || origin === 'personal',
    showProject = origin === 'all' || origin === 'project';
  const count =
    kind === 'scenarios'
      ? (showResearch ? researchScenarios.length : 0) +
        (showPersonal ? personalScenarios.length : 0) +
        (showProject ? matchingProjects.length : 0)
      : (showResearch ? researchRoles.length : 0) +
        (showPersonal ? personalRoles.length : 0) +
        (showProject ? projectRoles.length : 0);
  // Filter the complete registry first, then mount a bounded number of cards.
  // A new query/filter starts a fresh window; no matching role is excluded from search.
  const windowKey = JSON.stringify([kind, query, origin, scenarioFilter, teamFilter]);
  const windowLimit = pageWindow.key === windowKey ? pageWindow.limit : 24;
  const projectCount = showProject ? (kind === 'roles' ? projectRoles.length : matchingProjects.length) : 0;
  const personalCount = showPersonal
    ? kind === 'roles'
      ? personalRoles.length
      : personalScenarios.length
    : 0;
  const projectLimit = Math.min(projectCount, windowLimit);
  const personalLimit = Math.min(personalCount, Math.max(0, windowLimit - projectLimit));
  const researchLimit = Math.max(0, windowLimit - projectLimit - personalLimit);
  const doc = selected?.personal ? scenarios.find((s) => s.id === selected.id) : undefined;
  const selectedResearchScenario =
    selected && !selected.personal && !selected.project && selected.type === 'scenario'
      ? research.scenarios.find((s) => s.id === selected.id)
      : undefined;
  const selectedResearchRole =
    selected && !selected.personal && !selected.project && selected.type === 'role'
      ? research.roles.find((s) => s.id === selected.id)
      : undefined;
  const definition = selected?.project
    ? projectScenarios.find((s) => scenarioKey(s) === selected.id)
    : doc?.value;
  const chosenRole =
    definition && selected?.roleId ? definition.roles.find((r) => r.id === selected.roleId) : undefined;
  const selectedTitle = definition
    ? chosenRole
      ? label(chosenRole.name)
      : label(definition.name)
    : selectedResearchScenario
      ? researchScenarioName(selectedResearchScenario, prefs.language)
      : selectedResearchRole
        ? researchRoleName(selectedResearchRole, prefs.language)
        : '';
  const definitionBuilderId = definition ? (selected?.project ? projectBuilderId(definition) : doc!.id) : '';
  const exportOne = (s: ScenarioDefinition) => {
    try {
      downloadBlob(
        new Blob([exportScenarioPackage([s])], { type: 'application/json' }),
        `${s.id}-${s.version}.mafia.json`,
      );
    } catch (e) {
      report(e);
    }
  };
  const remove = async () => {
    const current = scenarios.find((s) => s.id === deleteId);
    if (current) {
      await deleteDocument('scenarios', current.id, current.revision);
      setDeleteId(null);
      setSelected(null);
    }
  };
  return (
    <div className="catalog-page">
      <PageTitle
        title={kind === 'scenarios' ? t('سناریوها', 'Scenarios') : t('نقش‌ها', 'Roles')}
        description={
          kind === 'scenarios'
            ? t('نقش‌ها و قوانین هر سناریو را ببین.', 'Explore each scenario’s roles and rules.')
            : t('توانایی و محدودیت هر نقش را ببین.', 'Explore each role’s abilities and limits.')
        }
        actions={
          <>
            <Button icon="book" variant="secondary" onClick={() => setQuestionsOpen(true)}>
              {t('پرسش‌های قوانین', 'Rule questions')}
            </Button>
            <Button icon="plus" onClick={() => navigate('/builder')}>
              {t('ساخت سناریو', 'Create scenario')}
            </Button>
          </>
        }
      />
      <details className="catalog-notice catalog-help">
        <summary>{t('درباره وضعیت سناریوها', 'About scenario support')}</summary>
        <p>
          {t(
            'سناریوهای پژوهشی هنوز قواعد کامل یا اجرای خودکار تاییدشده ندارند. منابع، نسخه و موارد نامشخص در جزئیات هر سناریو آمده است.',
            'Research scenarios do not yet have complete rules or verified automation. Each entry lists its sources, version and open questions.',
          )}
        </p>
        {prefs.language === 'en' && <p>Research excerpts remain in their original source language.</p>}
      </details>
      <div className="catalog-toolbar">
        <Search
          value={query}
          onChange={setQuery}
          placeholder={
            kind === 'roles'
              ? t('مثلا: کارآگاه، پزشک یا پناه‌بان…', 'e.g. Detective, Doctor or Guardian…')
              : t('مثلا: کلاسیک، دادستان یا گرگینه…', 'e.g. Classic, Prosecutor or Werewolf…')
          }
        />
        <Field label={t('دسته', 'Category')}>
          <select value={origin} onChange={(e) => setOrigin(e.target.value)}>
            <option value="all">{t('همه', 'All')}</option>
            <option value="personal">{t('سناریوهای من', 'My scenarios')}</option>
            {projectScenarios.length > 0 && <option value="project">{t('برنامه', 'Bundled')}</option>}
            <option value="research">{t('پژوهشی', 'Research')}</option>
          </select>
        </Field>
        {kind === 'roles' && (
          <>
            <Field label={t('سناریو', 'Scenario')}>
              <select value={scenarioFilter} onChange={(e) => setScenarioFilter(e.target.value)}>
                <option value="all">{t('همه سناریوها', 'All scenarios')}</option>
                {projectScenarios.map((s) => (
                  <option value={s.id} key={projectBuilderId(s)}>
                    {label(s.name)} · {t('آموزشی', 'Teaching')}
                  </option>
                ))}
                {research.scenarios.map((s) => (
                  <option value={s.id} key={s.id}>
                    {researchScenarioName(s, prefs.language)}
                  </option>
                ))}
                {scenarios.map((s) => (
                  <option value={s.value.id} key={s.id}>
                    {label(s.value.name)} · {s.value.version}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('تیم', 'Team')}>
              <select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)}>
                <option value="all">{t('همه تیم‌ها', 'All teams')}</option>
                {[
                  ...new Set([
                    ...projectScenarios.flatMap((s) => s.teams.map((team) => team.id)),
                    ...research.roles.map((r) => r.team),
                    ...scenarios.flatMap((s) => s.value.teams.map((team) => team.id)),
                  ]),
                ].map((team) => (
                  <option value={team} key={team}>
                    {label(
                      [
                        ...projectScenarios.flatMap((s) => s.teams),
                        ...scenarios.flatMap((s) => s.value.teams),
                      ].find((item) => item.id === team)?.name ?? {
                        fa: researchTeamName(team, 'fa'),
                        en: researchTeamName(team, 'en'),
                      },
                    )}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
      </div>
      <p className="catalog-count" role="status">
        {n(count)} {kind === 'scenarios' ? t('سناریو', 'scenarios') : t('نقش', 'roles')}
      </p>
      {!count && (
        <Empty icon="search" title={t('موردی پیدا نشد', 'No matching records')}>
          {t('فیلترها یا عبارت جست‌وجو را تغییر دهید.', 'Change your search or filters.')}
        </Empty>
      )}
      {!session && origin === 'personal' && (
        <p>
          {t(
            'برای دیدن کتابخانه شخصی، فضای محلی را باز کنید.',
            'Open a local workspace to see your personal library.',
          )}
        </p>
      )}
      <div className="catalog-grid">
        {kind === 'scenarios' &&
          showProject &&
          matchingProjects.slice(0, projectLimit).map((s) => (
            <article className="catalog-card" key={projectBuilderId(s)}>
              <div className="catalog-card-head">
                <div className="catalog-emblem">
                  <Icon name="book" size={29} />
                </div>
                <h2>{label(s.name)}</h2>
              </div>
              <div className="catalog-badges">
                <Badge>{t('آموزشی', 'Teaching')}</Badge>
                <DefinitionSupport scenario={s} />
              </div>
              <p>{label(s.description)}</p>
              <p className="catalog-meta">
                <bdi>{s.version}</bdi> · {n(s.roles.length)} {t('نقش', 'roles')}
              </p>
              <div className="actions">
                <Button
                  variant="secondary"
                  onClick={() =>
                    setSelected({ type: 'scenario', personal: false, project: true, id: scenarioKey(s) })
                  }
                >
                  {t('مشاهده قوانین', 'View rules')}
                </Button>
                <Button
                  variant="ghost"
                  icon="edit"
                  onClick={() => navigate(`/builder/${encodeURIComponent(projectBuilderId(s))}`)}
                >
                  {t('ساخت نسخه شخصی', 'Make a personal copy')}
                </Button>
              </div>
            </article>
          ))}
        {kind === 'roles' &&
          showProject &&
          projectRoles.slice(0, projectLimit).map(({ scenario: s, role }) => (
            <article className="catalog-card" key={`${projectBuilderId(s)}/${role.id}`}>
              <div className="catalog-card-head">
                <div className="catalog-emblem">
                  <RoleGlyph
                    name={`${role.name.fa} ${role.name.en}`}
                    iconId={role.iconId}
                    team={role.teamId}
                    versionKey={`${s.id}@${s.version}:${role.id}`}
                    size={64}
                  />
                </div>
                <h2>{label(role.name)}</h2>
              </div>
              <div className="catalog-badges">
                <Badge>{t('آموزشی', 'Teaching')}</Badge>
                <Badge>{label(s.teams.find((team) => team.id === role.teamId)!.name)}</Badge>
              </div>
              <p>{label(role.description)}</p>
              <p className="catalog-meta">
                {label(s.name)} · <bdi>{s.version}</bdi>
              </p>
              <Button
                variant="secondary"
                onClick={() =>
                  setSelected({
                    type: 'role',
                    personal: false,
                    project: true,
                    id: scenarioKey(s),
                    roleId: role.id,
                  })
                }
              >
                {t('شرح و محدودیت‌ها', 'Description and limits')}
              </Button>
            </article>
          ))}

        {kind === 'scenarios' &&
          showPersonal &&
          personalScenarios.slice(0, personalLimit).map((s) => (
            <article className="catalog-card" key={`p-${s.id}`}>
              <div className="catalog-card-head">
                <div className="catalog-emblem">
                  <Icon name="cards" size={29} />
                </div>
                <h2>{label(s.value.name)}</h2>
              </div>
              <div className="catalog-badges">
                <Badge>{t('شخصی', 'Personal')}</Badge>
                <DefinitionSupport scenario={s.value} />
              </div>
              <p>{label(s.value.description)}</p>
              <p className="catalog-meta">
                <bdi>{s.value.version}</bdi> · {n(s.value.roles.length)} {t('نقش', 'roles')}
              </p>
              <div className="actions">
                <Button
                  variant="secondary"
                  onClick={() => setSelected({ type: 'scenario', personal: true, id: s.id })}
                >
                  {t('جزئیات نسخه', 'Version details')}
                </Button>
                <Button
                  variant="ghost"
                  icon="edit"
                  onClick={() => navigate(`/builder/${encodeURIComponent(s.id)}`)}
                >
                  {t('نسخه جدید', 'New version')}
                </Button>
              </div>
            </article>
          ))}
        {kind === 'scenarios' &&
          showResearch &&
          researchScenarios.slice(0, researchLimit).map((s) => (
            <article className="catalog-card" key={`r-${s.id}`}>
              <div className="catalog-card-head">
                <div className="catalog-emblem">
                  <ScenarioGlyph id={s.id} name={researchScenarioName(s, prefs.language)} />
                </div>
                <h2>{researchScenarioName(s, prefs.language)}</h2>
              </div>
              <Badge tone="warn">{t('پژوهشی؛ بدون اجرای خودکار', 'Research; no automation')}</Badge>
              <p className="catalog-description">
                {researchRoleCounts.get(s.id)
                  ? t(
                      `${n(researchRoleCounts.get(s.id)!)} نوع نقش ثبت‌شده`,
                      `${n(researchRoleCounts.get(s.id)!)} recorded role types`,
                    )
                  : t(
                      'نقش‌های این نسخه هنوز کامل ثبت نشده‌اند.',
                      'This edition’s roles are still being documented.',
                    )}
              </p>
              <div className="actions">
                <Button
                  variant="secondary"
                  onClick={() => setSelected({ type: 'scenario', personal: false, id: s.id })}
                >
                  {t('مشاهده قوانین', 'View rules')}
                </Button>
              </div>
            </article>
          ))}
        {kind === 'roles' &&
          showPersonal &&
          personalRoles.slice(0, personalLimit).map(({ doc: s, role }) => (
            <article className="catalog-card" key={`${s.id}/${role.id}`}>
              <div className="catalog-card-head">
                <div className="catalog-emblem">
                  <RoleGlyph
                    name={`${role.name.fa} ${role.name.en}`}
                    iconId={role.iconId}
                    team={role.teamId}
                    versionKey={`${s.value.id}@${s.value.version}:${role.id}`}
                    size={64}
                  />
                </div>
                <h2>{label(role.name)}</h2>
              </div>
              <div className="catalog-badges">
                <Badge>{t('شخصی', 'Personal')}</Badge>
                <Badge>
                  {label(
                    s.value.teams.find((x) => x.id === role.teamId)?.name ?? {
                      fa: role.teamId,
                      en: role.teamId,
                    },
                  )}
                </Badge>
              </div>
              <p>{label(role.description)}</p>
              <p className="catalog-meta">
                {label(s.value.name)} · <bdi>{s.value.version}</bdi>
              </p>
              <div className="actions">
                <Button
                  variant="secondary"
                  onClick={() => setSelected({ type: 'role', personal: true, id: s.id, roleId: role.id })}
                >
                  {t('شرح و محدودیت‌ها', 'Description and limits')}
                </Button>
              </div>
            </article>
          ))}
        {kind === 'roles' &&
          showResearch &&
          researchRoles.slice(0, researchLimit).map((r) => (
            <article className="catalog-card" key={r.id}>
              <div className="catalog-card-head">
                <div className="catalog-emblem">
                  <RoleGlyph
                    name={`${r.name} ${r.english}`}
                    team={r.team}
                    versionKey={`${r.scenarioId}:${r.id}`}
                    size={64}
                  />
                </div>
                <h2>{researchRoleName(r, prefs.language)}</h2>
              </div>
              <div className="catalog-badges">
                <Badge tone="warn">{t('پژوهشی', 'Research')}</Badge>
                <Badge>{researchTeamName(r.team, prefs.language)}</Badge>
              </div>
              {!isMissingResearchValue(r.description) && <p>{researchExcerpt(r.description)}</p>}
              <p className="catalog-meta">
                {researchScenarioName(
                  research.scenarios.find((s) => s.id === r.scenarioId) ?? {
                    id: r.scenarioId,
                    name: r.scenarioId,
                  },
                  prefs.language,
                )}
              </p>
              <div className="actions">
                <Button
                  variant="secondary"
                  onClick={() => setSelected({ type: 'role', personal: false, id: r.id })}
                >
                  {t('شرح نقش', 'Role details')}
                </Button>
              </div>
            </article>
          ))}
      </div>
      {count > windowLimit && (
        <div className="catalog-load-more">
          <p>
            {t(
              `نمایش ${n(Math.min(count, windowLimit))} از ${n(count)} مورد`,
              `Showing ${n(Math.min(count, windowLimit))} of ${n(count)}`,
            )}
          </p>
          <Button
            variant="secondary"
            icon="plus"
            onClick={() => setPageWindow({ key: windowKey, limit: windowLimit + 24 })}
          >
            {t('نمایش موارد بیشتر', 'Show more')}
          </Button>
        </div>
      )}
      {questionsOpen && (
        <Modal
          title={t('پرسش‌ها و پاسخ‌های قواعد', 'Rule questions and answers')}
          onClose={() => setQuestionsOpen(false)}
          wide
        >
          <ResearchQuestionsOverview />
        </Modal>
      )}
      {selected && (
        <Modal title={selectedTitle} onClose={() => setSelected(null)} wide>
          {selectedResearchScenario && (
            <>
              <div className="catalog-badges">
                <Badge tone="warn">
                  {t('پژوهشی، اجرای خودکار ندارد', 'Research; no verified automation')}
                </Badge>
              </div>
              <details className="catalog-original-name">
                <summary>{t('نام ثبت‌شده و انتساب', 'Recorded name and attribution')}</summary>
                <p dir="auto">{selectedResearchScenario.name}</p>
                <p dir="auto">{selectedResearchScenario.creator}</p>
                <p>{selectedResearchScenario.recordType}</p>
              </details>
              <ResearchQuestionsPanel scenarioId={selectedResearchScenario.id} />
              <ResearchDossierPanel baselineId={selectedResearchScenario.id} />
              <dl className="catalog-detail-grid">
                {selectedResearchScenario.fields.map((value, i) => (
                  <div key={i}>
                    <dt>{t(...scenarioFields[i])}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <ResearchSources ids={selectedResearchScenario.sourceIds} />
              <section>
                <h3>{t('نقش‌های همین پرونده', 'Roles in this record')}</h3>
                <div className="catalog-detail-roles">
                  {research.roles
                    .filter((r) => r.scenarioId === selectedResearchScenario.id)
                    .map((r) => (
                      <details key={r.id}>
                        <summary>
                          {researchRoleName(r, prefs.language)} · {researchTeamName(r.team, prefs.language)}
                        </summary>
                        {!isMissingResearchValue(r.description) && <p>{r.description}</p>}
                        <Button
                          variant="ghost"
                          onClick={() => setSelected({ type: 'role', personal: false, id: r.id })}
                        >
                          {t('مشاهده تمام جزئیات', 'View full details')}
                        </Button>
                      </details>
                    ))}
                </div>
              </section>
            </>
          )}
          {selectedResearchRole && (
            <>
              <div className="catalog-role-art">
                <RoleGlyph
                  name={`${selectedResearchRole.name} ${selectedResearchRole.english}`}
                  team={selectedResearchRole.team}
                  versionKey={`${selectedResearchRole.scenarioId}:${selectedResearchRole.id}`}
                  size={104}
                />
              </div>
              <Badge tone="warn">
                {t(
                  'نقش پژوهشی؛ تعریف اجرایی کامل نیست',
                  'Research role; not a complete executable definition',
                )}
              </Badge>
              <p>{selectedResearchRole.description}</p>
              <details className="catalog-original-name">
                <summary>{t('نام‌های ثبت‌شده', 'Recorded names')}</summary>
                <p dir="auto">{selectedResearchRole.name}</p>
                <p dir="auto">{selectedResearchRole.english}</p>
              </details>
              <p>
                {t('تیم', 'Team')}: {researchTeamName(selectedResearchRole.team, prefs.language)}
              </p>
              <ResearchQuestionsPanel
                scenarioId={selectedResearchRole.scenarioId}
                roleId={selectedResearchRole.id}
              />
              <dl className="catalog-detail-grid">
                {selectedResearchRole.fields.map((value, i) => (
                  <div key={i}>
                    <dt>{t(...roleFields[i])}</dt>
                    <dd>
                      {i === 8
                        ? resolveRoleGlyph(`${selectedResearchRole.name} ${selectedResearchRole.english}`) ===
                          'card'
                          ? t('نشان عمومی نقش', 'General role emblem')
                          : t('آیکون اختصاصی؛ همراه برنامه', 'Original icon; included with the app')
                        : value}
                    </dd>
                  </div>
                ))}
              </dl>
              <ResearchSources ids={selectedResearchRole.sourceIds} />
            </>
          )}
          {definition && (
            <>
              <div className="catalog-badges">
                <Badge>
                  {selected.project
                    ? t('مرجع تألیفی پروژه', 'Project-authored reference')
                    : t('تعریف شخصی', 'Personal definition')}
                </Badge>
                <DefinitionSupport scenario={definition} />
                <Badge>
                  <bdi>{definition.version}</bdi>
                </Badge>
              </div>
              <p>
                {t(
                  'محاسبه توانایی‌ها، صحت قواعد یا تعادل سناریو را تایید نمی‌کند. مراحل دستی، اثرهای هم‌زمان و قواعد نامشخص به تصمیم گرداننده نیاز دارند.',
                  'Ability calculation does not verify the rules or balance of a scenario. Manual phases, simultaneous effects and unresolved rules need the moderator’s decision.',
                )}
              </p>
              {selected.project && (
                <p className="catalog-notice">
                  {t(
                    'در این سناریوی آموزشی، شب محاسبه می‌شود. رای‌گیری، حذف روز و تایید پایان بازی با گرداننده است.',
                    'This teaching scenario calculates the night. The moderator handles day votes, eliminations and the final result.',
                  )}
                </p>
              )}
              {chosenRole ? (
                <PersonalRole role={chosenRole} scenario={definition} />
              ) : (
                <>
                  <p>{label(definition.description)}</p>
                  <h3>{t('تیم‌ها', 'Teams')}</h3>
                  <p>{definition.teams.map((team) => label(team.name)).join(' · ')}</p>
                  <h3>{t('نقش‌ها', 'Roles')}</h3>
                  {definition.roles.map((role) => (
                    <details key={role.id} className="builder-item">
                      <summary>{label(role.name)}</summary>
                      <PersonalRole role={role} scenario={definition} />
                    </details>
                  ))}
                  <h3>{t('مراحل و ترتیب‌ها', 'Phases and orders')}</h3>
                  {definition.phases.map((p) => (
                    <article className="builder-item" key={p.id}>
                      <h4>{label(p.name)}</h4>
                      <p>
                        {t('بیداری', 'Wake order')}:{' '}
                        {p.wakeOrder
                          .map((id) =>
                            label(definition.roles.find((r) => r.id === id)?.name ?? { fa: id, en: id }),
                          )
                          .join(' · ') || t('تعریف نشده', 'Not specified')}
                      </p>
                      <p>
                        {t('مرحله بعد', 'Next phase')}:{' '}
                        {p.transitions
                          .map((edge) =>
                            label(
                              definition.phases.find((x) => x.id === edge.to)?.name ?? {
                                fa: edge.to,
                                en: edge.to,
                              },
                            ),
                          )
                          .join('، ') || t('پایان مسیر', 'End of path')}
                      </p>
                      <p>
                        {t('روش اجرای مرحله', 'Phase resolution')}:{' '}
                        {
                          {
                            manual: t('دستی', 'Manual'),
                            sequential: t('به ترتیب', 'Sequential'),
                            simultaneous: t('هم‌زمان', 'Simultaneous'),
                          }[p.resolution]
                        }
                      </p>
                      <Badge
                        tone={
                          phaseSupport(definition, p).status === 'sequential-candidate' ? 'accent' : 'warn'
                        }
                      >
                        {phaseSupport(definition, p).status === 'sequential-candidate'
                          ? t('اثرهای این مرحله قابل محاسبه‌اند', 'This phase admits effect calculation')
                          : t('داوری لازم است', 'Ruling required')}
                      </Badge>
                      <p>
                        {t('عنوان عمومی', 'Public title')}:{' '}
                        {p.publicLabel === undefined
                          ? t('عنوان عمومی از نوع مرحله', 'Generic phase-type label')
                          : p.publicLabel === null
                            ? t('بدون عنوان', 'No title')
                            : label(p.publicLabel)}
                      </p>
                    </article>
                  ))}
                  <h3>{t('شرط‌های برد تعریف‌شده', 'Defined win predicates')}</h3>
                  {definition.winRules.length ? (
                    <pre className="catalog-json">{JSON.stringify(definition.winRules, null, 2)}</pre>
                  ) : (
                    <p>
                      {t(
                        'پایان بازی به داوری گرداننده سپرده شده است.',
                        'The moderator determines the ending.',
                      )}
                    </p>
                  )}
                </>
              )}
              <section>
                <h3>
                  {selected.project
                    ? t('منابع تألیف پروژه', 'Project-authored sources')
                    : t('منابع ثبت‌شده توسط کاربر', 'User-supplied sources')}
                </h3>
                {definition.provenance.sources.map((s) => (
                  <article className="catalog-source" key={s.id}>
                    <strong>{s.title}</strong>
                    <p>{s.locator}</p>
                    <p>
                      <bdi>{s.accessedAt}</bdi>
                    </p>
                    {safeLink(s.url) && (
                      <a href={safeLink(s.url)} target="_blank" rel="noopener noreferrer">
                        {t('مشاهده منبع', 'View source')}
                      </a>
                    )}
                  </article>
                ))}
                {!definition.provenance.sources.length && (
                  <p>{t('منبعی ثبت نشده است.', 'No sources recorded.')}</p>
                )}
                <ul>
                  {definition.provenance.unresolved.map((u, i) => (
                    <li key={i}>{u}</li>
                  ))}
                </ul>
              </section>
              <div className="actions">
                <Button
                  icon="edit"
                  onClick={() => navigate(`/builder/${encodeURIComponent(definitionBuilderId)}`)}
                >
                  {selected.project
                    ? t('ساخت کپی شخصی', 'Create personal copy')
                    : t('ساخت نسخه جدید', 'Create a new version')}
                </Button>
                <Button variant="secondary" icon="download" onClick={() => exportOne(definition)}>
                  {t('خروجی فایل', 'Export file')}
                </Button>
                {doc && (
                  <Button
                    variant="danger"
                    icon="trash"
                    onClick={() => {
                      setDeleteId(doc.id);
                      setSelected(null);
                    }}
                  >
                    {t('حذف این نسخه', 'Delete this version')}
                  </Button>
                )}
              </div>
            </>
          )}
        </Modal>
      )}
      {deleteId && (
        <Confirm
          title={t('حذف نسخه از کتابخانه شخصی', 'Delete a personal version')}
          description={t(
            'این نسخه از کتابخانه این فضا حذف می‌شود. بازی‌های موجود نسخه قواعد خود را نگه می‌دارند.',
            'This version will be removed from this workspace library. Existing games retain their embedded rules.',
          )}
          onClose={() => setDeleteId(null)}
          onConfirm={() => void remove()}
          busy={saving}
        />
      )}
    </div>
  );
}

import { useState } from 'react';
import { downloadBlob } from '../../app/utilities';
import { Badge, Button, Field, safeLink } from '../../ui/components';
import { usePrefs } from '../../ui/preferences';
import { researchScenarioName, researchRoleName } from './displayNames';
import { research, scenarioFields, roleFields, type ResearchQuestion, type ResearchGap } from './research';
import {
  latestQuestionReview,
  questionReviewAsOf,
  questionReviews,
  reviewedQuestionSource,
  selectQuestionReviews,
  selectQuestionReviewSources,
  type QuestionReview,
  type QuestionVerificationState,
} from './questionReviews';

const statuses: Record<ResearchQuestion['status'], [string, string]> = {
  resolved: ['پاسخ ثبت شد', 'Answer recorded'],
  open: ['نیازمند پاسخ', 'Needs an answer'],
  conflicting: ['اختلاف منابع', 'Sources disagree'],
  'requires-edition': ['نسخه را مشخص کنید', 'Choose an edition'],
};

const reviewStatuses: Record<QuestionVerificationState, [string, string]> = {
  verified: ['پاسخ مستند در این نسخه', 'Sourced answer for this profile'],
  partial: ['پاسخ جزئی', 'Partial answer'],
  unresolved: ['هنوز روشن نیست', 'Still unresolved'],
  'version-dependent': ['وابسته به نسخه', 'Edition dependent'],
};

export function downloadResearchReview(scenarioId?: string) {
  const scenarios = research.scenarios.filter((scenario) => !scenarioId || scenario.id === scenarioId);
  const roles = research.roles.filter((role) => !scenarioId || role.scenarioId === scenarioId);
  const questions = research.questions.filter(
    (question) => !scenarioId || question.scenarioId === scenarioId,
  );
  const aliases = Object.fromEntries(
    Object.entries(research.scenarioAliases).filter(
      ([, alias]) => !scenarioId || alias.replacementId === scenarioId,
    ),
  );
  const sourceIds = new Set([
    ...scenarios.flatMap((scenario) => scenario.sourceIds),
    ...roles.flatMap((role) => role.sourceIds),
    ...questions.flatMap((question) => question.sourceIds),
    ...Object.values(aliases).map((alias) => alias.sourceId),
  ]);
  const latestReviews = selectQuestionReviews(scenarioId);
  const review = {
    format: 'mafia-research-review',
    version: 1,
    asOf: research.asOf,
    reviewAsOf: questionReviewAsOf,
    purpose: 'Research questions and source evidence. This is not an executable scenario package.',
    questions,
    latestReviews,
    reviewSources: selectQuestionReviewSources(latestReviews),
    fieldGaps: research.researchAudit.gaps.filter((gap) => !scenarioId || gap.scenarioId === scenarioId),
    auditMethod: research.researchAudit.method,
    scenarios,
    roles,
    sources: research.sources.filter((source) => sourceIds.has(source.id)),
    searchLog: research.researchSearchLog.filter(
      (entry) => !scenarioId || entry.scenarioIds.includes(scenarioId),
    ),
    aliases,
  };
  downloadBlob(
    new Blob([JSON.stringify(review, null, 2)], { type: 'application/json' }),
    `mafia-research-${scenarioId ?? 'all'}-${questionReviewAsOf}.json`,
  );
}

function ReviewAnswer({ review }: { review: QuestionReview }) {
  const { t } = usePrefs();
  return (
    <div className="question-review">
      <div className="catalog-badges">
        <Badge tone={review.verificationState === 'verified' ? 'accent' : 'warn'}>
          {t(...reviewStatuses[review.verificationState])}
        </Badge>
        <span className="catalog-meta">
          {t('بازبینی', 'Reviewed')} <time dateTime={review.reviewedAt}>{review.reviewedAt}</time>
        </span>
      </div>
      <p dir="auto">{review.answerFa}</p>
      <p className="catalog-meta">
        <strong>{t('نسخه یا پروفایل:', 'Edition or profile:')}</strong> <bdi>{review.ruleProfile}</bdi>
      </p>
      <p className="question-next-step" dir="auto">
        <strong>{t('برای تعیین تکلیف:', 'To resolve:')}</strong> {review.remainingFa}
      </p>
      {review.evidence.length === 0 && (
        <p className="field-hint">
          {t('شاهد مستقیم کافی پیدا نشده است.', 'Sufficient direct evidence has not been found.')}
        </p>
      )}
      <ul>
        {review.evidence.map((evidence, index) => {
          const source = reviewedQuestionSource(evidence.sourceId);
          const href = source && safeLink(source.url);
          return (
            <li key={`${evidence.sourceId}:${index}`}>
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" dir="auto">
                  {source.title}
                </a>
              ) : (
                <span dir="auto">{source?.title ?? evidence.originalSourceId}</span>
              )}
              <p className="catalog-meta" dir="auto">
                <strong>{t('محل شاهد:', 'Source location:')}</strong> <bdi>{evidence.locator}</bdi>
                {' · '}
                {t('دسترسی', 'Accessed')} <bdi>{evidence.accessedAt}</bdi>
              </p>
              {source && (
                <p className="field-hint" dir="auto">
                  {source.reviewedScope} {source.limits}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function OriginalAnswer({
  question,
  includeQuestion = false,
}: {
  question: ResearchQuestion;
  includeQuestion?: boolean;
}) {
  const { t } = usePrefs();
  return (
    <>
      <div className="catalog-badges">
        <Badge tone={question.status === 'resolved' ? 'accent' : 'warn'}>
          {t(...statuses[question.status])}
        </Badge>
      </div>
      {includeQuestion && (
        <p dir="auto">
          <strong>{question.questionFa}</strong>
        </p>
      )}
      <p dir="auto">
        {question.answerFa || t('پاسخ مستند کافی پیدا نشده است.', 'Sufficient evidence has not been found.')}
      </p>
      {question.status !== 'resolved' && (
        <p className="question-next-step" dir="auto">
          <strong>{t('برای تعیین تکلیف:', 'To resolve:')}</strong> {question.neededEvidence}
        </p>
      )}
      <div className="question-sources">
        <bdi className="catalog-meta">{question.id}</bdi>
        {question.sourceIds.map((id) => {
          const source = research.sources.find((item) => item.id === id);
          const href = source && safeLink(source.url);
          return href ? (
            <a key={id} href={href} target="_blank" rel="noopener noreferrer" title={source.title}>
              <bdi>{id}</bdi>
            </a>
          ) : (
            <span key={id} title={source?.title}>
              <bdi>{id}</bdi>
            </span>
          );
        })}
      </div>
    </>
  );
}

function QuestionHistory({ question }: { question: ResearchQuestion }) {
  const { t } = usePrefs();
  const [expanded, setExpanded] = useState(false);
  return (
    <details
      className="question-history"
      open={expanded}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>
        {t('ثبت پیشین:', 'Previous record:')} {t(...statuses[question.status])}
      </summary>
      {expanded && <OriginalAnswer question={question} includeQuestion />}
    </details>
  );
}

function Question({ question }: { question: ResearchQuestion }) {
  const { t, n } = usePrefs();
  const review = latestQuestionReview(question.id, question.scenarioId);
  return (
    <article className="research-question">
      {question.priority === 'P0' && <Badge>{t('موثر بر نتیجه بازی', 'Affects the outcome')}</Badge>}
      <h4 dir="auto">
        {review && <>{n(review.number)}. </>}
        {review?.questionFa ?? question.questionFa}
      </h4>
      {review ? (
        <>
          <ReviewAnswer review={review} />
          <QuestionHistory question={question} />
        </>
      ) : (
        <OriginalAnswer question={question} />
      )}
    </article>
  );
}

function Gap({ gap }: { gap: ResearchGap }) {
  const { t, prefs } = usePrefs();
  const scenario = research.scenarios.find((record) => record.id === gap.recordId);
  const role = research.roles.find((record) => record.id === gap.recordId);
  const record = scenario ?? role;
  if (!record) return null;
  const title =
    typeof gap.field === 'number'
      ? t(...(gap.kind === 'scenario' ? scenarioFields : roleFields)[gap.field])
      : {
          creator: t('انتساب سازنده', 'Creator attribution'),
          description: t('شرح نقش', 'Role description'),
          team: t('تیم', 'Team'),
        }[gap.field];
  const value =
    typeof gap.field === 'number'
      ? record.fields[gap.field]
      : gap.field === 'creator'
        ? scenario?.creator
        : gap.field === 'description'
          ? role?.description
          : role?.team;
  return (
    <li>
      <strong>
        {role ? `${researchRoleName(role, prefs.language)}، ` : ''}
        {title}
      </strong>
      <p dir="auto">{value}</p>
    </li>
  );
}

export function ResearchQuestionsPanel({
  scenarioId,
  roleId,
  defaultOpen = false,
}: {
  scenarioId: string;
  roleId?: string;
  defaultOpen?: boolean;
}) {
  const { t, n } = usePrefs();
  const [expanded, setExpanded] = useState(defaultOpen);
  const [answersExpanded, setAnswersExpanded] = useState(false);
  const [gapsExpanded, setGapsExpanded] = useState(false);
  const questions = research.questions.filter((question) => question.scenarioId === scenarioId);
  const open = questions.filter((question) => question.status !== 'resolved');
  const resolved = questions.filter((question) => question.status === 'resolved');
  const gaps = research.researchAudit.gaps.filter(
    (gap) => gap.scenarioId === scenarioId && (!roleId || gap.recordId === roleId),
  );
  return (
    <details
      className="builder-section research-questions"
      open={expanded}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>
        <span>{t('پرسش‌ها و اختلاف‌های قواعد', 'Rule questions and disagreements')}</span>
        <span className="catalog-meta">
          {n(questions.length)} {t('پرسش', 'questions')}
          {gaps.length > 0 && (
            <>
              {' '}
              · {n(gaps.length)} {t('بخش نیازمند تکمیل', 'details to review')}
            </>
          )}
        </span>
      </summary>
      {expanded && (
        <div>
          <p className="field-hint">
            {t(
              'بخش‌های دارای اختلاف هنوز قانون قطعی بازی نیستند.',
              'Disputed details are not settled rules.',
            )}
          </p>
          <Button variant="secondary" icon="download" onClick={() => downloadResearchReview(scenarioId)}>
            {t('دریافت پرسش‌ها و منابع', 'Download questions and sources')}
          </Button>
          {open.map((question) => (
            <Question key={question.id} question={question} />
          ))}
          {resolved.length > 0 && (
            <details
              className="question-answers"
              open={answersExpanded}
              onToggle={(event) => setAnswersExpanded(event.currentTarget.open)}
            >
              <summary>
                {t('پاسخ‌های ثبت‌شده پیشین', 'Previously recorded answers')} ({n(resolved.length)})
              </summary>
              {answersExpanded &&
                resolved.map((question) => <Question key={question.id} question={question} />)}
            </details>
          )}
          {gaps.length > 0 && (
            <details
              className="question-gaps"
              open={gapsExpanded}
              onToggle={(event) => setGapsExpanded(event.currentTarget.open)}
            >
              <summary>
                {t('جزئیات نیازمند تکمیل', 'Details still requiring review')} ({n(gaps.length)})
              </summary>
              {gapsExpanded && (
                <>
                  <p className="field-hint">
                    {t(
                      'این جزئیات ناقص یا مبهم ممکن است به همان پرسش‌های بالا مربوط باشند.',
                      'These missing or unclear details may relate to the questions above.',
                    )}
                  </p>
                  <ul className="research-gap-list">
                    {gaps.map((gap) => (
                      <Gap key={gap.id} gap={gap} />
                    ))}
                  </ul>
                </>
              )}
            </details>
          )}
        </div>
      )}
    </details>
  );
}

function SharedQuestionReviews() {
  const { t, n } = usePrefs();
  const [expanded, setExpanded] = useState(false);
  const reviews = questionReviews.filter((review) => !review.scenarioId);
  return (
    <details
      className="builder-section research-questions"
      open={expanded}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>
        {t('پرسش‌های مشترک و داده محلی', 'Shared questions and local data')} ({n(reviews.length)})
      </summary>
      {expanded &&
        reviews.map((review) => (
          <article className="research-question" key={review.number}>
            <h4 dir="auto">
              {n(review.number)}. {review.questionFa}
            </h4>
            <ReviewAnswer review={review} />
          </article>
        ))}
    </details>
  );
}

export function ResearchQuestionsOverview() {
  const { t, n, prefs } = usePrefs();
  const [scenarioId, setScenarioId] = useState('all');
  const scenarios = research.scenarios.filter(
    (scenario) => scenarioId === 'all' || scenario.id === scenarioId,
  );
  return (
    <section className="research-overview">
      <p>
        {t(
          `${n(questionReviews.length)} پرسش با پاسخ و حدود شواهد در دسترس است.`,
          `${n(questionReviews.length)} questions include findings and evidence limits.`,
        )}
      </p>
      <p className="field-hint">
        {t(
          'متن قواعد آفلاین در دسترس است؛ باز کردن پیوند منابع به اینترنت نیاز دارد.',
          'Rule text is available offline; source links need an internet connection.',
        )}
      </p>
      <div className="actions">
        <Button variant="secondary" icon="download" onClick={() => downloadResearchReview()}>
          {t('دریافت فهرست کامل', 'Download the complete review')}
        </Button>
      </div>
      <Field label={t('سناریو', 'Scenario')}>
        <select value={scenarioId} onChange={(event) => setScenarioId(event.target.value)}>
          <option value="all">{t('همه سناریوها', 'All scenarios')}</option>
          {research.scenarios.map((scenario) => (
            <option key={scenario.id} value={scenario.id}>
              {researchScenarioName(scenario, prefs.language)}
            </option>
          ))}
        </select>
      </Field>
      {scenarioId === 'all' && <SharedQuestionReviews />}
      {scenarios.map((scenario) => (
        <section className="research-scenario-review" key={`${scenario.id}:${scenarioId}`}>
          <h3>{researchScenarioName(scenario, prefs.language)}</h3>
          <ResearchQuestionsPanel scenarioId={scenario.id} defaultOpen={scenarioId !== 'all'} />
        </section>
      ))}
    </section>
  );
}

import onuw from '../../../research/dossiers/onuww-base.json';
import ayaw from '../../../research/dossiers/ayaw-looney-base.json';
import dadestan from '../../../research/dossiers/dadestan-club-lahijan.json';
import { downloadBlob } from '../../app/utilities';
import { Badge, Button, safeLink } from '../../ui/components';
import { usePrefs } from '../../ui/preferences';
import { researchPunctuation } from './punctuation';
import { research } from './research';

interface Evidence {
  sourceId: string;
  page?: number | null;
  locator: string;
}
interface DossierField {
  fieldNumber: number;
  fieldKey: string;
  titleFa: string;
  status: string;
  [key: string]: unknown;
}
interface Dossier {
  dossierId: string;
  scenarioIdBaseline: string;
  scenarioName: string;
  lastUpdatedAt: string;
  editionDate: string | null;
  editionDateReason: string;
  twentyFields: DossierField[];
  rules: { ruleId: string; statementFa: string; status: string; evidence: Evidence[] }[];
  openIssues: {
    issueId: string;
    priority: string;
    questionFa: string;
    status: string;
    neededEvidence: string;
    releaseHandling: string;
  }[];
  sources: {
    sourceId: string;
    title: string;
    url: string;
    accessedAt: string;
    accessType: string;
    publicationDate: string | null;
    publicationDateStatus?: string;
    verified?: boolean;
    sha256?: string;
    readCoverage?: unknown;
  }[];
  accessAudit: Record<string, unknown>;
}
const dossiers: readonly Dossier[] = researchPunctuation([onuw, ayaw, dadestan]);
export const hasResearchDossier = (baselineId: string) =>
  dossiers.some((d) => d.scenarioIdBaseline === baselineId);

const labels: Record<string, [string, string]> = {
  data: ['داده ثبت‌شده', 'Recorded data'],
  ruleIds: ['قواعد مرتبط', 'Related rules'],
  roleIds: ['شناسه نقش‌ها', 'Role IDs'],
  sourceIds: ['منابع', 'Sources'],
  openIssueIds: ['پرسش‌های باز', 'Open questions'],
  conflictIds: ['اختلاف‌ها', 'Conflicts'],
  exampleIds: ['نمونه‌ها', 'Examples'],
  noteFa: ['یادداشت پژوهش', 'Research note'],
  inferenceFa: ['استنباط پژوهشگر', 'Research inference'],
  evidence: ['محل شاهد', 'Evidence locator'],
  scope: ['دامنه', 'Scope'],
  excluded: ['خارج از دامنه', 'Excluded'],
  nameEn: ['نام انگلیسی', 'English name'],
  nameFaEditorial: ['نام فارسی کاری', 'Editorial Persian name'],
  faNamesAreOfficial: ['نام‌های فارسی رسمی‌اند', 'Official Persian names'],
  faNameIsOfficial: ['نام فارسی رسمی است', 'Official Persian name'],
  abbreviation: ['نام کوتاه', 'Abbreviation'],
  designers: ['طراحان', 'Designers'],
  publisher: ['ناشر', 'Publisher'],
  name: ['نام', 'Name'],
  id: ['شناسه', 'ID'],
  status: ['وضعیت', 'Status'],
  sourceId: ['شناسه منبع', 'Source ID'],
  page: ['صفحه PDF', 'PDF page'],
  locator: ['محل در منبع', 'Source locator'],
  rules: ['قواعد', 'Rules'],
  players: ['بازیکنان', 'Players'],
  cards: ['کارت‌ها', 'Cards'],
  centerCards: ['کارت‌های مرکز', 'Center cards'],
  starterPresets: ['ترکیب‌های شروع', 'Starter presets'],
  physicalCardCount: ['تعداد کارت فیزیکی', 'Physical card count'],
  physicalCardTotal: ['تعداد کارت فیزیکی', 'Physical card total'],
  distinctRoleTypes: ['نوع نقش', 'Distinct role types'],
  officialEditionNumber: ['شماره رسمی ویرایش', 'Official edition number'],
  frozenEvidenceVersion: ['نسخه شاهد تثبیت‌شده', 'Pinned evidence version'],
  frozenVersion: ['نسخه تثبیت‌شده', 'Pinned version'],
  optionalProfiles: ['گزینه‌های جداگانه', 'Separate options'],
  printedHeadcount: ['بازه چاپ‌شده', 'Printed count range'],
  min: ['کمینه', 'Minimum'],
  max: ['بیشینه', 'Maximum'],
  moderatorIncludedExplicitly: ['شمارش گرداننده صریح است', 'Moderator inclusion explicit'],
  coreCardFormula: ['فرمول کارت‌های هسته', 'Core card formula'],
  compositionFormulaIsEditorialArithmetic: ['فرمول، محاسبه پژوهشگر است', 'Formula is editorial arithmetic'],
  standardPresetTablePublished: ['جدول رسمی ترکیب منتشر شده', 'Published preset table'],
  reasonFa: ['دلیل', 'Reason'],
  estimate: ['برآورد', 'Estimate'],
  supportNow: ['وضعیت پشتیبانی فعلی', 'Current support'],
  currentResearchLevel: ['سطح پژوهش فعلی', 'Current research level'],
  runtimeScenarioDefinitionCreated: ['تعریف اجرایی ساخته شده', 'Runtime definition created'],
  automatedPhasesTested: ['مرحله خودکار آزموده شده', 'Automated phases tested'],
  goldenTestsExecuted: ['Golden Test اجرا شده', 'Golden Tests executed'],
  blockedBy: ['موانع', 'Blockers'],
  basisRuleIds: ['مبنای قواعد', 'Rule basis'],
  moderatorEntryId: ['مدخل گرداننده', 'Moderator entry'],
  officialFixedPresetsFor6To10Found: [
    'ترکیب ثابت رسمی برای ۶ تا ۱۰ یافت شده',
    'Official fixed presets for 6–10 found',
  ],
  arbitraryPlatformCounts: ['مرز تعداد عمومی پلتفرم', 'Platform count boundary'],
  notAnOriginalAndrewLooneyGame: ['بازی ابتکاری Andrew Looney نیست', 'Not an original Andrew Looney game'],
  werewolfThemeAttribution: ['انتساب تم گرگینه', 'Werewolf theme attribution'],
  cardArtAttribution: ['انتساب تصویر کارت', 'Card art attribution'],
  historicalPublisherName: ['نام تاریخی ناشر', 'Historical publisher name'],
  optionalThirdWolfThreshold: ['مرز گزینه گرگ سوم', 'Optional third-wolf threshold'],
  groupGreaterThan: ['گروه بیشتر از', 'Group greater than'],
  directlyObserved: ['شاهد مستقیم دیده شده', 'Directly observed'],
  faNamesAreTranslations: ['نام‌ها ترجمه کاری‌اند', 'Names are editorial translations'],
  scopeUse: ['کاربرد این منبع', 'Source scope'],
  wakeOrderRuleIds: ['قواعد ترتیب بیداری', 'Wake-order rules'],
  effectOrderRuleIds: ['قواعد ترتیب اثر', 'Effect-order rules'],
  sourceRead: ['منبع خوانده شده', 'Source read'],
  manualDecisionRequired: ['تصمیم دستی لازم', 'Manual decision required'],
};

function ReadableValue({ value }: { value: unknown }) {
  const { t, n } = usePrefs();
  if (value === null) return <span>{t('نامعلوم / مشخص نشده', 'Unknown / unspecified')}</span>;
  if (typeof value === 'boolean') return <span>{value ? t('بله', 'Yes') : t('خیر', 'No')}</span>;
  if (typeof value === 'number') return <span>{n(value)}</span>;
  if (typeof value === 'string') return <span dir="auto">{value}</span>;
  if (Array.isArray(value))
    return value.length ? (
      <ul>
        {value.map((v, i) => (
          <li key={i}>
            <ReadableValue value={v} />
          </li>
        ))}
      </ul>
    ) : (
      <span>{t('موردی ثبت نشده', 'None recorded')}</span>
    );
  if (value && typeof value === 'object')
    return (
      <dl className="dossier-values">
        {Object.entries(value).map(([key, v]) => (
          <div key={key}>
            <dt>
              {labels[key] ? t(...labels[key]) : key.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ')}
            </dt>
            <dd>
              <ReadableValue value={v} />
            </dd>
          </div>
        ))}
      </dl>
    );
  return null;
}

/** Supplemental research is displayed alongside the immutable baseline. It is
 * never converted into a playable scenario or an authority badge by this view. */
export function ResearchDossierPanel({ baselineId }: { baselineId: string }) {
  const { t, n } = usePrefs();
  const dossier = dossiers.find((d) => d.scenarioIdBaseline === baselineId);
  if (!dossier) return null;
  const pageCount = Number(
    dossier.accessAudit.primaryPdfPagesVisuallyRead ?? dossier.accessAudit.pdfPagesVisuallyRead ?? 0,
  );
  const textCount = Number(
    dossier.accessAudit.primaryPdfTextCharactersExtracted ?? dossier.accessAudit.extractedTextCharacters ?? 0,
  );
  const userTranscription = dossier.accessAudit.kind === 'user-provided-carousel-transcription';
  const sourceById = new Map(dossier.sources.map((s) => [s.sourceId, s]));
  const download = () =>
    downloadBlob(
      new Blob(
        [
          JSON.stringify(
            {
              ...dossier,
              currentReviewDate: research.asOf,
              currentReviewQuestions: research.questions.filter(
                (question) => question.scenarioId === baselineId,
              ),
              openIssuesAreOriginalDossierSnapshot: true,
            },
            null,
            2,
          ),
        ],
        { type: 'application/json' },
      ),
      `${dossier.dossierId}-research.json`,
    );
  return (
    <details className="builder-section dossier-panel">
      <summary>
        {t(
          'پرونده پژوهشی تکمیلی؛ قواعد و پرسش‌های نسخه',
          'Supplemental research; version rules and open questions',
        )}
      </summary>
      <div>
        <h3 dir="auto">{dossier.scenarioName}</h3>
        <Badge tone="warn">
          {userTranscription
            ? t(
                'رونویسی کاربر؛ قواعد جزئی، بدون اجرای خودکار',
                'User transcription; partial rules, no automation',
              )
            : t(
                'پیش‌نویس راهنمای مستند؛ اجرای خودکار تایید نشده',
                'Sourced guide draft; automation unverified',
              )}
        </Badge>
        <p>
          {t(
            'این پرونده، شرح شواهد ثبت‌شده در زمان بازبینی خود است. نتیجه جست‌وجوی تازه و اختلاف نسخه‌ها در بخش پرسش‌ها و جزئیات سناریو آمده است. خواندن منبع به معنی تایید اجرای خودکار نیست.',
            'This dossier describes evidence recorded at its review date. New findings and edition differences appear in the questions and scenario details. Reading a source does not certify automated execution.',
          )}
        </p>
        <p>
          {t('آخرین بازبینی پرونده', 'Last dossier review')}: <bdi>{dossier.lastUpdatedAt}</bdi>
          {!userTranscription && (
            <>
              {' '}
              · {n(pageCount)} {t('صفحه PDF دیده‌شده', 'PDF pages viewed')} · {n(textCount)}{' '}
              {t('کاراکتر متن استخراج‌شده', 'extracted text characters')}
            </>
          )}
        </p>
        <p>
          {userTranscription
            ? t(
                'منبع این پرونده متن ارائه‌شده از تصاویر است. اصل تصاویر، پیوند انتشار، تاریخ و نسخه رسمی در اختیار نیست؛ انتساب CLUB LAHIJAN همان نام درج‌شده در متن است.',
                'This dossier uses a user-supplied image transcription. The original images, publication link, date and official edition were not supplied; CLUB LAHIJAN is the branding in that text.',
              )
            : t(
                'ویدیو یا رونوشت ویدیو برای این پرونده بررسی نشده است. تاریخ ویرایش رسمی منابع ممکن است نامعلوم باشد؛ شناسه فایل، جای تاریخ ویرایش را نمی‌گیرد.',
                'No video or video transcript was reviewed for this dossier. Official source revision dates may be unknown; a file identifier does not establish a revision date.',
              )}
        </p>
        <p dir="auto">{dossier.editionDateReason}</p>
        <Button type="button" variant="secondary" icon="download" onClick={download}>
          {t('دریافت پرونده پژوهش (JSON)', 'Download research dossier (JSON)')}
        </Button>
        <p className="field-hint">
          {t(
            'این خروجی مستند پژوهشی است؛ فایل واردکردن سناریوی اجرایی نیست. PDF، تصویر یا گویندگی ناشر در آن بازنشر نشده است.',
            'This is research documentation, not an executable scenario import. It does not redistribute publisher PDFs, artwork or narration.',
          )}
        </p>
        <h3>{t('خلاصه قواعد با شاهد مشخص', 'Rule summaries with evidence')}</h3>
        {dossier.rules.map((rule) => (
          <article className="catalog-source" id={`${dossier.dossierId}-${rule.ruleId}`} key={rule.ruleId}>
            <h4>
              <bdi>{rule.ruleId}</bdi>
            </h4>
            <p dir="auto">{rule.statementFa}</p>
            {rule.status === 'explicit_optional_recommendation' && (
              <Badge>
                {t('توصیه اختیاری؛ جدا از هسته', 'Optional recommendation; separate from the core')}
              </Badge>
            )}
            {rule.status.includes('editorial') && (
              <Badge tone="warn">
                {t(
                  'انتخاب تفسیری پژوهشگر؛ حکم تازه ناشر نیست',
                  'Editorial interpretation; not a new publisher ruling',
                )}
              </Badge>
            )}
            <ul>
              {rule.evidence.map((e, i) => {
                const source = sourceById.get(e.sourceId);
                const href = source ? safeLink(source.url) : undefined;
                return (
                  <li key={i}>
                    <bdi>{e.sourceId}</bdi>
                    {e.page != null && (
                      <>
                        {' '}
                        · {t('صفحه', 'page')} {n(e.page)}
                      </>
                    )}{' '}
                    · <span dir="auto">{e.locator}</span>
                    {href && (
                      <>
                        {' '}
                        ·{' '}
                        <a href={href} target="_blank" rel="noopener noreferrer">
                          {t('منبع آنلاین', 'Online source')}
                        </a>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </article>
        ))}
        <h3>{t('۲۰ بخش پرونده', 'The 20 dossier fields')}</h3>
        {dossier.twentyFields.map((field) => (
          <details className="builder-item" key={field.fieldNumber}>
            <summary>
              {n(field.fieldNumber)} · {field.titleFa}
            </summary>
            {Object.entries(field)
              .filter(([key]) => !['fieldNumber', 'fieldKey', 'titleFa', 'status'].includes(key))
              .map(([key, value]) => (
                <section key={key}>
                  <h4>{labels[key] ? t(...labels[key]) : key.replace(/([a-z])([A-Z])/g, '$1 $2')}</h4>
                  <ReadableValue value={value} />
                </section>
              ))}
          </details>
        ))}
        <p className="catalog-notice">
          {t(
            'پرسش‌های به‌روز این پرونده و نتیجه جست‌وجوی منابع تازه در بخش «پرسش‌ها و اختلاف‌های قواعد» نمایش داده می‌شوند.',
            'Current questions and findings from newly reviewed sources are shown in Rule questions and disagreements.',
          )}
        </p>
        <h3>{t('ثبت منابع پرونده', 'Dossier sources')}</h3>
        {dossier.sources.map((source) => {
          const href = safeLink(source.url);
          return (
            <article className="catalog-source" key={source.sourceId}>
              <h4>
                <bdi>{source.sourceId}</bdi> · <span dir="auto">{source.title}</span>
              </h4>
              <p>
                {t('دسترسی', 'Access')}: <bdi>{source.accessedAt}</bdi> ·{' '}
                {t('تاریخ ثبت‌شده یا ادعاشده منبع', 'Recorded or claimed source date')}:{' '}
                <bdi>{source.publicationDate ?? t('نامعلوم', 'Unknown')}</bdi>
              </p>
              <p dir="auto">{source.accessType}</p>
              {source.publicationDateStatus && <p dir="auto">{source.publicationDateStatus}</p>}
              {source.verified === false && (
                <Badge tone="warn">
                  {t('این شاهد مستقیماً تایید نشده', 'This evidence is not directly verified')}
                </Badge>
              )}
              {source.sha256 && (
                <p className="dossier-hash">
                  SHA256: <bdi>{source.sha256}</bdi>
                </p>
              )}
              {href && (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {t('باز کردن منبع آنلاین', 'Open online source')}
                </a>
              )}
            </article>
          );
        })}
      </div>
    </details>
  );
}

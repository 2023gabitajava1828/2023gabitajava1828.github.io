import data from '../../data/research.generated.json';
export interface ResearchScenario {
  id: string;
  recordType: string;
  name: string;
  creator: string;
  fields: string[];
  sourceIds: string[];
  url: string;
  support: 'research';
}
export interface ResearchRole {
  id: string;
  scenarioId: string;
  name: string;
  english: string;
  team: string;
  description: string;
  fields: string[];
  sourceIds: string[];
  url: string;
  support: 'research';
}
export interface ResearchQuestion {
  id: string;
  scenarioId: string;
  topic: string;
  priority: 'P0' | 'P1' | 'P2';
  status: 'resolved' | 'open' | 'conflicting' | 'requires-edition';
  questionFa: string;
  answerFa: string;
  sourceIds: string[];
  evidenceUrls: string[];
  neededEvidence: string;
}
export interface ResearchGap {
  id: string;
  scenarioId: string;
  recordId: string;
  kind: 'scenario' | 'role';
  field: number | 'creator' | 'description' | 'team';
  category: 'rule' | 'provenance' | 'documentation';
  status: 'missing' | 'partial';
}
interface ResearchCatalog {
  version: number;
  asOf: string;
  scenarios: ResearchScenario[];
  roles: ResearchRole[];
  sources: {
    id: string;
    title: string;
    publisher: string;
    url: string;
    sourceDate: string;
    accessedAt: string;
    access: string;
    relationship: string;
    limits: string;
  }[];
  questions: ResearchQuestion[];
  researchAudit: { method: string; scenariosReviewed: string[]; gaps: ResearchGap[] };
  scenarioAliases: Record<string, { replacementId: string; sourceId: string; reason: string }>;
  researchSearchLog: {
    scenarioIds: string[];
    queries: string[];
    urls: string[];
    access: string;
    conclusion: string;
  }[];
}
export const research = data as ResearchCatalog;
export const isMissingResearchValue = (value: string) =>
  !value.trim() || /^نامشخص[\s،,:;\u2014-]*استخراج نشده[.\s]*$/.test(value);
export const normalizeSearch = (value: string) =>
  value
    .toLocaleLowerCase()
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u200f\u200e]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
export const matchesSearch = (query: string, ...values: string[]) =>
  normalizeSearch(values.join(' ')).includes(normalizeSearch(query));
export const scenarioFields: [string, string][] = [
  ['منابع و تاریخ‌ها', 'Sources and dates'],
  ['نسخه‌ها و اختلاف‌ها', 'Versions and differences'],
  ['تعداد و ترکیب', 'Player counts and composition'],
  ['نقش‌ها', 'Roles'],
  ['تکرار و محدودیت نقش', 'Role repetition and limits'],
  ['شروع و معارفه', 'Opening and introduction'],
  ['ترتیب بیداری', 'Wake order'],
  ['ترتیب اثرها', 'Effect order'],
  ['صحبت و رأی', 'Speech and voting'],
  ['نصاب و تساوی', 'Thresholds and ties'],
  ['محدودیت توانایی', 'Ability limits'],
  ['تعامل‌ها', 'Interactions'],
  ['شرایط برد', 'Win conditions'],
  ['استثناها', 'Exceptions'],
  ['اختلاف‌های باز', 'Unresolved conflicts'],
  ['پیچیدگی', 'Complexity'],
  ['پشتیبانی موتور', 'Engine support'],
  ['مثال دور', 'Round examples'],
  ['دامنه پژوهش', 'Research scope'],
  ['شواهد آزمون', 'Test evidence'],
];
export const roleFields: [string, string][] = [
  ['زمان فعال شدن', 'Timing'],
  ['تعداد استفاده', 'Uses'],
  ['هدف‌های مجاز', 'Allowed targets'],
  ['تعامل‌ها', 'Interactions'],
  ['برد اختصاصی', 'Individual win'],
  ['ترتیب بیداری', 'Wake order'],
  ['ترتیب اثر', 'Effect order'],
  ['سطح شاهد', 'Evidence level'],
  ['دارایی گرافیکی', 'Graphic asset'],
  ['آزمون', 'Tests'],
];

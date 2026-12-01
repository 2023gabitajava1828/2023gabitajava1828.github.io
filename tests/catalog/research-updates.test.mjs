import { describe, expect, it } from 'vitest';
import { applyResearchUpdates, displayPunctuation } from '../../scripts/research-updates.mjs';
import { auditResearch, renderResearchQuestionsMarkdown } from '../../scripts/research-audit.mjs';

const source = (id) => ({
  id,
  title: id,
  publisher: 'Publisher',
  url: '',
  sourceDate: 'unknown',
  accessedAt: '2026-11-23',
  access: 'text',
  relationship: 'source',
  limits: 'edition only',
});
const base = () => ({
  asOf: '2026-11-23',
  sources: [source('S1')],
  scenarios: ['dadestan', 'old-name'].map((id) => ({
    id,
    name: id,
    creator: 'Unknown',
    recordType: 'research',
    url: '',
    fields: Array(20).fill('Known in source S1'),
    sourceIds: ['S1'],
    support: 'research',
  })),
  roles: [
    {
      id: 'guardian',
      scenarioId: 'dadestan',
      name: 'پناه‌بان',
      english: 'Guardian',
      team: 'town',
      description: 'Known in source S1',
      fields: Array(10).fill('Known in source S1'),
      sourceIds: ['S1'],
      support: 'research',
    },
  ],
});
const update = (extra = {}) => ({
  format: 'mafia-research-update',
  version: 1,
  sources: [],
  scenarioPatches: [],
  rolePatches: [],
  questions: [],
  searchLog: [],
  ...extra,
});

describe('reviewed research reconciliation', () => {
  it('keeps the frozen input immutable while resolving a duplicate name and preserving its role', () => {
    const original = base();
    const before = structuredClone(original);
    const next = applyResearchUpdates(original, [
      update({
        sources: [source('USER')],
        scenarioPatches: [
          { id: 'dadestan', fields: { 18: 'Identity confirmed by the user.' }, sourceIds: ['S1', 'USER'] },
        ],
        retireScenarios: [
          { id: 'old-name', replacementId: 'dadestan', sourceId: 'USER', reason: 'Same intended scenario' },
        ],
      }),
    ]);
    expect(original).toEqual(before);
    expect(next.scenarios.map((record) => record.id)).toEqual(['dadestan']);
    expect(next.roles[0].id).toBe('guardian');
    expect(next.scenarioAliases['old-name']).toMatchObject({ replacementId: 'dadestan', sourceId: 'USER' });
    expect(next.scenarios[0].support).toBe('research');
  });

  it.each([
    [{ id: 'missing', fields: { 0: 'text' }, sourceIds: ['S1'] }, /Unknown/],
    [{ id: 'dadestan', fields: { 20: 'text' }, sourceIds: ['S1'] }, /Invalid research field/],
    [{ id: 'dadestan', fields: { '-1': 'text' }, sourceIds: ['S1'] }, /Invalid research field/],
    [{ id: 'dadestan', fields: { 0: '' }, sourceIds: ['S1'] }, /Invalid research field/],
    [{ id: 'dadestan', fields: { 0: 'text' }, sourceIds: ['MISSING'] }, /Missing or unresolved/],
    [{ id: 'dadestan', fields: { 0: 'text' }, sourceIds: [], support: 'automatic' }, /Forbidden/],
  ])('rejects an unsafe or unsupported patch before producing a catalog', (patch, expected) => {
    const original = base();
    const before = structuredClone(original);
    expect(() => applyResearchUpdates(original, [update({ scenarioPatches: [patch] })])).toThrow(expected);
    expect(original).toEqual(before);
  });

  it('does not silently orphan a role when retiring a scenario', () => {
    expect(() =>
      applyResearchUpdates(base(), [
        update({
          retireScenarios: [{ id: 'dadestan', replacementId: 'old-name', sourceId: 'S1', reason: 'mistake' }],
        }),
      ]),
    ).toThrow(/role migration/);
  });

  it('requires question evidence to resolve and prohibits unsupported status promotion', () => {
    const question = {
      id: 'Q1',
      scenarioId: 'dadestan',
      priority: 'P0',
      status: 'resolved',
      questionFa: 'Question?',
      answerFa: 'Answer',
      neededEvidence: 'Source S1',
      sourceIds: ['MISSING'],
    };
    expect(() => applyResearchUpdates(base(), [update({ questions: [question] })])).toThrow(
      /Unresolved question source/,
    );
    expect(() =>
      applyResearchUpdates(base(), [
        update({ questions: [{ ...question, sourceIds: ['S1'], status: 'automatic' }] }),
      ]),
    ).toThrow(/Invalid question status/);
    expect(() => applyResearchUpdates(base(), [update({ sources: [source('S1')] })])).toThrow(
      /Duplicate source/,
    );
  });

  it('normalizes punctuation only in the display copy, without changing frozen evidence', () => {
    const raw = { fa: 'دادستان \u2014 شرح نقش', en: ['Source \u2014 title'], count: 3 };
    const normalized = displayPunctuation(raw);
    expect(normalized).toEqual({ fa: 'دادستان، شرح نقش', en: ['Source, title'], count: 3 });
    expect(raw.fa).toContain('\u2014');
  });
});

describe('missing rule inventory', () => {
  it('keeps missing, partially documented and non-rule implementation fields distinct', () => {
    const catalog = applyResearchUpdates(base(), []);
    catalog.scenarios[0].fields[7] = 'ترتیب اثرها مشخص نیست.';
    catalog.scenarios[0].fields[16] = 'اجرای خودکار تایید نشده';
    catalog.scenarios[0].fields[19] = 'آزمون اجرا نشده';
    catalog.roles[0].fields[2] = 'نامشخص، استخراج نشده';
    catalog.roles[0].fields[4] = 'برد اختصاصی ندارد؛ عضو تیم شهروند است.';
    catalog.researchAudit = auditResearch(catalog);
    expect(catalog.researchAudit.gaps).toEqual([
      expect.objectContaining({ id: 'dadestan:7', status: 'partial', category: 'rule' }),
      expect.objectContaining({ id: 'guardian:2', status: 'missing', category: 'rule' }),
    ]);
    const report = renderResearchQuestionsMarkdown(catalog);
    expect(report).toContain('ترتیب اثرها مشخص نیست.');
    expect(report).toContain('guardian:2');
    expect(report).not.toContain('\u2014');
  });
});

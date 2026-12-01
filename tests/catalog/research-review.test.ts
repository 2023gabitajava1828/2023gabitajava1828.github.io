import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  downloadResearchReview,
  ResearchQuestionsOverview,
  ResearchQuestionsPanel,
} from '../../src/features/catalog/QuestionsPanel';
import { research } from '../../src/features/catalog/research';
import {
  latestQuestionReview,
  questionReviewAsOf,
  reviewedQuestionSource,
} from '../../src/features/catalog/questionReviews';
import { PreferencesProvider, type Language } from '../../src/ui/preferences';
import * as utilities from '../../src/app/utilities';

const dadestanId = 'fa_dadestan_club_lahijan';

function renderWithLanguage(children: ReactNode, language: Language) {
  vi.stubGlobal('localStorage', {
    getItem: () => JSON.stringify({ language, digits: language }),
  });
  return renderToStaticMarkup(createElement(PreferencesProvider, { children }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function captureReview(scenarioId?: string) {
  const download = vi.spyOn(utilities, 'downloadBlob').mockImplementation(() => {});
  downloadResearchReview(scenarioId);
  expect(download).toHaveBeenCalledOnce();
  const [blob, filename] = download.mock.calls[0];
  expect(blob.type).toBe('application/json');
  expect(filename).toBe(`mafia-research-${scenarioId ?? 'all'}-${questionReviewAsOf}.json`);
  return JSON.parse(await blob.text()) as {
    format: string;
    scenarios: { id: string }[];
    sources: { id: string }[];
    aliases: Record<string, { replacementId: string; sourceId: string }>;
  };
}

describe('portable research review exports', () => {
  it.each([undefined, dadestanId, 'fa_zodiac'])(
    'keeps alias targets and their source records inside the exported scope (%s)',
    async (scenarioId) => {
      const review = await captureReview(scenarioId);
      expect(review.format).toBe('mafia-research-review');
      if (scenarioId) expect(review.scenarios.map((scenario) => scenario.id)).toEqual([scenarioId]);
      const scenarioIds = new Set(review.scenarios.map((scenario) => scenario.id));
      const sourceIds = new Set(review.sources.map((source) => source.id));
      for (const alias of Object.values(review.aliases)) {
        expect(scenarioIds.has(alias.replacementId)).toBe(true);
        expect(sourceIds.has(alias.sourceId)).toBe(true);
      }
      if (!scenarioId || scenarioId === dadestanId)
        expect(review.aliases.unknown_panahban).toMatchObject({ replacementId: dadestanId });
      else expect(review.aliases).toEqual({});
    },
  );

  it('includes attribution used only by an alias, even when scenario and role sources do not use it', async () => {
    const scenarioId = 'fa_zodiac';
    const recordSourceIds = new Set([
      ...research.scenarios
        .filter((record) => record.id === scenarioId)
        .flatMap((record) => record.sourceIds),
      ...research.roles
        .filter((record) => record.scenarioId === scenarioId)
        .flatMap((record) => record.sourceIds),
      ...research.questions
        .filter((record) => record.scenarioId === scenarioId)
        .flatMap((record) => record.sourceIds),
    ]);
    const source = research.sources.find((record) => !recordSourceIds.has(record.id))!;
    expect(source).toBeDefined();
    const originalAliases = research.scenarioAliases;
    research.scenarioAliases = {
      former_name: { replacementId: scenarioId, sourceId: source.id, reason: 'Export attribution fixture' },
    };
    try {
      const review = await captureReview(scenarioId);
      expect(review.aliases.former_name.sourceId).toBe(source.id);
      expect(review.sources.some((record) => record.id === source.id)).toBe(true);
    } finally {
      research.scenarioAliases = originalAliases;
    }
  });
});

describe('integrated research review', () => {
  it('retires the duplicate scenario while retaining the Dadestan Guardian and all role versions', () => {
    expect(research.scenarios).toHaveLength(30);
    expect(research.roles).toHaveLength(202);
    expect(research.scenarios.some((scenario) => scenario.id === 'unknown_panahban')).toBe(false);
    expect(research.scenarioAliases.unknown_panahban).toMatchObject({
      replacementId: dadestanId,
      sourceId: 'USR-PANAHBAN-20261123',
    });
    expect(research.roles.find((role) => role.id === 'CLD-R05')).toMatchObject({
      scenarioId: dadestanId,
      name: 'پناه‌بان',
      english: 'GUARDIAN',
      support: 'research',
    });
  });

  it('keeps all question, scenario and source references complete without fixing the question count', () => {
    const sourceIds = new Set(research.sources.map((source) => source.id));
    const scenarioIds = new Set(research.scenarios.map((scenario) => scenario.id));
    expect(sourceIds.size).toBe(research.sources.length);
    expect(scenarioIds.size).toBe(research.scenarios.length);
    expect(new Set(research.roles.map((role) => role.id)).size).toBe(research.roles.length);
    expect(new Set(research.questions.map((question) => question.id)).size).toBe(research.questions.length);

    for (const record of [...research.scenarios, ...research.roles, ...research.questions]) {
      expect(record.sourceIds.length, record.id).toBeGreaterThan(0);
      for (const id of record.sourceIds) expect(sourceIds.has(id), `${record.id}: ${id}`).toBe(true);
    }
    for (const role of research.roles) expect(scenarioIds.has(role.scenarioId), role.id).toBe(true);
    for (const question of research.questions) {
      expect(scenarioIds.has(question.scenarioId), question.id).toBe(true);
      expect(['open', 'resolved', 'conflicting', 'requires-edition'], question.id).toContain(question.status);
      expect(['P0', 'P1', 'P2'], question.id).toContain(question.priority);
      expect(question.questionFa.trim(), question.id).not.toBe('');
      expect(question.neededEvidence.trim(), question.id).not.toBe('');
      if (question.status === 'resolved') expect(question.answerFa.trim(), question.id).not.toBe('');
    }
    expect(new Set(research.questions.map((question) => question.scenarioId))).toEqual(scenarioIds);
  });

  it('preserves all twenty original Dadestan question identities in the merged review', () => {
    const ids = research.questions
      .filter((question) => question.scenarioId === dadestanId && question.id.startsWith('CLD-O'))
      .map((question) => question.id)
      .sort();
    expect(ids).toEqual(
      Array.from({ length: 20 }, (_, index) => `CLD-O${String(index + 1).padStart(2, '0')}`),
    );
  });

  it('does not promote sourced descriptions into validated or automatic support', () => {
    for (const record of [...research.scenarios, ...research.roles]) {
      expect(record.support, record.id).toBe('research');
    }
  });

  it('keeps the generated display copy free of prohibited punctuation', () => {
    expect(JSON.stringify(research)).not.toContain('\u2014');
  });
});

describe.each([
  {
    language: 'fa' as const,
    heading: 'پرسش‌ها و اختلاف‌های قواعد',
    conflictLabel: 'اختلاف منابع',
    nextStep: 'برای تعیین تکلیف:',
    disclosure: 'بخش‌های دارای اختلاف هنوز قانون قطعی بازی نیستند.',
  },
  {
    language: 'en' as const,
    heading: 'Rule questions and disagreements',
    conflictLabel: 'Sources disagree',
    nextStep: 'To resolve:',
    disclosure: 'Disputed details are not settled rules.',
  },
])('research questions UI ($language)', ({ language, heading, conflictLabel, nextStep, disclosure }) => {
  it('leaves question bodies unmounted while the complete overview is collapsed', () => {
    const html = renderWithLanguage(createElement(ResearchQuestionsOverview), language);
    expect(html).toContain(heading);
    expect(html.match(/class="research-scenario-review"/g)).toHaveLength(research.scenarios.length);
    expect(html).not.toContain('class="research-question"');
    for (const question of research.questions) {
      expect(html, question.id).not.toContain(renderToStaticMarkup(question.questionFa));
    }
    expect(html).not.toContain('\u2014');
  });

  it('shows the latest scoped answer and keeps the earlier conflict in a collapsed history', () => {
    const conflict = research.questions.find((question) => question.id === 'CLD-O02')!;
    expect(conflict).toMatchObject({ scenarioId: dadestanId, status: 'conflicting' });
    const source = research.sources.find((record) => record.id === 'CORE-FARID-DADESTAN')!;
    expect(conflict.sourceIds).toContain(source.id);
    expect(source.url).toBe('https://mafia.farid.one/scenario-dadestan');
    const latest = latestQuestionReview(conflict.id, dadestanId)!;
    const latestSource = reviewedQuestionSource(latest.evidence[0]!.sourceId)!;

    const html = renderWithLanguage(
      createElement(ResearchQuestionsPanel, { scenarioId: dadestanId, defaultOpen: true }),
      language,
    );
    expect(html).toContain(heading);
    expect(html).toContain(conflictLabel);
    expect(html).toContain(nextStep);
    expect(html).toContain(disclosure);
    expect(html).toContain(renderToStaticMarkup(latest.questionFa));
    expect(html).toContain(renderToStaticMarkup(latest.answerFa));
    expect(html).toContain(renderToStaticMarkup(latest.remainingFa));
    expect(html).toContain(latest.ruleProfile);
    expect(html).not.toContain(renderToStaticMarkup(conflict.answerFa));
    expect(html).not.toContain(renderToStaticMarkup(conflict.neededEvidence));
    expect(html).toContain(`href="${latestSource.url}"`);
    expect(html).toContain('class="question-history"');
    expect(html).not.toContain('\u2014');
  });
});

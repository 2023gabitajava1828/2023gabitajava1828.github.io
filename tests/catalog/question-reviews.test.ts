import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import questionnaire from '../../research/user-questionnaire-map-2026-11-23.json';
import firstReview from '../../research/reviews/questions-001-090-2026-12-01.json';
import {
  latestQuestionReview,
  questionReviewAsOf,
  questionReviews,
  reviewedQuestionSource,
  selectQuestionReviews,
  selectQuestionReviewSources,
} from '../../src/features/catalog/questionReviews';
import {
  downloadResearchReview,
  ResearchQuestionsOverview,
  ResearchQuestionsPanel,
} from '../../src/features/catalog/QuestionsPanel';
import { research } from '../../src/features/catalog/research';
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

describe('numbered research findings', () => {
  it('preserves all 178 question numbers, identities and exact original wording', () => {
    expect(questionReviews.map((review) => review.number)).toEqual(
      Array.from({ length: 178 }, (_, index) => index + 1),
    );
    for (const review of questionReviews) {
      const original = questionnaire.mapping.find((question) => question.number === review.number)!;
      expect(review.questionIds, String(review.number)).toEqual(original.questionIds);
      expect(review.questionFa, String(review.number)).toBe(original.questionFa);
      expect(review.scenarioId ?? null, String(review.number)).toBe(
        'scenarioId' in original ? original.scenarioId : null,
      );
      expect(['verified', 'partial', 'unresolved', 'version-dependent']).toContain(review.verificationState);
      expect(review.answerFa.trim()).not.toBe('');
      expect(review.remainingFa.trim()).not.toBe('');
      expect(review.ruleProfile.trim()).not.toBe('');
    }
  });

  it('uses stable question and scenario IDs rather than matching a shared role name', () => {
    const review = latestQuestionReview('CLD-O02', dadestanId)!;
    expect(review).toMatchObject({ number: 2, verificationState: 'partial' });
    expect(latestQuestionReview('CLD-O02', 'fa_zodiac')).toBeUndefined();
    expect(latestQuestionReview('نابودگر', dadestanId)).toBeUndefined();
    expect(research.questions.find((question) => question.id === 'CLD-O02')?.status).toBe('conflicting');
    expect([...research.scenarios, ...research.roles].every((record) => record.support === 'research')).toBe(
      true,
    );
  });

  it('exports only the source records referenced by the selected scenario findings', () => {
    const reviews = selectQuestionReviews(dadestanId);
    const sources = selectQuestionReviewSources(reviews);
    expect(reviews).toHaveLength(20);
    expect(new Set(sources.map((source) => source.id))).toEqual(
      new Set(reviews.flatMap((review) => review.evidence.map((evidence) => evidence.sourceId))),
    );
    for (const review of questionReviews) {
      if (review.evidence.length === 0)
        expect(['unresolved', 'version-dependent'], String(review.number)).toContain(
          review.verificationState,
        );
      for (const evidence of review.evidence) {
        const source = reviewedQuestionSource(evidence.sourceId);
        expect(source, `${review.number}: ${evidence.sourceId}`).toBeDefined();
        expect(source?.reviewId).toBe(review.reviewId);
        expect(source?.originalId).toBe(evidence.originalSourceId);
        expect(evidence.locator.trim()).not.toBe('');
      }
    }
  });

  it('keeps all shared questions and the data diagnostic in the complete portable review', async () => {
    const download = vi.spyOn(utilities, 'downloadBlob').mockImplementation(() => {});
    downloadResearchReview();
    const [blob, filename] = download.mock.calls[0]!;
    const output = JSON.parse(await blob.text());
    expect(output.reviewAsOf).toBe(questionReviewAsOf);
    expect(filename).toBe(`mafia-research-all-${questionReviewAsOf}.json`);
    expect(output.latestReviews).toHaveLength(178);
    expect(
      output.latestReviews
        .filter((review: { scenarioId: string | null }) => !review.scenarioId)
        .map((review: { number: number }) => review.number),
    ).toEqual([170, 171, 172, 173, 174, 175, 176, 177, 178]);
    expect(new Set(output.reviewSources.map((source: { id: string }) => source.id))).toEqual(
      new Set(questionReviews.flatMap((review) => review.evidence.map((evidence) => evidence.sourceId))),
    );
  });

  it('keeps scenario downloads scoped while retaining their historical questions', async () => {
    const download = vi.spyOn(utilities, 'downloadBlob').mockImplementation(() => {});
    downloadResearchReview(dadestanId);
    const [blob] = download.mock.calls[0]!;
    const output = JSON.parse(await blob.text());
    expect(output.questions).toEqual(
      research.questions.filter((question) => question.scenarioId === dadestanId),
    );
    expect(output.latestReviews.map((review: { number: number }) => review.number)).toEqual(
      Array.from({ length: 20 }, (_, index) => index + 1),
    );
    expect(
      output.reviewSources.every((source: { originalId: string }) => source.originalId.startsWith('DAD-')),
    ).toBe(true);
  });
});

describe.each(['fa', 'en'] as const)('scoped research reader (%s)', (language) => {
  it('shows findings, exact profile, remaining issue and source location offline', () => {
    const review = latestQuestionReview('CLD-O02', dadestanId)!;
    const evidence = review.evidence[0]!;
    const source = reviewedQuestionSource(evidence.sourceId)!;
    const html = renderWithLanguage(
      createElement(ResearchQuestionsPanel, { scenarioId: dadestanId, defaultOpen: true }),
      language,
    );
    expect(html).toContain(renderToStaticMarkup(review.answerFa));
    expect(html).toContain(renderToStaticMarkup(review.remainingFa));
    expect(html).toContain(review.ruleProfile);
    expect(html).toContain(evidence.locator);
    expect(html).toContain(`href="${source.url}"`);
    expect(html).toContain(renderToStaticMarkup(source.limits));
    expect(html).toContain(language === 'fa' ? 'پاسخ جزئی' : 'Partial answer');
    expect(html).toContain(language === 'fa' ? 'ثبت پیشین:' : 'Previous record:');
    expect(html).not.toContain(
      firstReview.questions.find((question) => question.number === 6)!.implementationImplicationFa,
    );
  });

  it('keeps question bodies and old answers out of collapsed sections', () => {
    const html = renderWithLanguage(createElement(ResearchQuestionsOverview), language);
    expect(html).not.toContain('class="research-question"');
    expect(html).not.toContain('class="question-review"');
    expect(html).toContain(
      language === 'fa' ? 'پرسش‌های مشترک و داده محلی' : 'Shared questions and local data',
    );
    const expanded = renderWithLanguage(
      createElement(ResearchQuestionsPanel, { scenarioId: dadestanId, defaultOpen: true }),
      language,
    );
    const original = research.questions.find((question) => question.id === 'CLD-O02')!;
    expect(expanded).not.toContain(renderToStaticMarkup(original.answerFa));
    expect(expanded).not.toContain(renderToStaticMarkup(original.neededEvidence));
    expect(expanded).not.toContain('class="research-gap-list"');
  });
});

it('keeps source markup inert and rejects an active source URL', () => {
  const review = latestQuestionReview('CLD-O02', dadestanId)!;
  const source = reviewedQuestionSource(review.evidence[0]!.sourceId)!;
  const original = { title: source.title, url: source.url };
  try {
    source.title = '<img src=x onerror=alert(1)>';
    source.url = 'javascript:alert(1)';
    const html = renderWithLanguage(
      createElement(ResearchQuestionsPanel, { scenarioId: dadestanId, defaultOpen: true }),
      'en',
    );
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('href="javascript:');
  } finally {
    Object.assign(source, original);
  }
});

import firstReview from '../../../research/reviews/questions-001-090-2026-12-01.json';
import secondReview from '../../../research/reviews/questions-091-178-2026-12-01.json';

export type QuestionVerificationState = 'verified' | 'partial' | 'unresolved' | 'version-dependent';

interface ReviewSourceInput {
  id: string;
  url: string;
  title: string;
  accessedAt: string;
  access: string;
  reviewedScope: string;
  limits: string;
  [key: string]: unknown;
}

interface ReviewEvidenceInput {
  sourceId: string;
  locator: string;
  accessedAt: string;
}

interface ReviewedQuestionInput {
  number: number;
  questionIds: string[];
  scenarioId: string | null;
  scope?: string;
  questionFa: string;
  verificationState: QuestionVerificationState;
  ruleProfile: string;
  answerFa: string;
  remainingFa: string;
  evidence: ReviewEvidenceInput[];
}

interface ReviewBundleInput {
  reviewDate: string;
  sources: ReviewSourceInput[];
  questions: ReviewedQuestionInput[];
}

export interface QuestionReviewSource extends ReviewSourceInput {
  originalId: string;
  reviewId: string;
}

export interface QuestionReviewEvidence extends ReviewEvidenceInput {
  originalSourceId: string;
}

export interface QuestionReview extends Omit<ReviewedQuestionInput, 'evidence'> {
  reviewId: string;
  reviewedAt: string;
  evidence: QuestionReviewEvidence[];
}

const bundles: { id: string; data: ReviewBundleInput }[] = [
  { id: 'questions-001-090-2026-12-01', data: firstReview as ReviewBundleInput },
  { id: 'questions-091-178-2026-12-01', data: secondReview as ReviewBundleInput },
];

const sourceKey = (reviewId: string, sourceId: string) => `${reviewId}:${sourceId}`;

export const questionReviewSources: readonly QuestionReviewSource[] = bundles.flatMap(({ id, data }) =>
  data.sources.map((source) => ({
    ...source,
    id: sourceKey(id, source.id),
    originalId: source.id,
    reviewId: id,
  })),
);

export const questionReviews: readonly QuestionReview[] = bundles
  .flatMap(({ id, data }) =>
    data.questions.map((question) => ({
      ...question,
      reviewId: id,
      reviewedAt: data.reviewDate,
      evidence: question.evidence.map((evidence) => ({
        ...evidence,
        sourceId: sourceKey(id, evidence.sourceId),
        originalSourceId: evidence.sourceId,
      })),
    })),
  )
  .sort((left, right) => left.number - right.number);

export const questionReviewAsOf = bundles
  .map(({ data }) => data.reviewDate)
  .sort()
  .at(-1)!;

const sourcesById = new Map(questionReviewSources.map((source) => [source.id, source]));
const reviewsByQuestionId = new Map<string, QuestionReview[]>();
for (const review of questionReviews) {
  for (const questionId of review.questionIds) {
    const versions = reviewsByQuestionId.get(questionId) ?? [];
    versions.push(review);
    versions.sort((left, right) => right.reviewedAt.localeCompare(left.reviewedAt));
    reviewsByQuestionId.set(questionId, versions);
  }
}

export function latestQuestionReview(questionId: string, scenarioId: string): QuestionReview | undefined {
  return reviewsByQuestionId.get(questionId)?.find((review) => review.scenarioId === scenarioId);
}

export function reviewedQuestionSource(sourceId: string): QuestionReviewSource | undefined {
  return sourcesById.get(sourceId);
}

export function selectQuestionReviews(scenarioId?: string): readonly QuestionReview[] {
  return questionReviews.filter((review) => !scenarioId || review.scenarioId === scenarioId);
}

export function selectQuestionReviewSources(reviews: readonly QuestionReview[]): QuestionReviewSource[] {
  const sourceIds = new Set(
    reviews.flatMap((review) => review.evidence.map((evidence) => evidence.sourceId)),
  );
  return questionReviewSources.filter((source) => sourceIds.has(source.id));
}

import type { RecommendationKind } from "./projections";

export type ConceptRelation = {
  readonly kind: "prerequisite" | "confusable";
  readonly fromConceptId: string;
  readonly toConceptId: string;
};

export type PriorityFeatures = {
  readonly overdue: number;
  readonly support: number;
  readonly relation: number;
  readonly stage: number;
};

export type PriorityReason = {
  readonly code: "OVERDUE_DAYS" | "SUPPORT_NEEDED" | "RELATED_DUE" | "REVIEW_STAGE";
  readonly value: number;
};

export type DueRecommendation = {
  readonly conceptId: string;
  readonly dueAtMs: number;
  readonly recommendationKind: RecommendationKind;
  readonly score: number;
  readonly features: PriorityFeatures;
  readonly reasons: readonly PriorityReason[];
};

import type { DueRecommendation } from "../contracts/priority";
import type { Result } from "../contracts/results";
import { success } from "../errors";
import { validatePolicy } from "../validation/policies";
import {
  validateRankingLimit,
  validateRankingReview,
  validateRelations,
} from "../validation/priority";
import { StringBudget } from "../validation/string-budget";
import { dueRecommendation } from "./features";
import { relatedDueCounts } from "./relations";

export function scheduleDue(
  inputPolicy: unknown,
  scopeId: unknown,
  inputReview: unknown,
  nowMs: unknown,
  relations?: unknown,
  limit?: unknown,
): Result<readonly DueRecommendation[]> {
  const policy = validatePolicy(inputPolicy);
  if (!policy.ok) {
    return policy;
  }
  const budget = new StringBudget();
  const review = validateRankingReview(policy.value, scopeId, inputReview, nowMs, budget);
  if (!review.ok) {
    return review;
  }
  const maximum = validateRankingLimit(limit);
  if (!maximum.ok) {
    return maximum;
  }
  const clock = review.value.identity.evaluatedAtMs;
  const concepts = new Set(review.value.concepts.map((concept) => concept.conceptId));
  const due = new Set(
    review.value.concepts
      .filter((concept) => concept.dueAtMs !== null && concept.dueAtMs <= clock)
      .map((concept) => concept.conceptId),
  );
  const edges = validateRelations(relations, concepts, budget);
  if (!edges.ok) {
    return edges;
  }
  const counts = relatedDueCounts(concepts, due, edges.value);
  if (!counts.ok) {
    return counts;
  }
  const ranked: DueRecommendation[] = [];
  for (const concept of review.value.concepts) {
    if (concept.dueAtMs !== null && concept.dueAtMs <= clock) {
      ranked.push(
        dueRecommendation(
          concept,
          concept.dueAtMs,
          clock,
          counts.value.get(concept.conceptId) ?? 0,
          policy.value.priority,
        ),
      );
    }
  }
  ranked.sort((left, right) => {
    if (left.score !== right.score) {
      return right.score - left.score;
    }
    if (left.dueAtMs !== right.dueAtMs) {
      return left.dueAtMs < right.dueAtMs ? -1 : 1;
    }
    return left.conceptId < right.conceptId ? -1 : left.conceptId > right.conceptId ? 1 : 0;
  });
  return success(Object.freeze(ranked.slice(0, maximum.value)));
}

import type { PriorityWeights } from "../contracts/policies";
import type { DueRecommendation, PriorityFeatures, PriorityReason } from "../contracts/priority";
import type { ConceptProjection } from "../contracts/projections";
import { MAX_INSTANT_MS } from "../contracts/time";

const dayMs = 86_400_000;
const capDays = 3650;
const capMs = capDays * dayMs;

// Both instants have been validated and due <= now. Compare against the cap before
// subtraction so even opposite-end instants never produce an unsafe integer.
function overdueDays(nowMs: number, dueAtMs: number): number {
  if (nowMs >= -MAX_INSTANT_MS + capMs && dueAtMs <= nowMs - capMs) {
    return capDays;
  }
  return Math.floor((nowMs - dueAtMs) / dayMs);
}

export function dueRecommendation(
  concept: ConceptProjection,
  dueAtMs: number,
  nowMs: number,
  relation: number,
  weights: PriorityWeights | undefined,
): DueRecommendation {
  const features: PriorityFeatures = Object.freeze({
    overdue: overdueDays(nowMs, dueAtMs),
    support: concept.needsSupport ? 1 : 0,
    relation,
    stage: concept.stageIndex === null ? 0 : concept.stageIndex + 1,
  });
  // Bounded features and weights keep the sum <= 4,715,000.
  const score =
    features.overdue * (weights?.overdue ?? 0) +
    features.support * (weights?.support ?? 0) +
    features.relation * (weights?.relation ?? 0) +
    features.stage * (weights?.stage ?? 0);
  const reasons: PriorityReason[] = [
    { code: "OVERDUE_DAYS", value: features.overdue },
    { code: "SUPPORT_NEEDED", value: features.support },
    { code: "RELATED_DUE", value: features.relation },
    { code: "REVIEW_STAGE", value: features.stage },
  ];
  return Object.freeze({
    conceptId: concept.conceptId,
    dueAtMs,
    recommendationKind: concept.recommendationKind,
    score,
    features,
    reasons: Object.freeze(reasons.map((reason) => Object.freeze(reason))),
  });
}

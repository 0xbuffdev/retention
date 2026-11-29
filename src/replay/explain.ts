import type { ConceptExplanation, ReviewExplanation } from "../contracts/projections";
import type { Result } from "../contracts/results";
import { success } from "../errors";
import { validateReviewResult } from "../validation/projections";
import { StringBudget } from "../validation/string-budget";

/** Explain a successful replay value; this does not revalidate evidence or run scheduling. */
export function explainReview(input: unknown): Result<ReviewExplanation> {
  const result = validateReviewResult(input, false, new StringBudget());
  if (!result.ok) {
    return result;
  }
  const concepts = result.value.concepts.map(
    (concept): ConceptExplanation =>
      Object.freeze({
        conceptId: concept.conceptId,
        practiceReasons: concept.reasons,
        ...(concept.candidate ? { candidateReasons: concept.candidate.reasons } : {}),
      }),
  );
  return success(
    Object.freeze({
      lifecycleReasons: result.value.lifecycleReasons,
      concepts: Object.freeze(concepts),
    }),
  );
}

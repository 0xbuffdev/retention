import type { ReconciledCreditedObservation } from "../contracts/events";
import type { EligibilityPolicy } from "../contracts/policies";
import type { CandidateProjection, ReviewReason } from "../contracts/projections";
import type { Result } from "../contracts/results";
import { MAX_INSTANT_MS } from "../contracts/time";
import { failure, success } from "../errors";
import { classifyQualification } from "./qualification";

export function projectCandidate(
  policy: EligibilityPolicy,
  observations: readonly ReconciledCreditedObservation[],
): Result<CandidateProjection> {
  let qualifyingSuccesses = 0;
  const sessions = new Set<string>();
  let firstQualifyingAtMs: number | null = null;
  let lastQualifyingAtMs: number | null = null;
  let qualifyingSpanMs = 0;
  const reasons: ReviewReason[] = [];
  for (const observation of observations) {
    const classification = classifyQualification(policy, observation);
    if (classification === "reset") {
      qualifyingSuccesses = 0;
      sessions.clear();
      firstQualifyingAtMs = null;
      lastQualifyingAtMs = null;
      qualifyingSpanMs = 0;
      reasons.push({ code: "CANDIDATE_RESET" });
    } else if (classification === "ignore") {
      reasons.push({ code: "CANDIDATE_IGNORE" });
    } else {
      qualifyingSuccesses += 1;
      sessions.add(observation.sessionId);
      firstQualifyingAtMs ??= observation.atMs;
      lastQualifyingAtMs = observation.atMs;
      qualifyingSpanMs = lastQualifyingAtMs - firstQualifyingAtMs;
      if (!Number.isSafeInteger(qualifyingSpanMs) || qualifyingSpanMs > MAX_INSTANT_MS) {
        return failure("INVALID_TIMESTAMP", "qualifyingSpanMs");
      }
      reasons.push({ code: "QUALIFYING_SUCCESS", value: qualifyingSuccesses });
    }
  }

  const ready =
    qualifyingSuccesses >= policy.minSuccesses &&
    sessions.size >= policy.minSessions &&
    qualifyingSpanMs >= policy.minSpanMs;
  return success(
    Object.freeze({
      readiness: observations.length === 0 ? "unknown" : ready ? "candidate_ready" : "developing",
      qualifyingSuccesses,
      distinctSessions: sessions.size,
      firstQualifyingAtMs,
      lastQualifyingAtMs,
      qualifyingSpanMs,
      reasons: Object.freeze(reasons.map((reason) => Object.freeze(reason))),
    }),
  );
}

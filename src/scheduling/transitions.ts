import type { ReconciledObservation } from "../contracts/events";
import type { SchedulingPolicy } from "../contracts/policies";
import type {
  PracticeProjection,
  PracticeReadiness,
  RecommendationKind,
  ReviewReason,
  ScheduleState,
} from "../contracts/projections";
import type { Result } from "../contracts/results";
import { success } from "../errors";
import { dueAfter } from "./intervals";

export function projectPractice(
  policy: SchedulingPolicy,
  observations: readonly ReconciledObservation[],
): Result<PracticeProjection> {
  let scheduleState: ScheduleState = "unobserved";
  let stageIndex: number | null = null;
  let dueAtMs: number | null = null;
  let lastSeenAtMs: number | null = null;
  let consecutiveMisses = 0;
  let advisorySuccesses = 0;
  let forcedSupport = false;
  let observed = false;
  const reasons: ReviewReason[] = [];
  const lastStage = policy.intervalsDays.length - 1;

  for (const observation of observations) {
    lastSeenAtMs = observation.atMs;
    if (observation.outcome === "not_observed") {
      if (scheduleState === "unobserved") {
        scheduleState = "learning";
      }
      reasons.push({ code: "NO_OBSERVATION" });
      continue;
    }
    observed = true;
    let days: number;
    if (observation.outcome === "pass") {
      advisorySuccesses += 1;
      consecutiveMisses = 0;
      forcedSupport = false;
      if (stageIndex === null) {
        stageIndex = 0;
        scheduleState = "reviewing";
        days = policy.intervalsDays[0] as number;
        reasons.push({ code: "FIRST_PASS", value: stageIndex });
      } else if (dueAtMs !== null && observation.atMs < dueAtMs) {
        reasons.push({ code: "EARLY_PASS", value: stageIndex });
        continue;
      } else {
        reasons.push({ code: "DUE_PASS", value: stageIndex });
        if (stageIndex === lastStage) {
          scheduleState = "review_ready";
          days = policy.maintenanceDays;
        } else {
          stageIndex += 1;
          days = policy.intervalsDays[stageIndex] as number;
        }
      }
    } else {
      consecutiveMisses += 1;
      reasons.push({ code: "MISS", value: consecutiveMisses });
      if (stageIndex !== lastStage || policy.longProbeAction === "restart") {
        stageIndex = null;
        scheduleState = "learning";
        reasons.push({ code: "RESTART" });
      } else if (policy.longProbeAction === "support") {
        forcedSupport = true;
        reasons.push({ code: "FORCED_SUPPORT" });
      }
      if (consecutiveMisses >= policy.supportAfterMisses) {
        reasons.push({ code: "SUPPORT_THRESHOLD", value: consecutiveMisses });
      }
      days = policy.retryDays;
    }
    const due = dueAfter(policy, observation.atMs, days);
    if (!due.ok) {
      return due;
    }
    dueAtMs = due.value;
    if (scheduleState === "review_ready") {
      reasons.push({ code: "MAINTENANCE" });
    } else if (stageIndex === lastStage) {
      reasons.push({ code: "DELAYED_PROBE" });
    }
  }

  const needsSupport = forcedSupport || consecutiveMisses >= policy.supportAfterMisses;
  const recommendationKind: RecommendationKind = needsSupport
    ? "support"
    : scheduleState === "review_ready"
      ? "transfer"
      : stageIndex === lastStage
        ? "delayed_retrieval"
        : "ordinary";
  const readiness: PracticeReadiness = !observed
    ? "unknown"
    : scheduleState === "review_ready"
      ? "review_ready"
      : "developing";
  return success(
    Object.freeze({
      scheduleState,
      stageIndex,
      dueAtMs,
      lastSeenAtMs,
      consecutiveMisses,
      advisorySuccesses,
      needsSupport,
      recommendationKind,
      readiness,
      reasons: Object.freeze(reasons.map((reason) => Object.freeze(reason))),
    }),
  );
}

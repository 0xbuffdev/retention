import type { AlgorithmVersion, SchemaVersion } from "./versions";

export type ScheduleState = "unobserved" | "learning" | "reviewing" | "review_ready";
export type PracticeReadiness = "unknown" | "developing" | "review_ready";
export type CandidateReadiness = "unknown" | "developing" | "candidate_ready";
export type RecommendationKind = "ordinary" | "delayed_retrieval" | "transfer" | "support";

export type ReasonCode =
  | "FIRST_PASS"
  | "EARLY_PASS"
  | "DUE_PASS"
  | "MISS"
  | "RESTART"
  | "SUPPORT_THRESHOLD"
  | "FORCED_SUPPORT"
  | "DELAYED_PROBE"
  | "MAINTENANCE"
  | "NO_OBSERVATION"
  | "CREDIT_CORRECTION"
  | "CREDIT_REVOCATION"
  | "EVENT_DELETION"
  | "SCOPE_DELETION"
  | "QUALIFYING_SUCCESS"
  | "CANDIDATE_RESET"
  | "CANDIDATE_IGNORE";

export type ReviewReason = {
  readonly code: ReasonCode;
  readonly value?: number;
};

export type ProjectionIdentity = {
  readonly schemaVersion: SchemaVersion;
  readonly algorithmVersion: AlgorithmVersion;
  readonly scopeId: string;
  readonly policyIdentity: string;
  readonly evaluatedAtMs: number;
  readonly watermark: string;
};

export type PracticeProjection = {
  readonly scheduleState: ScheduleState;
  readonly stageIndex: number | null;
  readonly dueAtMs: number | null;
  readonly lastSeenAtMs: number | null;
  readonly consecutiveMisses: number;
  readonly advisorySuccesses: number;
  readonly needsSupport: boolean;
  readonly recommendationKind: RecommendationKind;
  readonly readiness: PracticeReadiness;
  readonly reasons: readonly ReviewReason[];
};

export type CandidateProjection = {
  readonly readiness: CandidateReadiness;
  readonly qualifyingSuccesses: number;
  readonly distinctSessions: number;
  readonly firstQualifyingAtMs: number | null;
  readonly lastQualifyingAtMs: number | null;
  readonly qualifyingSpanMs: number;
  readonly reasons: readonly ReviewReason[];
};

export type ConceptProjection = PracticeProjection & {
  readonly conceptId: string;
  readonly candidate?: CandidateProjection;
};

export type ReviewResult = {
  readonly identity: ProjectionIdentity;
  readonly concepts: readonly ConceptProjection[];
  readonly appliedEventIds: readonly string[];
  readonly controlEventIds: readonly string[];
  readonly lifecycleReasons: readonly ReviewReason[];
};

export type ConceptExplanation = {
  readonly conceptId: string;
  readonly practiceReasons: readonly ReviewReason[];
  readonly candidateReasons?: readonly ReviewReason[];
};

export type ReviewExplanation = {
  readonly lifecycleReasons: readonly ReviewReason[];
  readonly concepts: readonly ConceptExplanation[];
};

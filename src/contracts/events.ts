import type { SchemaVersion } from "./versions";

type EventEnvelope = {
  readonly schemaVersion: SchemaVersion;
  readonly scopeId: string;
  readonly eventId: string;
  readonly sequence: number;
  readonly atMs: number;
};

type ConceptEvent = EventEnvelope & { readonly conceptId: string };

export type PracticeOutcome = "pass" | "fail" | "not_observed";
export type CreditedOutcome = "pass" | "fail";

export type PracticeObservation = ConceptEvent & {
  readonly kind: "practice_observation";
  readonly sessionId: string;
  readonly outcome: PracticeOutcome;
  readonly fresh?: boolean;
  readonly hints?: number;
  readonly ladder?: number;
};

export type CreditedEvidence = {
  readonly sessionId: string;
  readonly outcome: CreditedOutcome;
  readonly fresh: boolean;
  readonly hints: number;
  readonly ladder: number;
  readonly eligibilityPolicyVersion: string;
};

export type EligibleCreditedRetrieval = ConceptEvent &
  CreditedEvidence & {
    readonly kind: "eligible_credited_retrieval";
    readonly creditDecisionId: string;
    readonly decisionVersion: 1;
  };

export type CreditedDecisionCorrection = ConceptEvent & {
  readonly kind: "credited_decision_correction";
  readonly supersedesDecisionId: string;
  readonly replacementDecisionId: string;
  readonly decisionVersion: number;
  readonly replacement: CreditedEvidence;
  readonly reasonCode: string;
};

export type CreditedDecisionRevocation = ConceptEvent & {
  readonly kind: "credited_decision_revocation";
  readonly supersedesDecisionId: string;
  readonly reasonCode: string;
};

export type ReviewEventDeletion = ConceptEvent & {
  readonly kind: "review_event_deletion";
  readonly targetEventId: string;
};

export type ReviewScopeDeletion = EventEnvelope & {
  readonly kind: "review_scope_deletion";
  readonly throughSequence: number;
};

export type ReviewObservation = PracticeObservation | EligibleCreditedRetrieval;
export type CreditControl = CreditedDecisionCorrection | CreditedDecisionRevocation;
export type DeletionControl = ReviewEventDeletion | ReviewScopeDeletion;
export type ReviewControl = CreditControl | DeletionControl;
export type ReviewEvent = ReviewObservation | ReviewControl;

// Derived observations retain root time and sequence. A replacement uses its control event ID
// and current decision version; it is not a new serialized root event.
export type ReconciledCreditedObservation = Omit<EligibleCreditedRetrieval, "decisionVersion"> & {
  readonly decisionVersion: number;
};

export type ReconciledObservation = PracticeObservation | ReconciledCreditedObservation;

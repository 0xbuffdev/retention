import type {
  CreditedDecisionCorrection,
  EligibleCreditedRetrieval,
  ReconciledCreditedObservation,
  ReviewEvent,
} from "../contracts/events";
import type { Result } from "../contracts/results";
import { failure, success } from "../errors";

type Chain = {
  readonly root: EligibleCreditedRetrieval;
  active: ReconciledCreditedObservation | null;
};

type CreditResolution = {
  readonly active: readonly {
    readonly rootEventId: string;
    readonly observation: ReconciledCreditedObservation;
  }[];
  readonly rootByEventId: ReadonlyMap<string, string>;
};

function replace(
  root: EligibleCreditedRetrieval,
  control: CreditedDecisionCorrection,
): ReconciledCreditedObservation {
  return Object.freeze({
    ...root,
    ...control.replacement,
    eventId: control.eventId,
    creditDecisionId: control.replacementDecisionId,
    decisionVersion: control.decisionVersion,
  });
}

// The caller supplies validated, distinct events sorted by durable sequence.
// All historical decision IDs remain indexed, including inactive and revoked decisions.
export function resolveCreditChains(
  events: readonly ReviewEvent[],
  nowMs: number,
): Result<CreditResolution> {
  const decisions = new Map<string, Chain>();
  const chains: Chain[] = [];
  const rootByEventId = new Map<string, string>();

  for (const event of events) {
    if (event.kind === "eligible_credited_retrieval") {
      if (decisions.has(event.creditDecisionId)) {
        return failure("INVALID_CORRECTION", "creditDecisionId");
      }
      const chain: Chain = { root: event, active: event };
      chains.push(chain);
      decisions.set(event.creditDecisionId, chain);
      rootByEventId.set(event.eventId, event.eventId);
      continue;
    }
    if (
      event.kind !== "credited_decision_correction" &&
      event.kind !== "credited_decision_revocation"
    ) {
      continue;
    }
    if (event.atMs > nowMs) {
      return failure("INVALID_TIMESTAMP", "atMs");
    }
    const chain = decisions.get(event.supersedesDecisionId);
    if (!chain) {
      return failure("MISSING_CORRECTION_TARGET", "supersedesDecisionId");
    }
    const active = chain.active;
    if (
      active === null ||
      chain.root.conceptId !== event.conceptId ||
      active.creditDecisionId !== event.supersedesDecisionId
    ) {
      return failure("INVALID_CORRECTION", "supersedesDecisionId");
    }
    rootByEventId.set(event.eventId, chain.root.eventId);
    if (event.kind === "credited_decision_revocation") {
      chain.active = null;
      continue;
    }
    if (decisions.has(event.replacementDecisionId)) {
      return failure("INVALID_CORRECTION", "replacementDecisionId");
    }
    if (
      active.decisionVersion === Number.MAX_SAFE_INTEGER ||
      event.decisionVersion !== active.decisionVersion + 1
    ) {
      return failure("INVALID_CORRECTION", "decisionVersion");
    }
    chain.active = replace(chain.root, event);
    decisions.set(event.replacementDecisionId, chain);
  }

  const active: { rootEventId: string; observation: ReconciledCreditedObservation }[] = [];
  for (const chain of chains) {
    if (chain.active !== null) {
      active.push({ rootEventId: chain.root.eventId, observation: chain.active });
    }
  }
  return success({ active, rootByEventId });
}

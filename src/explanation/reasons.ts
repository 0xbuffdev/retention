import type { ReviewControl } from "../contracts/events";
import type { ReasonCode, ReviewReason } from "../contracts/projections";

export function lifecycleReasons(controls: readonly ReviewControl[]): readonly ReviewReason[] {
  return Object.freeze(
    controls.map((control): ReviewReason => {
      switch (control.kind) {
        case "credited_decision_correction":
          return Object.freeze({ code: "CREDIT_CORRECTION" });
        case "credited_decision_revocation":
          return Object.freeze({ code: "CREDIT_REVOCATION" });
        case "review_event_deletion":
          return Object.freeze({ code: "EVENT_DELETION" });
        case "review_scope_deletion":
          return Object.freeze({ code: "SCOPE_DELETION" });
      }
    }),
  );
}

// Only fixed codes and their documented numeric arguments can leave the explanation boundary.
export function reasonBound(code: unknown): number | null | undefined {
  switch (code) {
    case "FIRST_PASS":
    case "EARLY_PASS":
    case "DUE_PASS":
      return 63;
    case "MISS":
    case "SUPPORT_THRESHOLD":
    case "QUALIFYING_SUCCESS":
      return 10_000;
    case "RESTART":
    case "FORCED_SUPPORT":
    case "DELAYED_PROBE":
    case "MAINTENANCE":
    case "NO_OBSERVATION":
    case "CREDIT_CORRECTION":
    case "CREDIT_REVOCATION":
    case "EVENT_DELETION":
    case "SCOPE_DELETION":
    case "CANDIDATE_RESET":
    case "CANDIDATE_IGNORE":
      return null;
    default:
      return undefined;
  }
}

export function normalizedReason(code: ReasonCode, value?: number): ReviewReason {
  return Object.freeze({ code, ...(value === undefined ? {} : { value: value + 0 }) });
}

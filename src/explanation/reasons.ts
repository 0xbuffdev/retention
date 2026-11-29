import type { ReviewControl } from "../contracts/events";
import type { ReasonCode, ReviewReason } from "../contracts/projections";

export function lifecycleReasons(controls: readonly ReviewControl[]): readonly ReviewReason[] {
  const codes = {
    credited_decision_correction: "CREDIT_CORRECTION",
    credited_decision_revocation: "CREDIT_REVOCATION",
    review_event_deletion: "EVENT_DELETION",
    review_scope_deletion: "SCOPE_DELETION",
  } as const;
  return Object.freeze(controls.map((control) => normalizedReason(codes[control.kind])));
}

export function normalizedReason(code: ReasonCode, value?: number): ReviewReason {
  return Object.freeze({ code, ...(value === undefined ? {} : { value: value + 0 }) });
}

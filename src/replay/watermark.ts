import type { ReviewEvent } from "../contracts/events";
import { canonicalJson } from "../events/identity";

// Input must already be validated, deduplicated and sorted by sequence.
// Version 1 uses the complete canonical JSON, not a digest or a claim of authenticity.
export function historyWatermark(events: readonly ReviewEvent[]): string {
  return canonicalJson(events);
}

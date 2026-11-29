import type { Policy } from "../contracts/policies";
import { LIMITS } from "./limits";

// One counter per invocation. Only validated ordinary string values reach this helper;
// derived canonical identity encodings retain their separate bounds.
export class StringBudget {
  private total = 0;

  consumeLength(length: number): boolean {
    this.total += length;
    return this.total <= LIMITS.aggregateStringLength;
  }

  consume(...values: readonly string[]): boolean {
    for (const value of values) {
      if (!this.consumeLength(value.length)) {
        return false;
      }
    }
    return true;
  }

  consumePolicy(policy: Policy): boolean {
    const { scheduling, eligibility } = policy;
    return (
      this.consume(
        policy.algorithmVersion,
        policy.policyId,
        policy.policyVersion,
        scheduling.longProbeAction,
        scheduling.dateArithmetic,
      ) &&
      (scheduling.dateArithmetic !== "local_calendar_days" ||
        this.consume(scheduling.calendarProfile.zoneId, scheduling.calendarProfile.rulesVersion)) &&
      (!eligibility ||
        this.consume(
          eligibility.eligibilityPolicyVersion,
          eligibility.onFailure,
          eligibility.onNonqualifying,
        ))
    );
  }
}

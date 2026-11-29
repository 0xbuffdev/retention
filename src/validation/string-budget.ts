import { LIMITS } from "./limits";

// One counter per invocation. Only validated ordinary string values reach this helper;
// derived canonical identity encodings retain their separate bounds.
export class StringBudget {
  private total = 0;

  consume(...values: readonly string[]): boolean {
    for (const value of values) {
      this.total += value.length;
      if (this.total > LIMITS.aggregateStringLength) {
        return false;
      }
    }
    return true;
  }
}

import type { AlgorithmVersion, SchemaVersion } from "./versions";

export type CalendarTransition = {
  readonly atMs: number;
  readonly offsetMinutes: number;
};

export type CalendarProfile = {
  readonly zoneId: string;
  readonly rulesVersion: string;
  readonly coverageStartMs: number;
  readonly coverageEndMs: number;
  readonly initialOffsetMinutes: number;
  readonly transitions: readonly CalendarTransition[];
};

type SchedulingFields = {
  readonly intervalsDays: readonly number[];
  readonly retryDays: number;
  readonly maintenanceDays: number;
  readonly supportAfterMisses: number;
  readonly longProbeAction: "restart" | "support" | "keep";
};

export type SchedulingPolicy = SchedulingFields &
  (
    | { readonly dateArithmetic: "elapsed_milliseconds" }
    | {
        readonly dateArithmetic: "local_calendar_days";
        readonly calendarProfile: CalendarProfile;
      }
  );

export type EligibilityPolicy = {
  readonly eligibilityPolicyVersion: string;
  readonly minSuccesses: number;
  readonly minSessions: number;
  readonly minSpanMs: number;
  readonly requireFresh: boolean;
  readonly maxHints: number;
  readonly minLadder: number;
  readonly onFailure: "reset" | "ignore";
  readonly onNonqualifying: "reset" | "ignore";
};

export type PriorityWeights = {
  readonly overdue: number;
  readonly support: number;
  readonly relation: number;
  readonly stage: number;
};

export type Policy = {
  readonly schemaVersion: SchemaVersion;
  readonly algorithmVersion: AlgorithmVersion;
  readonly policyId: string;
  readonly policyVersion: string;
  readonly scheduling: SchedulingPolicy;
  readonly eligibility?: EligibilityPolicy;
  readonly priority?: PriorityWeights;
};

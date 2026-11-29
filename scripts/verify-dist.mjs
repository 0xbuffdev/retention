import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const manifest = JSON.parse(readFileSync("package.json", "utf8"));
const entry = manifest.exports["."];
if (entry.types !== "./dist/index.d.ts" || entry.import !== "./dist/index.js") {
  throw new Error("Unexpected root export map.");
}
const expected = ["index.d.ts", "index.js"];
const actual = readdirSync("dist").sort();
if (actual.join() !== expected.join()) {
  throw new Error(`Unexpected distribution files: ${actual.join(", ")}`);
}
for (const name of expected) {
  if (!statSync(resolve("dist", name)).isFile()) {
    throw new Error(`Expected a regular file: ${name}`);
  }
}
const runtime = await import(pathToFileURL(resolve(entry.import)).href);
if (
  Object.keys(runtime).sort().join() !==
    "advanceReview,evaluateReadiness,explainReview,rebuildReview,scheduleDue,validateEvents,validatePolicy" ||
  typeof runtime.advanceReview !== "function" ||
  typeof runtime.evaluateReadiness !== "function" ||
  typeof runtime.explainReview !== "function" ||
  typeof runtime.rebuildReview !== "function" ||
  typeof runtime.scheduleDue !== "function" ||
  typeof runtime.validateEvents !== "function" ||
  typeof runtime.validatePolicy !== "function"
) {
  throw new Error("Unexpected runtime exports.");
}
const result = runtime.validatePolicy({
  schemaVersion: 1,
  algorithmVersion: "1",
  policyId: "smoke",
  policyVersion: "v1",
  scheduling: {
    intervalsDays: [3, 1],
    retryDays: 1,
    maintenanceDays: 30,
    supportAfterMisses: 2,
    longProbeAction: "support",
    dateArithmetic: "elapsed_milliseconds",
  },
});
if (!result.ok || result.value.scheduling.intervalsDays.join() !== "3,1") {
  throw new Error("Built policy validation failed.");
}
const candidatePolicy = runtime.validatePolicy({
  ...result.value,
  eligibility: {
    eligibilityPolicyVersion: "v1",
    minSuccesses: 3,
    minSessions: 2,
    minSpanMs: 86_400_000,
    requireFresh: true,
    maxHints: 0,
    minLadder: 3,
    onFailure: "reset",
    onNonqualifying: "ignore",
  },
});
if (!candidatePolicy.ok || candidatePolicy.value.eligibility?.minSessions !== 2) {
  throw new Error("Built eligibility policy validation failed.");
}
const events = runtime.validateEvents("smoke", [
  {
    schemaVersion: 1,
    scopeId: "smoke",
    eventId: "event-1",
    sequence: 0,
    atMs: 0,
    kind: "practice_observation",
    conceptId: "concept-1",
    sessionId: "session-1",
    outcome: "pass",
  },
]);
if (!events.ok || events.value.length !== 1 || events.value[0].kind !== "practice_observation") {
  throw new Error("Built event validation failed.");
}
const replay = runtime.rebuildReview(result.value, "smoke", events.value, 0);
if (!replay.ok || replay.value.concepts[0]?.dueAtMs !== 259_200_000) {
  throw new Error("Built replay failed.");
}
const advanced = runtime.advanceReview(
  result.value,
  "smoke",
  replay.value.identity,
  events.value,
  [],
  0,
);
if (!advanced.ok || JSON.stringify(advanced.value) !== JSON.stringify(replay.value)) {
  throw new Error("Built advance failed.");
}
const candidate = runtime.evaluateReadiness(
  candidatePolicy.value,
  "smoke",
  "concept-1",
  events.value,
  0,
);
if (!candidate.ok || candidate.value?.readiness !== "unknown") {
  throw new Error("Built readiness failed.");
}
if (!runtime.explainReview(replay.value).ok) {
  throw new Error("Built explanation failed.");
}
const dueReview = runtime.rebuildReview(result.value, "smoke", events.value, 259_200_000);
if (!dueReview.ok) {
  throw new Error("Built due replay failed.");
}
const due = runtime.scheduleDue(result.value, "smoke", dueReview.value, 259_200_000);
if (!due.ok || due.value[0]?.conceptId !== "concept-1" || due.value[0]?.score !== 0) {
  throw new Error("Built ranking failed.");
}
console.log("Distribution exports and ESM import verified.");

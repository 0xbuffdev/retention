import { describe, expect, it } from "vitest";
import * as retention from "../../src/index";

describe("public entry point", () => {
  it("exports only implemented operations", () => {
    expect(Object.keys(retention).sort()).toEqual([
      "advanceReview",
      "evaluateReadiness",
      "explainReview",
      "rebuildReview",
      "scheduleDue",
      "validateEvents",
      "validatePolicy",
    ]);
  });
});

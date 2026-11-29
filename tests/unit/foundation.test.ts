import { describe, expect, it } from "vitest";
import * as retention from "../../src/index";

describe("public entry point", () => {
  it("does not export unimplemented operations", () => {
    expect(Object.keys(retention)).toEqual([]);
  });
});

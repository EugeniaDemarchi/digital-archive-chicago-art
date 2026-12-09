// Temporary smoke test for T1: proves that vitest runs and that `tsc` typechecks `tests/`.
// Removed in T8, when the first real test file (config.test.ts) exists.
import { describe, expect, test } from "vitest";

describe("smoke", () => {
  test("the test runner executes TypeScript tests", () => {
    const sum: number = 1 + 1;
    expect(sum).toBe(2);
  });
});

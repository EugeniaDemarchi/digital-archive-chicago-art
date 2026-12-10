// T9: HTTP status → failure type (plan §5, RF-9–RF-14).
import { describe, expect, test } from "vitest";
import { classifyStatus } from "../src/transform/classify.ts";

describe("classifyStatus", () => {
  test("RF-10: a 2xx status is not a failure, so the body is evaluated", () => {
    for (const status of [200, 204, 299]) {
      expect(classifyStatus(status)).toBeNull();
    }
  });

  test("RF-11: 403 is access denied", () => {
    expect(classifyStatus(403)).toEqual({ kind: "access-denied" });
  });

  test("RF-12: 429 is too many requests", () => {
    expect(classifyStatus(429)).toEqual({ kind: "too-many-requests" });
  });

  test("RF-13: 500–599 is a server error that carries the status", () => {
    expect(classifyStatus(500)).toEqual({ kind: "server-error", status: 500 });
    expect(classifyStatus(503)).toEqual({ kind: "server-error", status: 503 });
    expect(classifyStatus(599)).toEqual({ kind: "server-error", status: 599 });
  });

  test("RF-14: any other non-2xx status is an unexpected response that carries the status", () => {
    for (const status of [404, 301, 418, 300, 499, 600, 199]) {
      expect(classifyStatus(status)).toEqual({ kind: "unexpected-response", status });
    }
  });
});

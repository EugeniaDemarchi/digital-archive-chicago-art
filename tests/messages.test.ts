// T14: gallery failure messages and Retry visibility (spec "Gallery failure messages",
// RF-32–RF-37, RF-43, RF-44, RF-58).
import { describe, expect, test } from "vitest";
import {
  FALLBACK_UNAVAILABLE_MESSAGE,
  detailMessage,
  galleryMessage,
  showsRetry,
} from "../src/transform/messages.ts";
import type { DetailFailure, Failure } from "../src/types.ts";

/** One failure of each of the nine types, with the message the spec table gives for it. */
const GALLERY_TABLE: ReadonlyArray<readonly [Failure, string]> = [
  [{ kind: "offline" }, "You appear to be offline. Showing a local selection of works."],
  [
    { kind: "unreachable" },
    "The Cleveland Museum of Art could not be reached. Showing a local selection of works.",
  ],
  [
    { kind: "access-denied" },
    "The Cleveland Museum of Art denied access to its collection (error 403). Showing a local selection of works.",
  ],
  [
    { kind: "too-many-requests" },
    "The Cleveland Museum of Art is receiving too many requests right now (error 429). Showing a local selection of works.",
  ],
  [
    { kind: "server-error", status: 503 },
    "The Cleveland Museum of Art's server had an error (error 503). Showing a local selection of works.",
  ],
  [
    { kind: "unexpected-response", status: 404 },
    "The Cleveland Museum of Art returned an unexpected response (error 404). Showing a local selection of works.",
  ],
  [
    { kind: "timeout" },
    "The Cleveland Museum of Art did not respond within 8 seconds. Showing a local selection of works.",
  ],
  [
    { kind: "no-artworks" },
    "The Cleveland Museum of Art returned no works. Showing a local selection of works.",
  ],
  [
    { kind: "malformed-data" },
    "The Cleveland Museum of Art returned data that could not be read. Showing a local selection of works.",
  ],
];

const ALL_FAILURES = GALLERY_TABLE.map(([failure]) => failure);

describe("galleryMessage", () => {
  test("RF-32: each failure type shows its message from the spec table, verbatim", () => {
    expect(GALLERY_TABLE).toHaveLength(9);
    for (const [failure, message] of GALLERY_TABLE) {
      expect(galleryMessage(failure)).toBe(message);
    }
  });

  test("RF-33: the nine gallery messages are all different", () => {
    const messages = ALL_FAILURES.map(galleryMessage);
    expect(new Set(messages).size).toBe(9);
  });

  test("RF-34: every gallery message says the artworks are a local selection", () => {
    for (const failure of ALL_FAILURES) {
      expect(galleryMessage(failure)).toContain("local selection");
    }
  });

  test("RF-35: only the offline message refers to the visitor's connection", () => {
    const connectionWords = /offline|connection|you/i;
    for (const failure of ALL_FAILURES) {
      const refersToConnection = connectionWords.test(galleryMessage(failure));
      expect(refersToConnection, failure.kind).toBe(failure.kind === "offline");
    }
  });

  test("RF-36: the server error message includes the actual status code", () => {
    for (const status of [500, 503, 599]) {
      expect(galleryMessage({ kind: "server-error", status })).toContain(`(error ${status})`);
    }
  });

  test("RF-37: the unexpected response message includes the actual status code", () => {
    for (const status of [301, 404, 418]) {
      expect(galleryMessage({ kind: "unexpected-response", status })).toContain(
        `(error ${status})`,
      );
    }
  });
});

describe("showsRetry", () => {
  test("RF-43: Retry is shown for server error, offline, unreachable, too many requests and timeout", () => {
    const withRetry = ALL_FAILURES.filter(showsRetry).map((failure) => failure.kind);
    expect(withRetry.sort()).toEqual(
      ["offline", "server-error", "timeout", "too-many-requests", "unreachable"].sort(),
    );
  });

  test("RF-44: Retry is not shown for access denied, unexpected response, no artworks and malformed data", () => {
    const withoutRetry = ALL_FAILURES.filter((failure) => !showsRetry(failure)).map(
      (failure) => failure.kind,
    );
    expect(withoutRetry.sort()).toEqual(
      ["access-denied", "malformed-data", "no-artworks", "unexpected-response"].sort(),
    );
  });
});

describe("fallback unavailable", () => {
  test("RF-58: the fallback unavailable message matches the spec verbatim", () => {
    expect(FALLBACK_UNAVAILABLE_MESSAGE).toBe("The artworks are not available right now.");
  });

  test("RF-58: the fallback unavailable message differs from the nine gallery messages", () => {
    expect(ALL_FAILURES.map(galleryMessage)).not.toContain(FALLBACK_UNAVAILABLE_MESSAGE);
  });
});

// T15: detail failure messages (spec "Detail failure messages", RF-72).

/** One failure of each of the eight detail types ("no artworks" does not apply), with its spec message. */
const DETAIL_TABLE: ReadonlyArray<readonly [DetailFailure, string]> = [
  [
    { kind: "offline" },
    "You appear to be offline. Full details for this work could not be loaded.",
  ],
  [
    { kind: "unreachable" },
    "The Cleveland Museum of Art could not be reached. Full details for this work could not be loaded.",
  ],
  [
    { kind: "access-denied" },
    "The Cleveland Museum of Art denied access to its collection (error 403). Full details for this work could not be loaded.",
  ],
  [
    { kind: "too-many-requests" },
    "The Cleveland Museum of Art is receiving too many requests right now (error 429). Full details for this work could not be loaded.",
  ],
  [
    { kind: "server-error", status: 503 },
    "The Cleveland Museum of Art's server had an error (error 503). Full details for this work could not be loaded.",
  ],
  [
    { kind: "unexpected-response", status: 404 },
    "The Cleveland Museum of Art returned an unexpected response (error 404). Full details for this work could not be loaded.",
  ],
  [
    { kind: "timeout" },
    "The Cleveland Museum of Art did not respond within 8 seconds. Full details for this work could not be loaded.",
  ],
  [
    { kind: "malformed-data" },
    "The Cleveland Museum of Art returned data that could not be read. Full details for this work could not be loaded.",
  ],
];

describe("detailMessage", () => {
  test("RF-72: each of the eight detail failure types shows its message from the spec table, verbatim", () => {
    expect(DETAIL_TABLE).toHaveLength(8);
    for (const [failure, message] of DETAIL_TABLE) {
      expect(detailMessage(failure)).toBe(message);
    }
  });

  test("RF-72: the detail messages include the actual status code for server error and unexpected response", () => {
    expect(detailMessage({ kind: "server-error", status: 500 })).toContain("(error 500)");
    expect(detailMessage({ kind: "unexpected-response", status: 418 })).toContain("(error 418)");
  });

  test("RF-72: no detail message mentions a local selection", () => {
    for (const [failure] of DETAIL_TABLE) {
      expect(detailMessage(failure)).not.toContain("local selection");
    }
  });
});

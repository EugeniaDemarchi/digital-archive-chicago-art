// T7: shared types (plan §3.1–§3.3). The type assertions are checked by `tsc` in `npm test` (D16);
// a wrong set of kinds or a wrong shape is a compile error, not only a failed assertion.
import { describe, expect, expectTypeOf, test } from "vitest";
import * as typesModule from "../src/types.ts";
import type {
  Artwork,
  ArtworkDetail,
  DetailFailure,
  DetailState,
  Failure,
  GalleryState,
  RawArtwork,
  Result,
} from "../src/types.ts";

type NineKinds =
  | "offline"
  | "unreachable"
  | "access-denied"
  | "too-many-requests"
  | "server-error"
  | "unexpected-response"
  | "timeout"
  | "no-artworks"
  | "malformed-data";

describe("types", () => {
  test("RF-7–RF-20: Failure has exactly the nine kinds of plan §3.2", () => {
    expectTypeOf<Failure["kind"]>().toEqualTypeOf<NineKinds>();

    // Runtime mirror: `satisfies` rejects a missing or an extra kind at compile time.
    const kinds = {
      offline: true,
      unreachable: true,
      "access-denied": true,
      "too-many-requests": true,
      "server-error": true,
      "unexpected-response": true,
      timeout: true,
      "no-artworks": true,
      "malformed-data": true,
    } satisfies Record<Failure["kind"], true>;
    expect(Object.keys(kinds)).toHaveLength(9);
  });

  test("RF-11–RF-14: only server-error and unexpected-response carry the status", () => {
    expectTypeOf<Extract<Failure, { kind: "server-error" }>>().toEqualTypeOf<{
      kind: "server-error";
      status: number;
    }>();
    expectTypeOf<Extract<Failure, { kind: "unexpected-response" }>>().toEqualTypeOf<{
      kind: "unexpected-response";
      status: number;
    }>();
    expectTypeOf<Extract<Failure, { status: number }>["kind"]>().toEqualTypeOf<
      "server-error" | "unexpected-response"
    >();
  });

  test("RF-7–RF-20: Result<T> is either a value or a failure", () => {
    expectTypeOf<Result<number>>().toEqualTypeOf<
      { ok: true; value: number } | { ok: false; failure: Failure }
    >();
  });

  test("RF-23–RF-29: Artwork has required display fields and optional image and detail", () => {
    expectTypeOf<Artwork>().toEqualTypeOf<{
      id: number;
      title: string;
      artist: string;
      type: string;
      imageUrl?: string;
      altText: string;
      detail?: ArtworkDetail;
    }>();
    expectTypeOf<ArtworkDetail>().toEqualTypeOf<{
      artistFull?: string;
      description?: string;
      technique?: string;
      dimensions?: string;
      creationDate?: string;
      culture?: string;
    }>();
  });

  test("RF-21: raw CMA fields are unknown, so they must be narrowed before use", () => {
    expectTypeOf<RawArtwork["id"]>().toEqualTypeOf<unknown>();
    expectTypeOf<RawArtwork["title"]>().toEqualTypeOf<unknown>();
    expectTypeOf<RawArtwork["creators"]>().toEqualTypeOf<unknown>();
    expectTypeOf<RawArtwork["images"]>().toEqualTypeOf<unknown>();
  });

  test("RF-7–RF-20: GalleryState and DetailState follow plan §3.3", () => {
    expectTypeOf<GalleryState["status"]>().toEqualTypeOf<
      "loading" | "live" | "fallback" | "unavailable"
    >();
    expectTypeOf<Extract<GalleryState, { status: "fallback" }>>().toEqualTypeOf<{
      status: "fallback";
      artworks: Artwork[];
      failure: Failure;
      retrying: boolean;
    }>();
    expectTypeOf<Extract<GalleryState, { status: "unavailable" }>>().toEqualTypeOf<{
      status: "unavailable";
      failure: Failure;
      retrying: boolean;
    }>();
    expectTypeOf<DetailState>().toEqualTypeOf<{
      artwork: Artwork;
      phase: "loading" | "loaded" | { failed: DetailFailure };
    }>();
  });

  test("RF-72: a detail failure is any failure type except no-artworks", () => {
    expectTypeOf<DetailFailure["kind"]>().toEqualTypeOf<Exclude<NineKinds, "no-artworks">>();
    // @ts-expect-error: the compiler rejects "no-artworks" as a detail failure.
    const phase: DetailState["phase"] = { failed: { kind: "no-artworks" } };
    expect(phase).toBeDefined();
  });

  test("RF-7–RF-29: src/types.ts contains types only (no runtime exports)", () => {
    expect(Object.keys(typesModule)).toEqual([]);
  });
});

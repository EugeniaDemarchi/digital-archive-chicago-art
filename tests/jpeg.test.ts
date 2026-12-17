// T31: JPEG frame-header parser (plan §6.3 Step C, §7). Supports RF-79.
import { describe, expect, test } from "vitest";
import { readJpegSize } from "../tools/fallback/jpeg.ts";

const SOI = [0xff, 0xd8];
const EOI = [0xff, 0xd9];

/** A marker segment: 0xFF, marker, 2-byte big-endian length (which counts itself), payload. */
function segment(marker: number, payload: number[]): number[] {
  const length = payload.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...payload];
}

/** A one-component SOFn payload: precision, height, width, component spec. */
function frame(width: number, height: number): number[] {
  return [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0];
}

const APP0 = segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0]); // "JFIF\0"
const DQT = segment(0xdb, [0, ...new Array<number>(64).fill(1)]);
const DHT = segment(0xc4, [0, ...new Array<number>(16).fill(0)]);
const SOS = segment(0xda, [1, 1, 0, 0, 0x3f, 0]);

function jpeg(...parts: number[][]): Uint8Array {
  return Uint8Array.from(parts.flat());
}

describe("readJpegSize", () => {
  test("reads width and height from a baseline frame (SOF0)", () => {
    const bytes = jpeg(SOI, APP0, DQT, segment(0xc0, frame(843, 1124)), DHT, SOS, EOI);
    expect(readJpegSize(bytes)).toEqual({ ok: true, value: { width: 843, height: 1124 } });
  });

  test("reads width and height from a progressive frame (SOF2)", () => {
    const bytes = jpeg(SOI, APP0, DQT, segment(0xc2, frame(1263, 900)), DHT, SOS, EOI);
    expect(readJpegSize(bytes)).toEqual({ ok: true, value: { width: 1263, height: 900 } });
  });

  test("a Huffman table (0xC4) before the frame is not mistaken for a frame header", () => {
    const bytes = jpeg(SOI, APP0, DHT, segment(0xc0, frame(325, 410)), SOS, EOI);
    expect(readJpegSize(bytes)).toEqual({ ok: true, value: { width: 325, height: 410 } });
  });

  test("skips fill bytes (0xFF padding) before a marker", () => {
    const bytes = jpeg(SOI, [0xff, 0xff], APP0, segment(0xc0, frame(500, 300)), SOS, EOI);
    expect(readJpegSize(bytes)).toEqual({ ok: true, value: { width: 500, height: 300 } });
  });

  test("rejects a file that is not a JPEG (PNG signature)", () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
    const result = readJpegSize(png);
    expect(result.ok).toBe(false);
  });

  test("rejects an empty input", () => {
    expect(readJpegSize(new Uint8Array(0)).ok).toBe(false);
  });

  test("rejects a JPEG whose scan starts before any frame header", () => {
    expect(readJpegSize(jpeg(SOI, APP0, DQT, SOS, EOI)).ok).toBe(false);
  });

  test("rejects a JPEG truncated inside the frame header", () => {
    const truncated = jpeg(SOI, APP0, segment(0xc0, frame(843, 600))).slice(0, -6);
    expect(readJpegSize(truncated).ok).toBe(false);
  });
});

// JPEG frame-header parser (plan §6.3 Steps A and C). Pure: bytes in, size out; no I/O, no library.
// Used by the fallback tool's report and by fallback-content.test.ts to check RF-79 (width ≤ 843).

export type JpegSize = { width: number; height: number };

/** Not the data-source `Result` (D5): these errors are not one of the nine source failures. */
export type JpegResult = { ok: true; value: JpegSize } | { ok: false; error: string };

/**
 * SOFn markers carry the frame size: 0xC0–0xCF except 0xC4 (DHT), 0xC8 (reserved JPG) and
 * 0xCC (DAC). This covers baseline (C0), extended (C1), progressive (C2) and lossless/arithmetic.
 */
function isStartOfFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

/** Markers with no length field: TEM (0x01) and RST0–RST7 (0xD0–0xD7). */
function isStandalone(marker: number): boolean {
  return marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);
}

/** Reads width and height from the first SOFn segment, walking segments from SOI. */
export function readJpegSize(bytes: Uint8Array): JpegResult {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return { ok: false, error: "not a JPEG: missing SOI marker" };
  }

  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) {
      return { ok: false, error: `expected a marker at byte ${offset}` };
    }
    // Any number of 0xFF fill bytes may precede a marker.
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset];
    if (marker === undefined) break;
    offset++;

    if (marker === 0xd9 || marker === 0xda) {
      return { ok: false, error: "no frame header before the image data" };
    }
    if (isStandalone(marker)) continue;

    const high = bytes[offset];
    const low = bytes[offset + 1];
    if (high === undefined || low === undefined) break;
    const length = (high << 8) | low;
    if (length < 2) {
      return { ok: false, error: `invalid segment length at byte ${offset}` };
    }

    if (isStartOfFrame(marker)) {
      // Payload: precision (1), height (2), width (2), ...
      const h1 = bytes[offset + 3];
      const h0 = bytes[offset + 4];
      const w1 = bytes[offset + 5];
      const w0 = bytes[offset + 6];
      if (length < 7 || h1 === undefined || h0 === undefined || w1 === undefined || w0 === undefined) {
        break;
      }
      return { ok: true, value: { width: (w1 << 8) | w0, height: (h1 << 8) | h0 } };
    }

    offset += length;
  }

  return { ok: false, error: "truncated JPEG: no complete frame header" };
}

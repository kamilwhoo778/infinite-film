import { describe, it, expect } from "vitest";
import { cropRect, aspectOf, formats } from "./crop";
import { readExif, withExif } from "./exif";

describe("crop", () => {
  it("keeps the full frame for Original", () => {
    expect(cropRect(4000, 3000, 0)).toEqual({
      x: 0,
      y: 0,
      width: 4000,
      height: 3000,
    });
  });
  it("centres every format inside the photo", () => {
    for (const [w, h] of [
      [4000, 3000],
      [1080, 1920],
      [1000, 1000],
    ])
      for (const f of formats) {
        const r = cropRect(w, h, f.aspect);
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width).toBeLessThanOrEqual(w);
        expect(r.y + r.height).toBeLessThanOrEqual(h);
        if (f.aspect)
          expect(Math.abs(r.width / r.height - f.aspect)).toBeLessThan(0.01);
      }
  });
  it("knows its aspects", () => {
    expect(aspectOf("9:16")).toBeCloseTo(0.5625);
    expect(aspectOf("nope")).toBe(0);
  });
});

/** A tiny JPEG-shaped buffer: SOI, APP1 Exif with orientation 6 and a thumbnail link, then SOS. */
function sample(little: boolean) {
  const tiff: number[] = [];
  const u16 = (n: number) => (little ? [n & 255, n >> 8] : [n >> 8, n & 255]);
  const u32 = (n: number) =>
    little
      ? [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24]
      : [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
  tiff.push(...(little ? [0x49, 0x49] : [0x4d, 0x4d]), ...u16(42), ...u32(8));
  tiff.push(...u16(1), ...u16(0x0112), ...u16(3), ...u32(1), ...u16(6), 0, 0);
  tiff.push(...u32(26));
  const payload = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const len = payload.length + 2;
  return new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xe1,
    len >> 8,
    len & 255,
    ...payload,
    0xff,
    0xda,
    0,
    2,
  ]).buffer;
}

describe("exif", () => {
  for (const little of [true, false])
    it(`copies camera data upright (${little ? "Intel" : "Motorola"})`, () => {
      const segment = readExif(sample(little))!;
      expect(segment).toBeDefined();
      const canvasJpeg = new Uint8Array([
        0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xda, 0, 2,
      ]).buffer;
      const out = withExif(canvasJpeg, segment);
      expect([...out.subarray(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe1]);
      const again = readExif(out.buffer as ArrayBuffer)!;
      const view = new DataView(again.buffer);
      const at = (o: number) => view.getUint16(o, little);
      // Orientation value sits 8 bytes into the first entry.
      expect(at(10 + 8 + 2 + 8)).toBe(1);
      // The link to the thumbnail directory is cleared.
      expect(view.getUint32(10 + 8 + 2 + 12, little)).toBe(0);
      // The JFIF header is gone and the image data follows.
      expect([...out.subarray(out.length - 4)]).toEqual([0xff, 0xda, 0, 2]);
    });
  it("ignores files without Exif", () => {
    expect(readExif(new Uint8Array([0xff, 0xd8, 0xff, 0xda]).buffer)).toBe(
      undefined,
    );
    expect(readExif(new Uint8Array([1, 2, 3]).buffer)).toBe(undefined);
  });
});
it("moves the crop across the source and clamps at both edges", () => {
  expect(cropRect(1600, 900, 1, { x: 1, y: 0 }).x).toBe(700);
  expect(cropRect(900, 1600, 1, { x: 0, y: 0.25 }).y).toBe(175);
  expect(cropRect(1600, 900, 1, { x: -1, y: 2 }).x).toBe(0);
  expect(cropRect(900, 1600, 1, { x: 0, y: 2 }).y).toBe(700);
});

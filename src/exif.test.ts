import { describe, expect, it } from "vitest";
import { readExif, upright, withExif } from "./exif";

/** An APP1 Exif segment, little-endian, with one entry: orientation 6. */
function exifSegment() {
  const body = [
    ...[0x45, 0x78, 0x69, 0x66, 0, 0], // "Exif\0\0"
    ...[0x49, 0x49, 0x2a, 0, 8, 0, 0, 0], // TIFF header, IFD0 at 8
    ...[1, 0], // one entry
    ...[0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0], // orientation = 6
    ...[26, 0, 0, 0], // next IFD: the thumbnail
  ];
  const length = body.length + 2;
  return new Uint8Array([0xff, 0xe1, length >> 8, length & 255, ...body]);
}
/** A JPEG skeleton: SOI, JFIF APP0, optional extra segment, a scan, EOI. */
function jpeg(extra: Uint8Array = new Uint8Array()) {
  const jfif = [
    0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0,
  ];
  const scan = [0xff, 0xda, 0, 4, 9, 9, 0xff, 0xd9];
  return new Uint8Array([0xff, 0xd8, ...jfif, ...extra, ...scan]);
}
const orientation = (segment: Uint8Array) =>
  new DataView(segment.buffer, segment.byteOffset).getUint16(
    10 + 8 + 2 + 8,
    true,
  );
const nextIfd = (segment: Uint8Array) =>
  new DataView(segment.buffer, segment.byteOffset).getUint32(
    10 + 8 + 2 + 12,
    true,
  );

describe("EXIF carried to the export", () => {
  it("finds the camera's Exif segment", () => {
    const segment = exifSegment();
    expect(readExif(jpeg(segment).buffer)).toEqual(segment);
    expect(readExif(jpeg().buffer)).toBeUndefined();
    expect(readExif(new Uint8Array([1, 2, 3]).buffer)).toBeUndefined();
  });

  it("resets orientation and drops the thumbnail link", () => {
    const segment = exifSegment();
    const out = upright(segment);
    expect(orientation(out)).toBe(1);
    expect(nextIfd(out)).toBe(0);
    // The original stays untouched.
    expect(orientation(segment)).toBe(6);
  });

  it("replaces the JFIF header and keeps the image data", () => {
    const out = withExif(jpeg().buffer, exifSegment());
    expect([...out.subarray(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe1]);
    expect(orientation(readExif(out.buffer)!)).toBe(1);
    expect([...out.subarray(-8)]).toEqual([0xff, 0xda, 0, 4, 9, 9, 0xff, 0xd9]);
    expect(out.length).toBe(jpeg().length - 18 + exifSegment().length);
  });
});

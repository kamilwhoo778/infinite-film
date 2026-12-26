/**
 * Carries camera details (EXIF) from the original JPEG to the export.
 * The orientation is reset because the export is already upright, and the
 * embedded thumbnail is dropped so viewers don't show the unfiltered photo.
 */

/** Returns the complete APP1 Exif segment of a JPEG, marker included. */
export function readExif(data: ArrayBuffer): Uint8Array | undefined {
  const bytes = new Uint8Array(data);
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return;
  let i = 2;
  while (i + 4 <= bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1];
    if (marker === 0xda || marker === 0xd9) return;
    const length = (bytes[i + 2] << 8) | bytes[i + 3];
    if (length < 2 || i + 2 + length > bytes.length) return;
    if (
      marker === 0xe1 &&
      length > 14 &&
      String.fromCharCode(...bytes.subarray(i + 4, i + 10)) === "Exif\0\0"
    )
      return bytes.slice(i, i + 2 + length);
    i += 2 + length;
  }
}

/** Sets orientation to upright and unlinks the thumbnail directory. */
export function upright(segment: Uint8Array) {
  const out = segment.slice();
  const tiff = 10;
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  if (out.length < tiff + 8) return out;
  const little = view.getUint16(tiff) === 0x4949;
  const ifd = tiff + view.getUint32(tiff + 4, little);
  if (ifd + 2 > out.length) return out;
  const count = view.getUint16(ifd, little);
  for (let n = 0; n < count; n++) {
    const entry = ifd + 2 + n * 12;
    if (entry + 12 > out.length) return out;
    if (view.getUint16(entry, little) === 0x0112)
      view.setUint16(entry + 8, 1, little);
  }
  const next = ifd + 2 + count * 12;
  if (next + 4 <= out.length) view.setUint32(next, 0, little);
  return out;
}

/** Inserts an Exif segment into a JPEG, replacing its JFIF header. */
export function withExif(jpeg: ArrayBuffer, segment: Uint8Array) {
  const bytes = new Uint8Array(jpeg);
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
  let rest = 2;
  if (bytes[2] === 0xff && bytes[3] === 0xe0)
    rest = 4 + ((bytes[4] << 8) | bytes[5]);
  const exif = upright(segment);
  const out = new Uint8Array(2 + exif.length + bytes.length - rest);
  out.set(bytes.subarray(0, 2));
  out.set(exif, 2);
  out.set(bytes.subarray(rest), 2 + exif.length);
  return out;
}

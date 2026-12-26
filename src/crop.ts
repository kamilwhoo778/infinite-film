/** Output shapes: the photo's own, social feed and Stories sizes, and a cinema frame. */
export const formats = [
  { id: "original", label: "Original", aspect: 0 },
  { id: "4:5", label: "4:5", aspect: 4 / 5 },
  { id: "1:1", label: "1:1", aspect: 1 },
  { id: "9:16", label: "9:16", aspect: 9 / 16 },
  { id: "cinema", label: "Cinema", aspect: 2.39 },
] as const;
export type Format = (typeof formats)[number]["id"];

export const aspectOf = (id: string) =>
  formats.find((f) => f.id === id)?.aspect ?? 0;

/** The largest movable rectangle of the given aspect, in whole pixels. 0 keeps the full frame. */
export function cropRect(
  width: number,
  height: number,
  aspect: number,
  point = { x: 0.5, y: 0.5 },
) {
  if (!aspect || !width || !height) return { x: 0, y: 0, width, height };
  let w = width,
    h = height;
  if (width / height > aspect) w = Math.max(1, Math.round(height * aspect));
  else h = Math.max(1, Math.round(width / aspect));
  return {
    x: Math.floor((width - w) * Math.min(1, Math.max(0, point.x))),
    y: Math.floor((height - h) * Math.min(1, Math.max(0, point.y))),
    width: w,
    height: h,
  };
}

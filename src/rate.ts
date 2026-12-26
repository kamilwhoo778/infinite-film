/**
 * Film grain is noise, so a "constant quality" encoder spends without limit:
 * a 12-second clip came out at 180 MB. A set rate keeps the size predictable.
 */
export const bitrate = (width: number, height: number, fps: number) =>
  Math.round(Math.min(40e6, Math.max(6e6, width * height * fps * 0.5)));

const RATES = [24000 / 1001, 24, 25, 30000 / 1001, 30, 50, 60000 / 1001, 60];

/**
 * The export's frame rate. Phones record at a slightly uneven rate, so this
 * picks the standard one it was aiming for. Slow motion is exported at 60.
 */
export function steady(measured: number) {
  if (!(measured > 0)) return 30;
  const near = RATES.reduce((a, b) =>
    Math.abs(b - measured) < Math.abs(a - measured) ? b : a,
  );
  if (Math.abs(near - measured) < 0.02) return near;
  return [24, 25, 30, 50, 60].find((r) => measured <= r + 0.1) ?? 60;
}

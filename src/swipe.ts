/** Past this many pixels a release always moves to another look. */
export const COMMIT_DISTANCE = 60;
/** A shorter release still moves when it is this fast, in px/ms. */
export const FLICK_SPEED = 0.3;
/** The photo follows the finger 1:1 up to here, then resists. */
export const FOLLOW_LIMIT = 120;

/**
 * What a released swipe does: +1 for the next look (finger went left), -1 for
 * the one before (right), 0 to spring back. Mostly vertical swipes never move.
 */
export function swipeStep(dx: number, dy: number, elapsed: number): -1 | 0 | 1 {
  if (Math.abs(dx) <= Math.abs(dy)) return 0;
  const far = Math.abs(dx) > COMMIT_DISTANCE;
  const flick = elapsed > 0 && Math.abs(dx) / elapsed > FLICK_SPEED;
  if (!far && !flick) return 0;
  return dx < 0 ? 1 : -1;
}

/** Where the photo sits for a finger at dx: 1:1, then a rubber band past the limit. */
export function rubberBand(dx: number): number {
  const distance = Math.abs(dx);
  if (distance <= FOLLOW_LIMIT) return dx;
  const over = distance - FOLLOW_LIMIT;
  // Each extra pixel moves the photo less; it never passes limit + 120.
  return Math.sign(dx) * (FOLLOW_LIMIT + over / (1 + over / FOLLOW_LIMIT));
}

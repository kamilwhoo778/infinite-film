import { develop, families } from "./engine";

/** Frames on one contact sheet. */
export const FRAMES = 12;
/** Films that flatter almost any picture; one of them opens every roll. */
const OPENERS = [
  "Aster",
  "Amber",
  "Reel",
  "Carmine",
  "Neon",
  "Snap",
  "Grit",
  "Delta",
  "Taxi",
];

const fresh = () => crypto.getRandomValues(new Uint32Array(1))[0];

/** A new look on one particular film. */
export function seedFor(family: number, next = fresh) {
  for (;;) {
    const seed = next() >>> 0;
    if (develop(seed).family === family) return seed;
  }
}

function shuffle<T>(list: T[], next = fresh) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = next() % (i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Twelve different films, so every sheet is worth looking at. */
export function newRoll(next = fresh) {
  const all = shuffle(
    families.map((_, i) => i),
    next,
  );
  const first = all.findIndex((i) => OPENERS.includes(families[i].name));
  [all[0], all[first]] = [all[first], all[0]];
  return all.slice(0, FRAMES).map((family) => seedFor(family, next));
}

/** What the eye notices between two rolls of one film, on a common scale. */
function character(seed: number) {
  const l = develop(seed);
  return [
    l.exposure * 1.4,
    (l.light[0] - l.light[2]) * 4,
    l.light[1] * 8,
    l.curve[1] * 2.4,
    l.lift[0] * 6,
    l.leak ? 0.7 + l.side * 0.1 : 0,
    l.burn ? 0.8 : 0,
    l.vignette,
  ];
}

/**
 * The chosen look, and eleven more from the same film that are as different
 * from each other as that film allows: push, pull, warm, cool, faded, leaked.
 */
export function alike(seed: number, next = fresh) {
  const { family } = develop(seed);
  const pool = Array.from({ length: 48 }, () => seedFor(family, next))
    .filter((s) => s !== seed)
    .map((s) => ({ seed: s, at: character(s), far: Infinity }));
  const picked = [seed];
  let last = character(seed);
  while (picked.length < FRAMES) {
    for (const p of pool)
      p.far = Math.min(
        p.far,
        p.at.reduce((d, x, i) => d + (x - last[i]) ** 2, 0),
      );
    const best = pool.reduce((a, b) => (b.far > a.far ? b : a));
    picked.push(best.seed);
    last = best.at;
    best.far = -1;
  }
  return picked;
}

/**
 * Looks saved before new films were added may now replay on another film.
 * They move to a look on the film they were saved with.
 */
export function rematch<T extends { seed: number; name: string }>(look: T): T {
  const film = look.name.split(" ")[0];
  const now = develop(look.seed);
  if (now.name === film) return look;
  const family = families.findIndex((f) => f.name === film);
  if (family < 0) return look;
  let n = look.seed;
  const seed = seedFor(family, () => (n = (n + 0x9e3779b9) >>> 0));
  return { ...look, seed, name: film + " " + develop(seed).iso };
}

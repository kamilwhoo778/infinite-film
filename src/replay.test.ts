import { describe, expect, it } from "vitest";
import { develop } from "./engine";
import { photoName } from "./names";

/**
 * A seed is the whole recipe. Saved looks, export file names and the landing
 * page's showcase images all depend on a seed developing the same way forever,
 * so every parameter of these seeds is pinned in a snapshot.
 */
/** Nine digits: far finer than any visible change, coarse enough for any CPU. */
const rounded = (value: unknown): unknown =>
  typeof value === "number"
    ? Number(value.toPrecision(9))
    : Array.isArray(value)
      ? value.map(rounded)
      : value && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value).map(([k, v]) => [k, rounded(v)]),
          )
        : value;
const pinned = [0, 1, 1168, 1770, 3695, 15432, 0xdeadbeef, 0xffffffff];

describe("seed replay", () => {
  it.each(pinned)("develops seed %i exactly as before", (seed) => {
    expect(rounded(develop(seed))).toMatchSnapshot();
  });

  it("keeps the films the landing page shows", () => {
    // Landing.svelte: the plaza photo was developed from these seeds.
    const film = (seed: number) => develop(seed).name + " " + develop(seed).iso;
    expect(film(1168)).toBe("Amber 400");
    expect(film(1770)).toBe("Neon 800");
    expect(film(3695)).toBe("Grit 400");
  });

  it("turns the code in a file name back into its seed", () => {
    for (const seed of pinned) {
      const name = photoName(develop(seed));
      const code = name.match(/_([0-9a-z]+)\.jpg$/)![1];
      expect(parseInt(code, 36)).toBe(seed);
      expect(develop(parseInt(code, 36))).toStrictEqual(develop(seed));
    }
  });
});

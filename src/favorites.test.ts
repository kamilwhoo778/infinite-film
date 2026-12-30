import { describe, expect, it } from "vitest";
import {
  add,
  clean,
  code,
  LIMIT,
  merge,
  remove,
  type Favorite,
} from "./favorites";
import { develop } from "./engine";

const look = (seed: number, created: string): Favorite => ({
  seed,
  name: "Aster 400",
  opacity: 80,
  frame: true,
  created,
});

describe("favorites", () => {
  it("drops malformed entries and normalises the rest", () => {
    const list = clean([
      null,
      { seed: -1, name: "Bad" },
      { seed: 2 ** 32, name: "Too big" },
      { seed: 5, name: "" },
      {
        seed: "42",
        name: "Brenne 400",
        opacity: 140,
        frame: false,
        created_at: "2026-12-01T00:00:00Z",
      },
    ]);
    expect(list).toEqual([
      {
        seed: 42,
        name: "Brenne 400",
        opacity: 100,
        frame: false,
        created: "2026-12-01T00:00:00Z",
      },
    ]);
    expect(clean("nonsense")).toEqual([]);
  });

  it("keeps one entry per seed, newest first", () => {
    const old = look(1, "2026-01-01T00:00:00Z");
    const list = add(
      [old, look(2, "2026-02-01T00:00:00Z")],
      look(1, "2026-03-01T00:00:00Z"),
    );
    expect(list.map((f) => [f.seed, f.created])).toEqual([
      [1, "2026-03-01T00:00:00Z"],
      [2, "2026-02-01T00:00:00Z"],
    ]);
    expect(remove(list, 1).map((f) => f.seed)).toEqual([2]);
  });

  it("caps the list", () => {
    const many = Array.from({ length: LIMIT + 5 }, (_, i) =>
      look(i, new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString()),
    );
    expect(merge(many, [])).toHaveLength(LIMIT);
  });

  it("keeps every setting through storage", () => {
    const full: Favorite = {
      seed: 1168,
      name: "Amber 400",
      opacity: 80,
      frame: true,
      border: "35mm",
      grain: 150,
      damage: 0,
      exposure: 125,
      warmth: 60,
      format: "4:5",
      created: "2026-12-30T12:00:00.000Z",
    };
    const stored = JSON.parse(JSON.stringify([full]));
    expect(clean(stored)).toEqual([full]);
    for (const format of ["original", "4:5", "1:1", "9:16", "cinema"])
      expect(clean([{ ...full, format }])[0].format).toBe(format);
    expect(clean([{ ...full, format: "2:1", border: "polaroid" }])[0]).toEqual({
      ...full,
      format: undefined,
      border: undefined,
    });
  });

  it("replays the same recipe from a saved seed", () => {
    const seed = 0xdeadbeef;
    expect(develop(seed)).toEqual(develop(seed));
    expect(code(seed)).toBe(develop(seed).code);
  });
});

import { expect, test } from "vitest";
import { develop, families } from "./engine";
import { alike, FRAMES, newRoll, rematch } from "./roll";

test("a roll holds twelve different films", () => {
  for (let i = 0; i < 40; i++) {
    const films = newRoll().map((s) => develop(s).family);
    expect(films).toHaveLength(FRAMES);
    expect(new Set(films).size).toBe(FRAMES);
  }
});

test("more like this stays on the film and keeps the chosen frame first", () => {
  const [seed] = newRoll();
  const more = alike(seed);
  expect(more[0]).toBe(seed);
  expect(new Set(more).size).toBe(FRAMES);
  expect(new Set(more.map((s) => develop(s).family)).size).toBe(1);
});

test("old saved looks keep their film, and settle", () => {
  for (const f of families) {
    const moved = rematch({ seed: 12345, name: f.name + " 400" });
    expect(develop(moved.seed).name).toBe(f.name);
    expect(rematch(moved)).toEqual(moved);
  }
});

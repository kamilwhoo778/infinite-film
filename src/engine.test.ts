import { describe, it, expect } from "vitest";
import { describe as about, develop, families, frames } from "./engine";
describe("film developer", () => {
  it("replays all characteristics from a seed", () => {
    for (const seed of [0, 15432, 0xffffffff]) {
      expect(develop(seed)).toStrictEqual(develop(seed));
      expect(develop(seed).code).not.toEqual(develop(seed + 1).code);
    }
  });
  it("bounds colour, grain and exposure across every family", () => {
    const samples = Array.from({ length: 2048 }, (_, i) => develop(i));
    expect(new Set(samples.map((l) => l.family)).size).toBe(6);
    expect(new Set(samples.map((l) => l.frame))).toEqual(new Set(frames));
    expect(
      samples.every(
        (l) =>
          [100, 200, 400, 800, 1600, 3200].includes(l.iso) &&
          l.toe > 0 &&
          l.toe < 0.14 &&
          l.grain > 0 &&
          l.grain < 0.14 &&
          l.contrast >= -0.22 &&
          l.contrast <= 0.77 &&
          l.saturation >= 0 &&
          l.saturation < 1.3 &&
          Math.abs(l.warmth) < 0.09 &&
          l.leak <= 0.38 &&
          l.burn <= 0.58 &&
          l.frameNo >= 1 &&
          l.frameNo <= 36,
      ),
    ).toBe(true);
    expect(
      samples
        .filter((l) => l.family === 4)
        .every((l) => l.saturation === 0 && l.warmth === 0),
    ).toBe(true);
  });
  it("describes every look with its family and ISO", () => {
    for (let i = 0; i < 500; i++) {
      const look = develop(i);
      const text = about(look);
      expect(text.kind).toBe(families[look.family].kind);
      expect(text.tags[0]).toBe("ISO " + look.iso);
      expect(text.tags.includes("Light leak")).toBe(look.leak > 0);
    }
  });
});

import { describe, it, expect } from "vitest";
import { describe as about, develop, expose, families, frames } from "./engine";

describe("film developer", () => {
  it("replays all characteristics from a seed", () => {
    for (const seed of [0, 15432, 0xffffffff]) {
      expect(develop(seed)).toStrictEqual(develop(seed));
      expect(develop(seed).code).not.toEqual(develop(seed + 1).code);
    }
  });

  it("uses every stock, ISO and frame, within sane bounds", () => {
    const samples = Array.from({ length: 4096 }, (_, i) => develop(i));
    expect(new Set(samples.map((l) => l.family)).size).toBe(families.length);
    expect(new Set(samples.map((l) => l.frame))).toEqual(new Set(frames));
    for (const l of samples) {
      const stock = families[l.family];
      expect(stock.isos).toContain(l.iso);
      expect(l.mixer).toHaveLength(9);
      expect(l.curve.every((k) => k > 0.65 && k < 2.3)).toBe(true);
      expect(l.lift.every((x) => x >= 0 && x < 0.25)).toBe(true);
      expect(l.gain.every((x) => x >= 0.5 && x <= 1)).toBe(true);
      expect(l.grain).toBeGreaterThan(0.06);
      expect(l.grain).toBeLessThan(0.5);
      expect(l.grainDensity).toBeGreaterThan(200);
      expect(l.grainDensity).toBeLessThan(1400);
      expect(Math.abs(l.exposure)).toBeLessThan(1.4);
      expect(l.leak).toBeLessThanOrEqual(0.9);
      expect(l.burn).toBeLessThanOrEqual(0.8);
      expect(l.frameNo).toBeGreaterThanOrEqual(1);
      expect(l.frameNo).toBeLessThanOrEqual(36);
    }
  });

  it("keeps black and white stocks neutral", () => {
    const mono = Array.from({ length: 2048 }, (_, i) => develop(i)).filter(
      (l) => l.mono,
    );
    expect(mono.length).toBeGreaterThan(0);
    for (const l of mono) {
      expect(l.chroma).toBe(0);
      expect(families[l.family].sat).toBe(0);
    }
  });

  it("gives faster film coarser grain", () => {
    const grit = families.findIndex((f) => f.name === "Grit");
    const rolls = Array.from({ length: 4096 }, (_, i) => develop(i)).filter(
      (l) => l.family === grit,
    );
    const at = (iso: number) => {
      const r = rolls.filter((l) => l.iso === iso);
      return r.reduce((s, l) => s + l.grainDensity, 0) / r.length;
    };
    expect(at(1600)).toBeLessThan(at(400));
  });

  it("describes every look with its stock, inspiration and ISO", () => {
    for (let i = 0; i < 500; i++) {
      const look = develop(i);
      const text = about(look);
      expect(text.kind).toBe(families[look.family].kind);
      expect(text.inspired).toContain(families[look.family].inspired);
      expect(text.tags[0]).toBe("ISO " + look.iso);
      expect(text.tags.includes("Light leak")).toBe(look.leak > 0);
    }
  });

  it("exposes a negative the way film reacts", () => {
    const look = develop(
      Array.from({ length: 500 }, (_, i) => i).find(
        (i) => !develop(i).slide && !develop(i).mono,
      )!,
    );
    const over = expose(look, 2),
      under = expose(look, -2);
    expect(over.grain).toBeLessThan(look.grain);
    expect(under.grain).toBeGreaterThan(look.grain);
    expect(over.sat).toBeGreaterThan(under.sat);
    expect(under.lift[0]).toBeGreaterThan(look.lift[0]);
    expect(expose(look, 0)).toMatchObject({
      exposure: look.exposure,
      grain: look.grain,
      sat: look.sat,
    });
  });
});

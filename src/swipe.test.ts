import { describe, it, expect } from "vitest";
import { rubberBand, swipeStep } from "./swipe";

describe("swipeStep", () => {
  it("moves left to the next look and right to the one before", () => {
    expect(swipeStep(-61, 0, 1000)).toBe(1);
    expect(swipeStep(61, 0, 1000)).toBe(-1);
  });
  it("springs back from a slow short drag", () => {
    expect(swipeStep(-60, 0, 1000)).toBe(0);
    expect(swipeStep(40, 5, 400)).toBe(0);
  });
  it("commits a short fast flick", () => {
    expect(swipeStep(-40, 2, 100)).toBe(1);
    expect(swipeStep(30, 0, 90)).toBe(-1);
    expect(swipeStep(30, 0, 100)).toBe(0);
  });
  it("ignores mostly vertical swipes", () => {
    expect(swipeStep(-100, 120, 1000)).toBe(0);
    expect(swipeStep(80, -80, 50)).toBe(0);
  });
  it("does not divide by zero", () => {
    expect(swipeStep(-20, 0, 0)).toBe(0);
  });
});

describe("rubberBand", () => {
  it("follows the finger 1:1 up to 120 px", () => {
    for (const dx of [0, 10, -50, 120, -120]) expect(rubberBand(dx)).toBe(dx);
  });
  it("resists past 120 px, stays continuous and keeps growing", () => {
    expect(rubberBand(121)).toBeCloseTo(121, 0);
    expect(rubberBand(200)).toBeLessThan(200);
    expect(rubberBand(200)).toBeGreaterThan(120);
    expect(rubberBand(400)).toBeGreaterThan(rubberBand(200));
    expect(rubberBand(10000)).toBeLessThan(240);
    expect(rubberBand(-300)).toBe(-rubberBand(300));
  });
});

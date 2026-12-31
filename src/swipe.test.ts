import { describe, it, expect } from "vitest";
import { dragged, rowRelease, rubberBand, swipeStep } from "./swipe";

describe("dragged", () => {
  it("a mouse drag across a Saved row is not a click on it", () => {
    // USABILITY.md #1: 85% to 35% of a 492 px row.
    expect(dragged(-246, 0)).toBe(true);
    expect(dragged(0, 12)).toBe(true);
    expect(dragged(8, 0)).toBe(true);
  });
  it("a click that wobbles a few pixels still counts", () => {
    expect(dragged(0, 0)).toBe(false);
    expect(dragged(3, -4)).toBe(false);
    expect(dragged(-7, 0)).toBe(false);
  });
});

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
  it("ignores a quick tap jitter that is too short to be a flick", () => {
    expect(swipeStep(-9, 0, 20)).toBe(0);
    expect(swipeStep(24, 0, 10)).toBe(0);
    expect(swipeStep(-25, 0, 10)).toBe(1);
  });
  it("ignores mostly vertical swipes", () => {
    expect(swipeStep(-100, 120, 1000)).toBe(0);
    expect(swipeStep(80, -80, 50)).toBe(0);
  });
  it("does not divide by zero", () => {
    expect(swipeStep(-20, 0, 0)).toBe(0);
  });
});

describe("rowRelease", () => {
  it("a tap keeps whichever row was open", () => {
    expect(rowRelease(3, -3, 7, undefined)).toBeUndefined();
    expect(rowRelease(-7, -87, 7, 7)).toBe(7);
    expect(rowRelease(5, 0, 7, 9)).toBe(9);
  });
  it("a drag past 40 px opens the row, a shorter one closes it", () => {
    expect(rowRelease(-50, -50, 7, undefined)).toBe(7);
    expect(rowRelease(-30, -30, 7, 7)).toBeUndefined();
    expect(rowRelease(60, -20, 7, 7)).toBeUndefined();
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

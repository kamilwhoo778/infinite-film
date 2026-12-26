import { expect, test } from "vitest";
import { bitrate, steady } from "./rate";

test("frame rates settle on the one the camera aimed for", () => {
  expect(steady(29.97)).toBeCloseTo(30000 / 1001);
  expect(steady(30)).toBe(30);
  expect(steady(23.976)).toBeCloseTo(24000 / 1001);
  expect(steady(27.4)).toBe(30);
  expect(steady(59.1)).toBe(30);
  expect(steady(240)).toBe(30);
  expect(steady(50)).toBe(25);
  expect(steady(NaN)).toBe(30);
});

test("bitrate follows the picture and stays within limits", () => {
  expect(bitrate(1280, 720, 30)).toBe(13824000);
  expect(bitrate(320, 240, 24)).toBe(6e6);
  expect(bitrate(3840, 2160, 60)).toBe(40e6);
});

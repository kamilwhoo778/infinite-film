import { describe, expect, it } from "vitest";
import { code } from "./favorites";
import { parseLook } from "./look";

describe("shared look codes", () => {
  it("reads back the code shown in Saved", () => {
    for (const seed of [0, 1, 1168, 1770, 3695, 0xffffffff])
      expect(parseLook(code(seed))).toBe(seed);
    expect(parseLook("SX")).toBe(parseLook("sx"));
  });

  it("rejects anything but 1-7 base-36 characters in the seed range", () => {
    for (const bad of [
      null,
      undefined,
      "",
      "12345678",
      "zzzzzzz",
      "-1",
      "1.5",
      "a b",
      "<script>",
    ])
      expect(parseLook(bad)).toBeUndefined();
  });
});

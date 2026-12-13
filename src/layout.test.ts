import { it, expect } from "vitest";
import { frames } from "./engine";
import { fit, paper } from "./layout";

it.each(frames)("%s keeps every source pixel inside the paper", (frame) => {
  for (const [w, h] of [
    [4032, 3024],
    [1280, 1920],
    [2048, 2048],
    [5027, 651],
    [321, 3000],
  ]) {
    for (const opacity of [0, 0.01, 0.5, 1]) {
      const layout = paper(w, h, frame, opacity);
      expect(layout.width - layout.left * 2).toBe(w);
      expect(layout.height - layout.top - layout.bottom).toBe(h);
      if (opacity === 0) expect([layout.width, layout.height]).toEqual([w, h]);
      for (const [vw, vh] of [
        [320, 400],
        [375, 500],
        [667, 220],
        [1440, 720],
        [1920, 920],
      ]) {
        const rect = fit(vw, vh, layout.aspect);
        expect(rect.width).toBeLessThan(vw);
        expect(rect.height).toBeLessThan(vh);
        expect(rect.width / rect.height).toBeCloseTo(layout.aspect);
      }
    }
  }
});

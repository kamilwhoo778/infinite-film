import { describe, it, expect } from "vitest";
import { center, cropStart } from "./controls";
import { aspectOf, cropRect, formats } from "./crop";

describe("shape without the modal", () => {
  const moved = { x: 0.1, y: 0.9 };
  it('tapping "4:5" gives the crop of "open crop, press Done"', () => {
    for (const f of formats) {
      if (!f.aspect) continue;
      // Tap: applied at once from the editor's start for a new shape.
      const tapped = cropRect(
        4000,
        3000,
        aspectOf(f.id),
        cropStart("original", f.id, moved),
      );
      // Editor opened on a new shape starts at center(); Done without a drag keeps it.
      const done = cropRect(4000, 3000, aspectOf(f.id), center());
      expect(tapped).toEqual(done);
    }
  });
  it("Position Crop… reopens at the position already chosen", () => {
    expect(cropStart("4:5", "4:5", moved)).toEqual(moved);
    expect(cropStart("1:1", "4:5", moved)).toEqual(center());
  });
});

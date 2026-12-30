import { describe, expect, it } from "vitest";
import { baseName, photoName, videoName, withSource } from "./names";

describe("export names", () => {
  it("keeps the camera's file name, made safe", () => {
    expect(baseName("DSC_0042.JPG")).toBe("DSC_0042");
    expect(baseName("Výlet 2026 (1).heic")).toBe("Výlet-2026-1-");
    expect(baseName("a/b\\c:d.tar.gz")).toBe("a-b-c-d-tar");
    expect(baseName("x".repeat(80) + ".jpg")).toHaveLength(60);
  });

  it("names a photo by film, ISO and seed code", () => {
    expect(photoName({ name: "Sorrel", iso: 400, code: "1xecjc" })).toBe(
      "sorrel-400_1xecjc.jpg",
    );
  });

  it("names a video by stock and seed code", () => {
    expect(videoName("Snap 800", "rdgdm1", "mp4")).toBe("snap-800_rdgdm1.mp4");
  });

  it("puts the original name first only when there is one", () => {
    expect(withSource("DSC_0042", "sorrel-400_1xecjc.jpg")).toBe(
      "DSC_0042_sorrel-400_1xecjc.jpg",
    );
    expect(withSource("", "sorrel-400_1xecjc.jpg")).toBe(
      "sorrel-400_1xecjc.jpg",
    );
  });
});

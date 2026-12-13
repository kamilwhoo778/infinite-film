import type { Look } from "./engine";

// Frames extend the paper. The negative always occupies exactly w × h pixels.
export function paper(
  w: number,
  h: number,
  frame: Look["frame"],
  strength: number,
) {
  const s = Math.min(w, h) * strength;
  const top = Math.round(
    s * { clean: 0, instant: 0.043, "35mm": 0.077, "120": 0.032 }[frame],
  );
  const bottom = frame === "instant" ? Math.round(s * 0.157) : top;
  const left = frame === "35mm" ? Math.round(s * 0.022) : top;
  const width = w + 2 * left,
    height = h + top + bottom;
  return {
    width,
    height,
    left,
    top,
    bottom,
    aspect: width / height,
    inset: [left / width, bottom / height, w / width, h / height],
  };
}
export function fit(w: number, h: number, aspect: number) {
  const width = Math.min(w * 0.93, h * 0.91 * aspect);
  return { width, height: width / aspect };
}

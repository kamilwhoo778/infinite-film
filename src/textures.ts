import { surface } from "./canvas";
import { paper } from "./layout";
import { CanvasTexture, SRGBColorSpace } from "three";
import { generator, type Look } from "./engine";

export function artwork(
  w: number,
  h: number,
  paint: (
    c: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
  ) => void,
  srgb = false,
) {
  const canvas = surface(w, h);
  const c = canvas.getContext("2d")!;
  paint(c);
  const tex = new CanvasTexture(canvas);
  if (srgb) tex.colorSpace = SRGBColorSpace;
  return tex;
}

export function printLabel() {
  return artwork(
    3072,
    1408,
    (c) => {
      const red = "#f4491a",
        ink = "#141412",
        paper = "#fff6df";
      c.fillStyle = paper;
      c.fillRect(0, 0, 3072, 1408);
      c.fillStyle = red;
      c.fillRect(0, 0, 3072, 690);
      c.fillStyle = ink;
      c.fillRect(0, 1130, 3072, 278);
      c.translate(1536, 0);
      c.textAlign = "center";
      c.fillStyle = ink;
      c.lineWidth = 44;
      c.beginPath();
      c.moveTo(0, 230);
      c.bezierCurveTo(-232, -110, -232, 570, 0, 230);
      c.bezierCurveTo(232, -110, 232, 570, 0, 230);
      c.strokeStyle = ink;
      c.stroke();
      c.font = "900 160px Arial";
      c.fillText("Infinite Film", 0, 566, 800);
      c.fillRect(-421, 743, 842, 9);
      c.textAlign = "left";
      c.font = "900 283px Arial";
      c.fillText("400", -426, 1028, 480);
      c.font = "bold 59px Arial";
      c.fillText("COLOR", 116, 861);
      c.fillText("NEGATIVE", 116, 933, 310);
      c.font = "bold 54px Arial";
      c.fillText("C – 41", 116, 1022);
      c.fillRect(-421, 1070, 842, 9);
      c.fillStyle = paper;
      c.font = "bold 82px Arial";
      c.fillText("35mm", -410, 1307);
      c.fillStyle = red;
      c.fillRect(153, 1168, 257, 174);
      c.fillStyle = ink;
      c.font = "900 123px Arial";
      c.fillText("36", 210, 1298);
      for (let i = 0; i < 3; i++) {
        c.fillStyle = paper;
        c.fillRect(-86 + i * 52, 1224, 29, 81);
      }
      for (const sign of [-1, 1]) {
        c.save();
        c.translate(sign * 630, 0);
        c.fillStyle = ink;
        c.fillRect(-9, 0, 9, 1130);
        c.translate(sign * 154, 712);
        c.rotate(-Math.PI / 2);
        const rand = generator(5);
        let x = -372;
        while (x < 535) {
          const w = rand() * 11 + 2;
          c.fillRect(x, -81, w, 162);
          x += w + rand() * 9 + 3;
        }
        c.font = "bold 37px Arial";
        c.fillText("IF  400    135 – 36   •   24 × 36 mm", -376, 144);
        c.restore();
      }
      const rand = generator(300);
      for (let i = 0; i < 95000; i++) {
        c.fillStyle = rand() < 0.5 ? "#12090019" : "#ffffff21";
        c.fillRect(rand() * 3072 - 1536, rand() * 1408, 2, 2);
      }
    },
    true,
  );
}

export function dust(l: Look, aspect: number) {
  const w = Math.max(1, Math.round(2048 * Math.min(aspect, 1))),
    h = Math.max(1, Math.round(2048 / Math.max(1, aspect)));
  const s = Math.min(w, h);
  return artwork(w, h, (c) => {
    const rand = generator(l.seed ^ 823);
    // Silver dust, occasional emulsion scratches and a loose fibre.
    for (let i = 0; i < 260; i++) {
      c.fillStyle =
        rand() < 0.65 ? "rgba(255,244,218,.5)" : "rgba(34,20,16,.36)";
      c.beginPath();
      c.ellipse(
        rand() * w,
        rand() * h,
        rand() * s * 0.0017,
        rand() * s * 0.00085,
        rand() * 6,
        0,
        7,
      );
      c.fill();
    }
    c.lineWidth = s * 0.0009;
    c.strokeStyle = "#ffedd740";
    for (let i = 0; i < 7; i++) {
      const x = rand() * w,
        y = rand() * h;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + (rand() - 0.5) * s * 0.01, y + s * rand() * 0.45);
      c.stroke();
    }
    if (rand() < 0.75) {
      const x = w * rand(),
        y = h * rand();
      c.strokeStyle = "#160c084a";
      c.beginPath();
      c.moveTo(x, y);
      c.bezierCurveTo(
        x + s * 0.018,
        y + s * 0.012,
        x - s * 0.015,
        y + s * 0.027,
        x + s * 0.009,
        y + s * 0.038,
      );
      c.stroke();
    }
  });
}
export function edge(l: Look, width: number, height: number) {
  const sheet = paper(width, height, l.frame, 1);
  const scale = 2048 / Math.max(sheet.width, sheet.height);
  const w = Math.max(1, Math.round(sheet.width * scale)),
    h = Math.max(1, Math.round(sheet.height * scale));
  const s = Math.min(width, height) * scale;
  const t = sheet.top * scale;
  return artwork(w, h, (c) => {
    const instant = l.frame === "instant",
      perf = l.frame === "35mm";
    c.fillStyle = instant ? "#fcf8ed" : "#17130f";
    c.fillRect(0, 0, w, h);
    if (instant) return;
    const pitch = s * 0.127;
    for (let i = 0; i < 2; i++) {
      c.save();
      if (i) {
        c.translate(w, h);
        c.rotate(Math.PI);
      }
      if (perf) {
        c.fillStyle = "#efe5cf";
        const n = Math.max(1, Math.floor(w / pitch));
        for (let j = 0; j < n; j++) {
          c.beginPath();
          c.roundRect(
            ((j + 0.5) * w) / n - s * 0.026,
            s * 0.011,
            s * 0.052,
            s * 0.031,
            s * 0.006,
          );
          c.fill();
        }
      }
      c.fillStyle = "#ef9a48";
      c.font = "bold " + s * 0.018 + "px monospace";
      const y = t - s * 0.009;
      c.fillText("▸  " + l.name.toUpperCase() + "  " + l.iso, s * 0.063, y);
      c.fillText(String(l.frameNo).padStart(2, "0") + " A", w * 0.5, y);
      c.fillText("IF " + l.code.toUpperCase(), w - s * 0.185, y);
      c.restore();
    }
  });
}

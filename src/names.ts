/** File names for exports. The seed code at the end replays the look. */
import type { Look } from "./engine";

/** The user's file name, without extension, safe to put in a download name. */
export const baseName = (fileName: string) =>
  fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[^\p{L}\p{N}_-]+/gu, "-")
    .slice(0, 60);

/** `amber-400_00rs3k.jpg`: film, ISO and the base-36 seed code. */
export const photoName = (look: Pick<Look, "name" | "iso" | "code">) =>
  look.name.toLowerCase() + "-" + look.iso + "_" + look.code + ".jpg";

/** `snap-800_00rs3k.mp4`: the stock as shown, the seed code, the container. */
export const videoName = (stock: string, code: string, extension: string) =>
  stock.toLowerCase().replace(/\s+/g, "-") + "_" + code + "." + extension;

/** Puts the original file name in front, so a shoot stays in order. */
export const withSource = (source: string, name: string) =>
  source ? source + "_" + name : name;

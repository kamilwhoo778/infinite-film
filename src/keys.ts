/** What a key press asks the editor to do. The editor decides if it can. */
export type KeyAction =
  | "next"
  | "previous"
  | "undo"
  | "redo"
  | "help"
  | "newRoll"
  | "save"
  | "heart"
  | "before"
  | "zoom"
  | "fit"
  | "open";

export interface KeyPress {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
}

export interface KeyContext {
  /** A photo or video is loaded. */
  ready: boolean;
  /** The 100% view is open. */
  zoomed: boolean;
  /**
   * What has focus: a text input, a slider (range input), a button, or
   * anything else. A slider keeps its arrow keys; every other key still works.
   */
  focus: "input" | "range" | "button" | "other";
}

/**
 * Maps a key press to an editor action, or undefined to leave it to the
 * browser. ⌘ and Ctrl are treated alike. Browser keys stay free: ⌘1–⌘9
 * (tabs), ⌘0 / ⌘+ / ⌘− (page zoom) are never taken.
 */
export function keyAction(e: KeyPress, at: KeyContext): KeyAction | undefined {
  const key = e.key.toLowerCase();
  if (e.metaKey || e.ctrlKey) {
    if (e.altKey) return;
    // ⇧⌘Z and Ctrl+Y redo, as in Lightroom and Canva.
    if (e.shiftKey)
      return at.ready && key === "z" && at.focus !== "input"
        ? "redo"
        : undefined;
    if (key === "o") return "open";
    if (!at.ready) return;
    if (key === "z") return "undo";
    if (key === "y" && e.ctrlKey && !e.metaKey && at.focus !== "input")
      return "redo";
    if (key === "s" && !e.repeat) return "save";
    return;
  }
  if (e.altKey || e.repeat || at.focus === "input") return;
  if (at.zoomed && (key === "escape" || key === "0")) return "fit";
  if (key === "?") return "help";
  if ((key === " " || key === "enter") && at.focus !== "button") return "next";
  if (!at.ready) return;
  if (at.focus === "range" && key.startsWith("arrow")) return;
  if (key === "arrowright") return "next";
  if (key === "arrowleft") return "previous";
  if (key === "r") return "newRoll";
  if (key === "s") return "save";
  if (key === "l") return "heart";
  if (key === "b") return "before";
  if (key === "z" && !at.zoomed) return "zoom";
}

/** True when releasing this key should end a held Before. */
export const endsBefore = (e: KeyPress) => e.key.toLowerCase() === "b";

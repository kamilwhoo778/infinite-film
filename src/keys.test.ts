import { describe, expect, it } from "vitest";
import { endsBefore, keyAction, type KeyContext } from "./keys";

const ready: KeyContext = { ready: true, zoomed: false, focus: "other" };
const press = (key: string, more = {}, at: Partial<KeyContext> = {}) =>
  keyAction({ key, ...more }, { ...ready, ...at });

describe("editor keys", () => {
  it("keeps the existing single keys", () => {
    expect(press("ArrowRight")).toBe("next");
    expect(press("ArrowLeft")).toBe("previous");
    expect(press("r")).toBe("newRoll");
    expect(press("R", { shiftKey: true })).toBe("newRoll");
    expect(press("s")).toBe("save");
    expect(press("l")).toBe("heart");
  });

  it("Space and Enter go to the next look, except on a focused button", () => {
    expect(press(" ")).toBe("next");
    expect(press("Enter")).toBe("next");
    expect(press(" ", {}, { focus: "button" })).toBeUndefined();
    expect(press("Enter", {}, { focus: "button" })).toBeUndefined();
  });

  it("B holds Before, and only B ends it", () => {
    expect(press("b")).toBe("before");
    expect(press("b", { repeat: true })).toBeUndefined();
    expect(endsBefore({ key: "b" })).toBe(true);
    expect(endsBefore({ key: " " })).toBe(false);
  });

  it("Z opens 100%, Esc and 0 go back to fit", () => {
    expect(press("z")).toBe("zoom");
    expect(press("z", {}, { zoomed: true })).toBeUndefined();
    expect(press("Escape", {}, { zoomed: true })).toBe("fit");
    expect(press("0", {}, { zoomed: true })).toBe("fit");
    expect(press("Escape")).toBeUndefined();
    expect(press("0")).toBeUndefined();
  });

  it("⌘ and Ctrl shortcuts", () => {
    for (const mod of [{ metaKey: true }, { ctrlKey: true }]) {
      expect(press("o", mod)).toBe("open");
      expect(press("o", mod, { ready: false })).toBe("open");
      expect(press("s", mod)).toBe("save");
      expect(press("z", mod)).toBe("undo");
      expect(press("z", { ...mod, shiftKey: true })).toBe("redo");
      expect(press("z", { ...mod, shiftKey: true }, { ready: false })).toBe(
        undefined,
      );
      expect(press("o", { ...mod, shiftKey: true })).toBeUndefined();
    }
    expect(press("y", { ctrlKey: true })).toBe("redo");
    // ⌘Y is the browser's history on a Mac.
    expect(press("y", { metaKey: true })).toBeUndefined();
  });

  it("? opens the shortcut list, with or without a photo", () => {
    expect(press("?", { shiftKey: true })).toBe("help");
    expect(press("?", { shiftKey: true }, { ready: false })).toBe("help");
    expect(press("?", {}, { focus: "input" })).toBeUndefined();
  });

  it("leaves browser shortcuts alone", () => {
    for (const key of ["1", "5", "9", "0", "+", "=", "-", "r", "l", "t", "w"]) {
      expect(press(key, { metaKey: true })).toBeUndefined();
      expect(press(key, { ctrlKey: true })).toBeUndefined();
    }
  });

  it("ignores keys typed into an input", () => {
    for (const key of ["ArrowLeft", "ArrowRight", " ", "r", "s", "b", "z", "0"])
      expect(press(key, {}, { focus: "input" })).toBeUndefined();
  });

  it("a focused slider keeps its arrows; letter keys still work", () => {
    const range = { focus: "range" as const };
    expect(press("ArrowLeft", {}, range)).toBeUndefined();
    expect(press("ArrowRight", {}, range)).toBeUndefined();
    expect(press("b", {}, range)).toBe("before");
    expect(press("z", {}, range)).toBe("zoom");
    expect(press("s", {}, range)).toBe("save");
    expect(press("l", {}, range)).toBe("heart");
    expect(press("r", {}, range)).toBe("newRoll");
    expect(press("0", {}, { ...range, zoomed: true })).toBe("fit");
  });

  it("needs a loaded photo for photo actions", () => {
    const empty = { ready: false };
    for (const key of ["ArrowRight", "r", "s", "l", "b", "z"])
      expect(press(key, {}, empty)).toBeUndefined();
    expect(press("s", { metaKey: true }, empty)).toBeUndefined();
    expect(press("z", { ctrlKey: true }, empty)).toBeUndefined();
  });

  it("ignores Alt and held-down repeats", () => {
    expect(press("r", { altKey: true })).toBeUndefined();
    expect(press("ArrowRight", { repeat: true })).toBeUndefined();
    expect(press("s", { metaKey: true, repeat: true })).toBeUndefined();
  });
});

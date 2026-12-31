import { describe, expect, it } from "vitest";
import { History } from "./history";

type State = { seed: number; grain: number; frame: string; format: string };
const start: State = {
  seed: 1,
  grain: 100,
  frame: "clean",
  format: "original",
};

/** Plays edits the way the editor does: record the state, then change it. */
function editor() {
  const history = new History<State>();
  let now = start;
  return {
    history,
    get now() {
      return now;
    },
    edit(change: Partial<State>) {
      history.record(now);
      now = { ...now, ...change };
    },
    undo() {
      now = history.undo(now) ?? now;
    },
    redo() {
      now = history.redo(now) ?? now;
    },
  };
}

describe("undo and redo", () => {
  it("undoes every kind of edit, newest first, back to the start", () => {
    const e = editor();
    e.edit({ seed: 2 });
    e.edit({ grain: 140 });
    e.edit({ frame: "35mm" });
    e.edit({ format: "4:5" });
    e.undo();
    expect(e.now).toEqual({
      seed: 2,
      grain: 140,
      frame: "35mm",
      format: "original",
    });
    e.undo();
    expect(e.now.frame).toBe("clean");
    e.undo();
    expect(e.now.grain).toBe(100);
    e.undo();
    expect(e.now).toEqual(start);
    expect(e.history.canUndo).toBe(false);
    e.undo();
    expect(e.now).toEqual(start);
  });

  it("redoes what was undone, in order", () => {
    const e = editor();
    e.edit({ seed: 2 });
    e.edit({ grain: 60 });
    e.undo();
    e.undo();
    expect(e.history.canRedo).toBe(true);
    e.redo();
    expect(e.now).toEqual({ ...start, seed: 2 });
    e.redo();
    expect(e.now).toEqual({ ...start, seed: 2, grain: 60 });
    expect(e.history.canRedo).toBe(false);
    e.redo();
    expect(e.now.grain).toBe(60);
  });

  it("a new edit after an undo drops the redo", () => {
    const e = editor();
    e.edit({ seed: 2 });
    e.undo();
    e.edit({ grain: 10 });
    expect(e.history.canRedo).toBe(false);
    e.undo();
    expect(e.now).toEqual(start);
  });

  it("only looks changed: undo walks back the looks, as before", () => {
    const e = editor();
    for (const seed of [2, 3, 4]) e.edit({ seed });
    const seen = [];
    while (e.history.canUndo) {
      e.undo();
      seen.push(e.now.seed);
    }
    expect(seen).toEqual([3, 2, 1]);
  });

  it("keeps the newest steps up to its limit", () => {
    const history = new History<number>(3);
    for (const n of [1, 2, 3, 4, 5]) history.record(n);
    expect([history.undo(6), history.undo(5), history.undo(4)]).toEqual([
      5, 4, 3,
    ]);
    expect(history.undo(3)).toBeUndefined();
  });

  it("clear empties both ways, as a new photo does", () => {
    const history = new History<number>();
    history.record(1);
    history.undo(2);
    history.clear();
    expect(history.canUndo || history.canRedo).toBe(false);
  });
});

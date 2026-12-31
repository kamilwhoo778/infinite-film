/**
 * Undo and Redo for the editor, as in Lightroom and Canva: each entry is the
 * whole picture state just before an edit. Undo hands back the state before
 * the last edit and keeps the current one for Redo; a new edit drops Redo.
 */
export class History<T> {
  #past: T[] = [];
  #future: T[] = [];
  constructor(readonly limit = 100) {}
  get canUndo() {
    return this.#past.length > 0;
  }
  get canRedo() {
    return this.#future.length > 0;
  }
  /** Call just before an edit, with the state it is about to change. */
  record(before: T) {
    const keep = Math.max(0, this.#past.length + 1 - this.limit);
    this.#past = [...this.#past.slice(keep), before];
    this.#future = [];
  }
  /** The state to go back to, or undefined when there is none. */
  undo(now: T): T | undefined {
    const state = this.#past.pop();
    if (state !== undefined) this.#future.push(now);
    return state;
  }
  redo(now: T): T | undefined {
    const state = this.#future.pop();
    if (state !== undefined) this.#past.push(now);
    return state;
  }
  clear() {
    this.#past = [];
    this.#future = [];
  }
}

import { add, clean, remove, stamp, type Favorite } from "./favorites";
import { rematch } from "./roll";

const KEY = "infinite-film-favorites";

/** Saved looks, kept in this browser. No account needed. */
export const saved = $state({ list: [] as Favorite[], error: "" });

function read() {
  try {
    return clean(JSON.parse(localStorage.getItem(KEY) ?? "[]")).map(rematch);
  } catch {
    return [];
  }
}
function write(list: Favorite[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    saved.error = "";
  } catch {
    saved.error =
      "This browser can’t keep saved looks. They last until you close the page.";
  }
}

saved.list = read();

// Keep tabs in step when a look is saved in another tab.
if (typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) saved.list = read();
  });

export const isSaved = (seed: number | undefined) =>
  seed !== undefined && saved.list.some((f) => f.seed === seed);

/** Saves the look, or removes it if it is already saved. */
export function toggle(look: Omit<Favorite, "created">) {
  const list = $state.snapshot(saved.list) as Favorite[];
  saved.list = isSaved(look.seed)
    ? remove(list, look.seed)
    : add(list, { ...look, created: stamp() });
  write($state.snapshot(saved.list) as Favorite[]);
}

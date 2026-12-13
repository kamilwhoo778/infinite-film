/** A saved look: the seed replays the recipe, opacity and frame are the user's settings. */
export type Favorite = {
  seed: number;
  name: string;
  opacity: number;
  frame: boolean;
  created: string;
};

export const LIMIT = 200;

const isSeed = (n: unknown): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 0xffffffff;

/** Keeps only well-formed entries from local storage or the server, newest first, no duplicates. */
export function clean(value: unknown): Favorite[] {
  if (!Array.isArray(value)) return [];
  const list: Favorite[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const seed = Number(item.seed);
    const name = typeof item.name === "string" ? item.name.slice(0, 60) : "";
    if (!isSeed(seed) || !name) continue;
    const opacity = Number(item.opacity);
    const created = String(item.created ?? item.created_at ?? "");
    list.push({
      seed,
      name,
      opacity: Number.isFinite(opacity)
        ? Math.max(0, Math.min(100, Math.round(opacity)))
        : 100,
      frame: item.frame !== false,
      created: Number.isNaN(Date.parse(created))
        ? new Date(0).toISOString()
        : created,
    });
  }
  return merge(list, []);
}

/** Union by seed (the first list wins on conflicts), newest first, capped at LIMIT. */
export function merge(first: Favorite[], second: Favorite[]): Favorite[] {
  const seen = new Set<number>();
  return [...first, ...second]
    .filter((f) => !seen.has(f.seed) && seen.add(f.seed))
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created))
    .slice(0, LIMIT);
}

export const add = (list: Favorite[], favorite: Favorite) =>
  merge([favorite], list);

export const remove = (list: Favorite[], seed: number) =>
  list.filter((f) => f.seed !== seed);

/** The six-character code shown in saved filenames. */
export const code = (seed: number) => seed.toString(36).padStart(6, "0");

/** Timestamp for a newly saved look. */
export const stamp = () => new Date().toISOString();

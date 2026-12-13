import { add, clean, remove, stamp, type Favorite } from "./favorites";
import { api, onUserChange, session } from "./session.svelte";

const KEY = "infinite-film-favorites";
const SELECT =
  "/favorites?select=seed,name,opacity,frame,created_at&order=created_at.desc&limit=200";

/** Saved looks: on this device for guests, in the account once signed in. */
export const saved = $state({ list: [] as Favorite[], error: "" });

function readLocal() {
  try {
    return clean(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
  } catch {
    return [];
  }
}
function writeLocal(list: Favorite[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Private mode or full storage: keep the list for this visit only.
  }
}
const row = (f: Favorite) => ({
  seed: f.seed,
  name: f.name,
  opacity: f.opacity,
  frame: f.frame,
  created_at: f.created,
});
function upload(list: Favorite[], overwrite: boolean) {
  return api("/favorites?on_conflict=user_id,seed", {
    method: "POST",
    headers: {
      Prefer:
        (overwrite
          ? "resolution=merge-duplicates"
          : "resolution=ignore-duplicates") + ",return=minimal",
    },
    body: JSON.stringify(list.map(row)),
  });
}

saved.list = readLocal();

onUserChange(async (userId) => {
  saved.error = "";
  if (!userId) {
    saved.list = readLocal();
    return;
  }
  try {
    // Looks saved as a guest move into the account on first sign-in.
    const local = readLocal();
    if (local.length) {
      await upload(local, false);
      writeLocal([]);
    }
    saved.list = clean(await api(SELECT));
  } catch {
    saved.error = "Couldn’t load your saved looks. Check your connection.";
  }
});

export const isSaved = (seed: number | undefined) =>
  seed !== undefined && saved.list.some((f) => f.seed === seed);

/** Saves the look, or removes it if it is already saved. */
export async function toggle(look: Omit<Favorite, "created">) {
  const before = $state.snapshot(saved.list) as Favorite[];
  const removing = isSaved(look.seed);
  const favorite = { ...look, created: stamp() };
  saved.list = removing ? remove(before, look.seed) : add(before, favorite);
  saved.error = "";
  try {
    if (!session.userId) writeLocal($state.snapshot(saved.list) as Favorite[]);
    else if (removing)
      await api("/favorites?seed=eq." + look.seed, { method: "DELETE" });
    else await upload([favorite], true);
  } catch {
    saved.list = before;
    saved.error = "Couldn’t update your saved looks. Try again.";
  }
}

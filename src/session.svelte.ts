import type { AuthClient } from "@supabase/auth-js";

type Client = InstanceType<typeof AuthClient>;

/** Shared sign-in state. `enabled` is true once Supabase Auth is configured. */
export const session = $state({ enabled: false, email: "", userId: "" });

let client: Client | undefined;
let rest = "",
  apikey = "";
let started: Promise<void> | undefined;
const listeners: ((userId: string) => void)[] = [];

export const authClient = () => client;

/** Called with the user id (or "") whenever the signed-in user changes. */
export function onUserChange(listener: (userId: string) => void) {
  listeners.push(listener);
}

/** Connects to Supabase Auth once, if configured. Safe to call repeatedly. */
export function connect() {
  started ??= (async () => {
    const config = await fetch("/auth.json")
      .then((r) => r.json())
      .catch(() => ({}));
    const url: string = import.meta.env.VITE_SUPABASE_URL || config.url || "";
    const key: string =
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      config.publishableKey ||
      "";
    if (
      !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) ||
      !key.startsWith("sb_publishable_")
    )
      return;
    const base = url.replace(/\/$/, "");
    const { AuthClient } = await import("@supabase/auth-js");
    client = new AuthClient({
      url: base + "/auth/v1",
      headers: { apikey: key },
      storageKey: "infinite-film-auth",
      detectSessionInUrl: false,
      persistSession: true,
      autoRefreshToken: true,
    });
    rest = base + "/rest/v1";
    apikey = key;
    client.onAuthStateChange((_event, current) => {
      const id = current?.user.id ?? "";
      session.email = current?.user.email ?? "";
      if (id === session.userId) return;
      session.userId = id;
      // Run outside the auth callback, which must not await other auth calls.
      setTimeout(() => listeners.forEach((listener) => listener(id)));
    });
    session.enabled = true;
  })().catch(() => {
    session.enabled = false;
  });
  return started;
}

/** Calls the Supabase REST API as the signed-in user. */
export async function api(path: string, init: RequestInit = {}) {
  const token = (await client?.getSession())?.data.session?.access_token;
  if (!token) throw Error("signed out");
  const response = await fetch(rest + path, {
    ...init,
    headers: {
      apikey,
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  if (!response.ok) throw Error("request failed " + response.status);
  const body = await response.text();
  return body ? JSON.parse(body) : null;
}

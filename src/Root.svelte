<script lang="ts">
  import { onMount, type Component } from "svelte";
  import Landing from "./Landing.svelte";

  type AppProps = { initial?: File; onhome?: () => void };
  const inApp = () => location.pathname.startsWith("/app");
  let view = $state<"landing" | "app">(inApp() ? "app" : "landing");
  let file = $state<File>();
  let App = $state<Component<AppProps>>();

  /** The editor is only downloaded when someone starts using it. */
  async function loadApp() {
    App ??= (await import("./App.svelte")).default as Component<AppProps>;
  }
  async function start(chosen?: File) {
    file = chosen;
    await loadApp();
    if (!inApp()) history.pushState({}, "", "/app");
    view = "app";
    scrollTo(0, 0);
  }
  function home() {
    history.pushState({}, "", "/");
    file = undefined;
    view = "landing";
    scrollTo(0, 0);
  }
  onMount(() => {
    if (view === "app") loadApp();
    // Warm the editor in the background once the landing page has settled.
    else setTimeout(loadApp, 2500);
    const pop = () => {
      view = inApp() ? "app" : "landing";
      if (view === "app") loadApp();
    };
    addEventListener("popstate", pop);
    return () => removeEventListener("popstate", pop);
  });
</script>

{#if view === "app"}
  {#if App}<App initial={file} onhome={home} />{/if}
{:else}
  <Landing onstart={start} />
{/if}
